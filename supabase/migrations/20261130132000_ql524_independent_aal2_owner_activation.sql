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
      AND p.enrollment_receipt_digest IS NULL;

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
