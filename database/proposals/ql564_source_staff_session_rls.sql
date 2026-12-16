-- QL564 PRE-DEPLOYMENT CUTOVER, NOT an applied migration.
-- Requires separately deployed service-only projection storage/writer,
-- enrolled source adapters and verified brand-isolation and session projections.
-- Existing QL503 grants remain mandatory. Never apply on a multi-brand tenant
-- without the brand-aware delivery read projection.
BEGIN;
ALTER TABLE public.ql564_source_staff_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ql564_source_staff_memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ql564_source_staff_memberships FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ql564_source_staff_memberships TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.ql564_source_staff_memberships TO service_role;
CREATE POLICY ql564_current_session_self_read ON public.ql564_source_staff_memberships
 FOR SELECT TO authenticated USING (
  user_id=(SELECT auth.uid()) AND session_id::text=(SELECT auth.jwt()->>'session_id')
  AND (SELECT auth.jwt()->>'is_anonymous')='false'
  AND active AND NOT conflicted AND verified_at<=now() AND expires_at>now()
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
 AND s.tenant_digest=ql503_delivery_messages.tenant_digest AND s.active AND NOT s.conflicted
 AND s.verified_at<=now() AND s.expires_at>now()
 AND (SELECT auth.jwt()->>'is_anonymous')='false')
 );
CREATE POLICY ql564_source_staff_evidence_gate ON public.ql503_delivery_evidence
 AS RESTRICTIVE FOR SELECT TO authenticated USING (
 EXISTS (SELECT 1 FROM public.ql564_source_staff_memberships s
 WHERE s.user_id=(SELECT auth.uid()) AND s.session_id::text=(SELECT auth.jwt()->>'session_id')
 AND s.source_app=ql503_delivery_evidence.source_app
 AND s.tenant_digest=ql503_delivery_evidence.tenant_digest AND s.active AND NOT s.conflicted
 AND s.verified_at<=now() AND s.expires_at>now()
 AND (SELECT auth.jwt()->>'is_anonymous')='false')
 );
-- No browser writes. Trusted runtime must independently verify source and session,
-- call the separately deployed atomic writer, and require committed readback.
COMMIT;
