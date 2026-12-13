-- QL564 PRE-DEPLOYMENT SQL CANDIDATE, NOT an applied migration.
-- Apply only after source adapters, real account links and active session
-- projections are validated. Existing QL503 grants remain mandatory.
BEGIN;
CREATE TABLE public.ql564_source_staff_memberships (
 source_app text NOT NULL CHECK(source_app IN ('icamp','yw','devilndove','rosiedazzlers')),
 tenant_digest text NOT NULL CHECK(tenant_digest ~ '^[0-9a-f]{64}$'),
 brand_digest text NOT NULL CHECK(brand_digest ~ '^[0-9a-f]{64}$'),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 source_subject_digest text NOT NULL CHECK(source_subject_digest ~ '^[0-9a-f]{64}$'),
 access_role text NOT NULL CHECK(access_role IN ('operator','auditor')),
 active boolean NOT NULL,
 membership_version bigint NOT NULL CHECK(membership_version>0),
 source_receipt_digest text NOT NULL CHECK(source_receipt_digest ~ '^[0-9a-f]{64}$'),
 link_receipt_digest text NOT NULL CHECK(link_receipt_digest ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(source_app,tenant_digest,user_id,session_id),
 CHECK(expires_at>verified_at AND expires_at<=verified_at+interval '60 seconds')
);
ALTER TABLE public.ql564_source_staff_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ql564_source_staff_memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ql564_source_staff_memberships FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ql564_source_staff_memberships TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.ql564_source_staff_memberships TO service_role;
CREATE POLICY ql564_current_session_self_read ON public.ql564_source_staff_memberships
 FOR SELECT TO authenticated USING (
  user_id=(SELECT auth.uid()) AND session_id::text=(SELECT auth.jwt()->>'session_id')
  AND (SELECT auth.jwt()->>'is_anonymous')='false'
  AND active AND verified_at<=now() AND expires_at>now()
 );
-- Source-owned membership is an additional AND condition, not a permissive
-- alternative to the existing exact tenant grant. Existing QL503 data has
-- no separate brand column: brand-level reads require a new scoped projection
-- if a source tenant contains multiple brands. Do not deploy for such tenants.
CREATE POLICY ql564_source_staff_message_gate ON public.ql503_delivery_messages
 AS RESTRICTIVE FOR SELECT TO authenticated USING (
 EXISTS (SELECT 1 FROM public.ql564_source_staff_memberships s
 WHERE s.user_id=(SELECT auth.uid()) AND s.session_id::text=(SELECT auth.jwt()->>'session_id')
 AND s.source_app=ql503_delivery_messages.source_app
 AND s.tenant_digest=ql503_delivery_messages.tenant_digest AND s.active
 AND s.verified_at<=now() AND s.expires_at>now()
 AND (SELECT auth.jwt()->>'is_anonymous')='false')
 );
CREATE POLICY ql564_source_staff_evidence_gate ON public.ql503_delivery_evidence
 AS RESTRICTIVE FOR SELECT TO authenticated USING (
 EXISTS (SELECT 1 FROM public.ql564_source_staff_memberships s
 WHERE s.user_id=(SELECT auth.uid()) AND s.session_id::text=(SELECT auth.jwt()->>'session_id')
 AND s.source_app=ql503_delivery_evidence.source_app
 AND s.tenant_digest=ql503_delivery_evidence.tenant_digest AND s.active
 AND s.verified_at<=now() AND s.expires_at>now()
 AND (SELECT auth.jwt()->>'is_anonymous')='false')
 );
-- No browser writes or permission elevation. Membership service MUST implement
-- monotonic source version compare-and-set, revoke on conflict, independently
-- verify session and signed account link, and read back committed row. This
-- schema alone does not supply that service or revoke all live tokens.
COMMIT;
