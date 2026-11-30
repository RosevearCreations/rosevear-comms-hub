-- QL-524: explicit two-owner current AAL2 approval as an alternative to the
-- legacy original-device signed-packet ceremony. This migration enrolls NO ONE.
-- A browser cannot call the privileged RPC. Each original owner must approve
-- once from their own live AAL2 session; signed and MFA receipt types never mix.

ALTER TABLE public.master_organization_owner_memberships
  ADD COLUMN mfa_enrollment_receipt_sha256 char(64)
    CHECK (mfa_enrollment_receipt_sha256 IS NULL OR
           mfa_enrollment_receipt_sha256 ~ '^[a-f0-9]{64}$');
-- The owner portal already has a strict self-only SELECT policy. Explicitly
-- extend its column grant so legacy and MFA receipts can be distinguished.
GRANT SELECT (mfa_enrollment_receipt_sha256)
  ON public.master_organization_owner_memberships TO authenticated;

ALTER TABLE public.master_organization_owner_memberships
  DROP CONSTRAINT master_organization_owner_memberships_check;
ALTER TABLE public.master_organization_owner_memberships
  ADD CONSTRAINT master_organization_owner_memberships_check
    CHECK (NOT active OR
      (signed_enrollment_receipt_sha256 IS NOT NULL AND mfa_enrollment_receipt_sha256 IS NULL) OR
      (signed_enrollment_receipt_sha256 IS NULL AND mfa_enrollment_receipt_sha256 IS NOT NULL));

CREATE TABLE master_private.ql524_owner_mfa_decisions (
  organization_id text NOT NULL REFERENCES public.master_organizations(organization_id) ON DELETE RESTRICT,
  owner_role text NOT NULL CHECK (owner_role IN ('source','master')),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL,
  factor_id uuid NOT NULL,
  approved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  purpose text NOT NULL DEFAULT 'TWO_ORIGINAL_OWNER_MEMBERSHIPS_ONLY'
    CHECK (purpose = 'TWO_ORIGINAL_OWNER_MEMBERSHIPS_ONLY'),
  PRIMARY KEY (organization_id,owner_role),
  UNIQUE (organization_id,user_id),
  CHECK (expires_at > approved_at AND expires_at <= approved_at + interval '30 minutes')
);
CREATE TABLE master_private.ql524_owner_mfa_activation_receipts (
  organization_id text PRIMARY KEY REFERENCES public.master_organizations(organization_id) ON DELETE RESTRICT,
  receipt_sha256 char(64) NOT NULL UNIQUE CHECK (receipt_sha256 ~ '^[a-f0-9]{64}$'),
  receipt_kind text NOT NULL DEFAULT 'TWO_DISTINCT_CURRENT_AAL2_OWNER_APPROVALS'
    CHECK (receipt_kind = 'TWO_DISTINCT_CURRENT_AAL2_OWNER_APPROVALS'),
  source_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  master_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  source_session_id uuid NOT NULL,
  master_session_id uuid NOT NULL,
  approved_at timestamptz NOT NULL,
  source_connections_allowed boolean NOT NULL DEFAULT false CHECK (NOT source_connections_allowed),
  private_test_authorized boolean NOT NULL DEFAULT false CHECK (NOT private_test_authorized),
  CHECK (source_user_id <> master_user_id AND source_session_id <> master_session_id)
);
REVOKE ALL ON TABLE master_private.ql524_owner_mfa_decisions,
  master_private.ql524_owner_mfa_activation_receipts
  FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE master_private.ql524_owner_mfa_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.ql524_owner_mfa_decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE master_private.ql524_owner_mfa_activation_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.ql524_owner_mfa_activation_receipts FORCE ROW LEVEL SECURITY;

-- Service-only RPC. The Edge function must first verify the signed Auth JWT,
-- its issuer, expiry, AAL2, session ID, and /auth/v1/user response.
-- This RPC independently checks actual auth.sessions + verified factor.
CREATE FUNCTION public.ql524_approve_aal2_owner_activation(
  p_user_id uuid,p_session_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_role text;
  v_factor uuid;
  v_count integer;
  v_source master_private.ql524_owner_mfa_decisions%ROWTYPE;
  v_master master_private.ql524_owner_mfa_decisions%ROWTYPE;
  v_receipt char(64);
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL THEN
    RAISE EXCEPTION 'DENY_QL524_CURRENT_OWNER_SESSION_REQUIRED';
  END IF;

  -- Organization row lock serializes approvals and prevents double activation.
  PERFORM 1 FROM public.master_organizations
    WHERE organization_id='rosevear-creations'
      AND enrollment_state='PENDING_VERIFIED_AUTH_USERS'
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM master_private.ql524_owner_mfa_activation_receipts
      WHERE organization_id='rosevear-creations'
  ) OR EXISTS (
    SELECT 1 FROM master_private.ql369_owner_activation_receipts
      WHERE organization_id='rosevear-creations'
  ) THEN
    RAISE EXCEPTION 'DENY_QL524_ALREADY_ACTIVE_OR_NOT_PENDING';
  END IF;

  SELECT m.owner_role INTO STRICT v_role
    FROM public.master_organization_owner_memberships m
    JOIN public.master_principals p ON p.user_id=m.user_id
    WHERE m.organization_id='rosevear-creations'
      AND m.user_id=p_user_id AND NOT m.active
      AND p.master_role='owner' AND NOT p.active
      AND m.signed_enrollment_receipt_sha256 IS NULL
      AND m.mfa_enrollment_receipt_sha256 IS NULL
      AND p.enrollment_receipt_digest IS NULL
      AND ((m.owner_role='source' AND m.user_id='69f496bc-ee9d-4bdb-8022-0d5620a11b09'::uuid)
        OR (m.owner_role='master' AND m.user_id='f8118088-01ee-4701-9f34-1480ec33723f'::uuid));

  SELECT s.factor_id INTO STRICT v_factor
    FROM auth.sessions s
    JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
    JOIN auth.users u ON u.id=s.user_id
    WHERE s.id=p_session_id AND s.user_id=p_user_id
      AND s.aal::text='aal2'
      AND (s.not_after IS NULL OR s.not_after>v_now)
      AND f.factor_type::text='totp' AND f.status::text='verified'
      AND u.email_confirmed_at IS NOT NULL
      AND u.deleted_at IS NULL AND u.is_anonymous IS NOT TRUE
      AND (u.banned_until IS NULL OR u.banned_until<v_now);

  SELECT count(*) INTO v_count FROM public.master_organization_owner_memberships
    WHERE organization_id='rosevear-creations';
  IF v_count<>2 THEN RAISE EXCEPTION 'DENY_QL524_EXACTLY_TWO_OWNERS_REQUIRED'; END IF;
  SELECT count(*) INTO v_count FROM public.master_principals;
  IF v_count<>2 THEN RAISE EXCEPTION 'DENY_QL524_EXACTLY_TWO_PRINCIPALS_REQUIRED'; END IF;
  SELECT count(*) INTO v_count FROM public.master_organization_shells
    WHERE organization_id='rosevear-creations'
      AND connection_state='DISCONNECTED / HOLD'
      AND NOT child_tenant_access AND NOT customer_operations;
  IF v_count<>6 THEN RAISE EXCEPTION 'HOLD_QL524_SHELL_ISOLATION_REQUIRED'; END IF;

  INSERT INTO master_private.ql524_owner_mfa_decisions
    (organization_id,owner_role,user_id,session_id,factor_id,approved_at,expires_at)
    VALUES ('rosevear-creations',v_role,p_user_id,p_session_id,v_factor,
      v_now,v_now+interval '30 minutes')
    ON CONFLICT (organization_id,owner_role) DO UPDATE SET
      user_id=EXCLUDED.user_id,session_id=EXCLUDED.session_id,
      factor_id=EXCLUDED.factor_id,approved_at=EXCLUDED.approved_at,
      expires_at=EXCLUDED.expires_at;

  SELECT count(*) INTO v_count FROM master_private.ql524_owner_mfa_decisions
    WHERE organization_id='rosevear-creations' AND expires_at>v_now;
  IF v_count<>2 THEN
    RETURN jsonb_build_object('state','QL524_ONE_OWNER_APPROVED_WAITING_FOR_PEER',
      'activated',false,'ownerRole',v_role,'expiresAt',v_now+interval '30 minutes',
      'connectionState','DISCONNECTED / HOLD');
  END IF;

  SELECT * INTO STRICT v_source FROM master_private.ql524_owner_mfa_decisions
    WHERE organization_id='rosevear-creations' AND owner_role='source'
      AND expires_at>v_now FOR UPDATE;
  SELECT * INTO STRICT v_master FROM master_private.ql524_owner_mfa_decisions
    WHERE organization_id='rosevear-creations' AND owner_role='master'
      AND expires_at>v_now FOR UPDATE;

  IF v_source.user_id=v_master.user_id OR
     v_source.session_id=v_master.session_id OR
     v_source.user_id IS DISTINCT FROM (
       SELECT user_id FROM public.master_organization_owner_memberships
       WHERE organization_id='rosevear-creations' AND owner_role='source'
     ) OR
     v_master.user_id IS DISTINCT FROM (
       SELECT user_id FROM public.master_organization_owner_memberships
       WHERE organization_id='rosevear-creations' AND owner_role='master'
     ) THEN
    RAISE EXCEPTION 'DENY_QL524_DISTINCT_ORIGINAL_OWNER_BINDING';
  END IF;

  -- Recheck both owner sessions at the moment the memberships change.
  SELECT count(*) INTO v_count
    FROM auth.sessions s
    JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
    JOIN auth.users u ON u.id=s.user_id
    JOIN master_private.ql524_owner_mfa_decisions d
      ON d.user_id=s.user_id AND d.session_id=s.id AND d.factor_id=s.factor_id
    WHERE d.organization_id='rosevear-creations' AND d.expires_at>v_now
      AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>v_now)
      AND f.factor_type::text='totp' AND f.status::text='verified'
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND u.is_anonymous IS NOT TRUE
      AND (u.banned_until IS NULL OR u.banned_until<v_now);
  IF v_count<>2 THEN RAISE EXCEPTION 'DENY_QL524_TWO_CURRENT_AAL2_SESSIONS_REQUIRED'; END IF;

  v_receipt:=encode(extensions.digest(
    pg_catalog.convert_to(
      'QL524:TWO_DISTINCT_AAL2:'||v_source.user_id::text||':'||
      v_source.session_id::text||':'||v_source.approved_at::text||':'||
      v_master.user_id::text||':'||v_master.session_id::text||':'||
      v_master.approved_at::text,'UTF8'),'sha256'),'hex');

  INSERT INTO master_private.ql524_owner_mfa_activation_receipts
    (organization_id,receipt_sha256,source_user_id,master_user_id,
     source_session_id,master_session_id,approved_at)
    VALUES ('rosevear-creations',v_receipt,v_source.user_id,v_master.user_id,
      v_source.session_id,v_master.session_id,v_now);

  UPDATE public.master_organization_owner_memberships
    SET active=true,mfa_enrollment_receipt_sha256=v_receipt
    WHERE organization_id='rosevear-creations' AND NOT active
      AND user_id IN (v_source.user_id,v_master.user_id);
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>2 THEN RAISE EXCEPTION 'DENY_QL524_MEMBERSHIP_COUNT'; END IF;

  UPDATE public.master_principals p
    SET active=true,enrollment_receipt_digest=v_receipt,updated_at=v_now,
      enrolled_by=CASE WHEN p.user_id=v_source.user_id
        THEN v_master.user_id ELSE v_source.user_id END
    WHERE NOT p.active AND p.user_id IN (v_source.user_id,v_master.user_id);
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>2 THEN RAISE EXCEPTION 'DENY_QL524_PRINCIPAL_COUNT'; END IF;

  UPDATE public.master_organizations SET enrollment_state='VERIFIED'
    WHERE organization_id='rosevear-creations'
      AND enrollment_state='PENDING_VERIFIED_AUTH_USERS';
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>1 THEN RAISE EXCEPTION 'DENY_QL524_ORGANIZATION_COUNT'; END IF;

  INSERT INTO public.master_security_audit(actor_user_id,action_code,receipt_sha256)
    VALUES (p_user_id,'QL524_INDEPENDENT_AAL2_OWNER_MEMBERSHIPS',v_receipt);

  RETURN jsonb_build_object('state','QL524_DUAL_OWNER_MEMBERSHIPS_ACTIVE',
    'activated',true,'membershipsActivated',2,'receiptKind',
    'TWO_DISTINCT_CURRENT_AAL2_OWNER_APPROVALS',
    'privateTestAuthorized',false,'sourceConnectionsAllowed',false,
    'connectionState','DISCONNECTED / HOLD');
EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION 'DENY_QL524_CURRENT_REGISTERED_OWNER_OR_MFA_REQUIRED';
END; $$;

REVOKE ALL ON FUNCTION public.ql524_approve_aal2_owner_activation(uuid,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ql524_approve_aal2_owner_activation(uuid,uuid)
  TO service_role;
COMMENT ON FUNCTION public.ql524_approve_aal2_owner_activation(uuid,uuid) IS
  'Only call after independent AAL2 owner-action verification by the trusted server. No app connections, tenant grants or TEST permissions enabled.';

-- QL-524 reconciles the existing redacted owner progress readback with either
-- receipt type, so the dashboard never mislabels MFA approval as an offline signature.
-- QL-370: read-only, explicitly AAL2-gated progress for the two original
-- owners. No writes, enrollment changes, session issuance or connection grants.
-- Only service_role may execute; the Edge Function separately verifies the
-- requesting owner's current JWT and binds user_id/session_id from claims.
CREATE OR REPLACE FUNCTION public.ql370_get_original_owner_progress(
  p_user_id uuid, p_session_id uuid, p_intent_sha256 text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_role text;
  v_principal_active boolean;
  v_membership_active boolean;
  v_organization_state text;
  v_self master_private.ql369_owner_mfa_attestations%ROWTYPE;
  v_peer master_private.ql369_owner_mfa_attestations%ROWTYPE;
  v_self_current boolean := false;
  v_peer_current boolean := false;
  v_self_state text := 'NOT_RECORDED';
  v_peer_state text := 'NOT_RECORDED';
  v_owner_count integer;
  v_active_count integer;
  v_shell_count integer;
  v_held_count integer;
  v_receipt_at timestamptz;
  v_audit_count integer;
  v_last_audit timestamptz;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL OR
    (p_intent_sha256 IS NOT NULL AND
      (p_intent_sha256 !~ '^[a-f0-9]{64}$' OR p_intent_sha256=repeat('0',64))) THEN
    RAISE EXCEPTION 'DENY_QL370_MALFORMED_AUTHENTICATED_PROGRESS_REQUEST';
  END IF;

  -- Neither email, user_metadata nor caller-supplied owner_role is authority.
  SELECT m.owner_role,p.active,m.active INTO STRICT
    v_role,v_principal_active,v_membership_active
  FROM public.master_organization_owner_memberships m
  JOIN public.master_principals p ON p.user_id=m.user_id
  JOIN public.master_organizations o ON o.organization_id=m.organization_id
  WHERE m.organization_id='rosevear-creations' AND m.user_id=p_user_id
    AND p.master_role='owner'
    AND ((m.owner_role='source' AND m.user_id='69f496bc-ee9d-4bdb-8022-0d5620a11b09'::uuid)
      OR (m.owner_role='master' AND m.user_id='f8118088-01ee-4701-9f34-1480ec33723f'::uuid));

  IF NOT EXISTS (
    SELECT 1 FROM auth.sessions s
    JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
    JOIN auth.users u ON u.id=s.user_id
    WHERE s.id=p_session_id AND s.user_id=p_user_id AND s.aal::text='aal2'
      AND (s.not_after IS NULL OR s.not_after>v_now)
      AND f.factor_type::text='totp' AND f.status::text='verified'
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND u.is_anonymous IS NOT TRUE
      AND (u.banned_until IS NULL OR u.banned_until<v_now)
  ) THEN RAISE EXCEPTION 'DENY_QL370_CURRENT_VERIFIED_OWNER_AAL2_REQUIRED'; END IF;

  SELECT count(*) INTO v_owner_count FROM public.master_organization_owner_memberships
    WHERE organization_id='rosevear-creations';
  IF v_owner_count<>2 OR (SELECT count(*) FROM public.master_principals)<>2 THEN
    RAISE EXCEPTION 'DENY_QL370_UNEXPECTED_OWNER_OR_PRINCIPAL';
  END IF;

  SELECT enrollment_state INTO STRICT v_organization_state
    FROM public.master_organizations WHERE organization_id='rosevear-creations';
  SELECT count(*) INTO v_active_count
    FROM public.master_organization_owner_memberships
    WHERE organization_id='rosevear-creations' AND active;
  SELECT count(*) INTO v_shell_count
    FROM public.master_organization_shells WHERE organization_id='rosevear-creations';
  SELECT count(*) INTO v_held_count
    FROM public.master_organization_shells WHERE organization_id='rosevear-creations'
      AND connection_state='DISCONNECTED / HOLD'
      AND NOT child_tenant_access AND NOT customer_operations;
  SELECT coalesce(
    (SELECT inserted_at FROM master_private.ql369_owner_activation_receipts
     WHERE organization_id='rosevear-creations'),
    (SELECT approved_at FROM master_private.ql524_owner_mfa_activation_receipts
     WHERE organization_id='rosevear-creations')) INTO v_receipt_at;

  -- Intent-specific: never reveal a raw digest, peer UUID, factor/session ID,
  -- email, IP or private key. A missing digest returns NOT_RECORDED.
  IF p_intent_sha256 IS NOT NULL THEN
    SELECT * INTO v_self FROM master_private.ql369_owner_mfa_attestations
      WHERE organization_id='rosevear-creations' AND owner_role=v_role
      AND user_id=p_user_id AND intent_sha256=p_intent_sha256;
    SELECT * INTO v_peer FROM master_private.ql369_owner_mfa_attestations
      WHERE organization_id='rosevear-creations' AND owner_role<>v_role
      AND intent_sha256=p_intent_sha256;
    IF v_self.user_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM auth.sessions s JOIN auth.mfa_factors f
          ON f.id=s.factor_id AND f.user_id=s.user_id
        JOIN auth.users u ON u.id=s.user_id
        WHERE s.id=v_self.session_id AND s.user_id=v_self.user_id
          AND s.factor_id=v_self.factor_id AND s.aal::text='aal2'
          AND (s.not_after IS NULL OR s.not_after>v_now)
          AND f.factor_type::text='totp' AND f.status::text='verified'
          AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
          AND u.is_anonymous IS NOT TRUE
          AND (u.banned_until IS NULL OR u.banned_until<v_now)
      ) INTO v_self_current;
      v_self_state := CASE WHEN v_self.expires_at<=v_now THEN 'EXPIRED'
        WHEN v_self_current THEN 'CURRENT' ELSE 'REVOKED_OR_STALE' END;
    END IF;
    IF v_peer.user_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM auth.sessions s JOIN auth.mfa_factors f
          ON f.id=s.factor_id AND f.user_id=s.user_id
        JOIN auth.users u ON u.id=s.user_id
        WHERE s.id=v_peer.session_id AND s.user_id=v_peer.user_id
          AND s.factor_id=v_peer.factor_id AND s.aal::text='aal2'
          AND (s.not_after IS NULL OR s.not_after>v_now)
          AND f.factor_type::text='totp' AND f.status::text='verified'
          AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
          AND u.is_anonymous IS NOT TRUE
          AND (u.banned_until IS NULL OR u.banned_until<v_now)
      ) INTO v_peer_current;
      v_peer_state := CASE WHEN v_peer.expires_at<=v_now THEN 'EXPIRED'
        WHEN v_peer_current THEN 'CURRENT' ELSE 'REVOKED_OR_STALE' END;
    END IF;
  END IF;

  -- Read-only receipt provenance for either original QL-369 signing or
  -- QL-524 independently approved AAL2, never report one as the other.
  SELECT count(*),max(a.inserted_at) INTO v_audit_count,v_last_audit
  FROM public.master_security_audit a
  WHERE (a.action_code='QL369_AUTHENTICATED_ORIGINAL_DUAL_OWNER_MEMBERSHIP'
    AND EXISTS (
      SELECT 1 FROM master_private.ql369_owner_activation_receipts r
      WHERE r.organization_id='rosevear-creations'
        AND r.signed_packet_sha256=a.receipt_sha256
        AND a.actor_user_id=r.source_user_id
    )) OR (a.action_code='QL524_INDEPENDENT_AAL2_OWNER_MEMBERSHIPS'
    AND EXISTS (
      SELECT 1 FROM master_private.ql524_owner_mfa_activation_receipts r
      WHERE r.organization_id='rosevear-creations'
        AND r.receipt_sha256=a.receipt_sha256
        AND a.actor_user_id IN (r.source_user_id,r.master_user_id)
    ));

  RETURN jsonb_build_object(
    'state','ORIGINAL_OWNER_PROGRESS_READ_ONLY',
    'organizationId','rosevear-creations',
    'ownerRole',v_role,
    'sessionAal2Verified',true,
    'ownerMembershipActive',v_membership_active AND v_principal_active,
    'organizationEnrollmentState',v_organization_state,
    'activeOwnerMemberships',v_active_count,
    'ownAttestation',jsonb_build_object('state',v_self_state,
      'expiresAt',CASE WHEN v_self.user_id IS NOT NULL THEN v_self.expires_at ELSE NULL END),
    'peerAttestation',jsonb_build_object('state',v_peer_state,
      'expiresAt',CASE WHEN v_peer.user_id IS NOT NULL THEN v_peer.expires_at ELSE NULL END),
    'offlineApprovalState',CASE
      WHEN EXISTS (SELECT 1 FROM master_private.ql524_owner_mfa_activation_receipts
        WHERE organization_id='rosevear-creations')
        THEN 'VERIFIED_WITH_INDEPENDENT_AAL2_OWNER_APPROVAL'
      WHEN v_receipt_at IS NOT NULL THEN 'VERIFIED_AT_ORIGINAL_ACTIVATION'
      ELSE 'NOT_OBSERVABLE_UNTIL_FINAL_SIGNED_SUBMISSION' END,
    'audit',jsonb_build_object(
      'activationRecorded',v_receipt_at IS NOT NULL,
      'activationAt',v_receipt_at,
      'verifiedActivationEvents',v_audit_count,
      'lastVerifiedEventAt',v_last_audit),
    'heldApplicationShells',v_held_count,
    'totalApplicationShells',v_shell_count,
    'connectionsState',CASE WHEN v_shell_count=6 AND v_held_count=6
      THEN 'DISCONNECTED / HOLD' ELSE 'HOLD_STATE_DRIFT_REQUIRES_REVIEW' END,
    'privateTestAuthorized',false,
    'snapshotAt',v_now
  );
EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION 'DENY_QL370_ORIGINAL_OWNER_BINDING_REQUIRED';
END; $$;

REVOKE ALL ON FUNCTION public.ql370_get_original_owner_progress(uuid,uuid,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ql370_get_original_owner_progress(uuid,uuid,text)
  TO service_role;
COMMENT ON FUNCTION public.ql370_get_original_owner_progress(uuid,uuid,text) IS
  'QL-370 original owner-only read-only AAL2 progress via trusted Edge service. No membership, recovery, source or TEST mutation.';

