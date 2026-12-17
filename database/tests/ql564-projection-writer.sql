-- Exercise the actual private RPC function against ephemeral PostgreSQL.
BEGIN;
DO $$
BEGIN
 IF has_table_privilege('anon','public.ql564_source_staff_memberships','SELECT') OR
    has_table_privilege('authenticated','public.ql564_source_staff_memberships','SELECT') OR
    has_table_privilege('authenticated','public.ql564_source_staff_memberships','INSERT') OR
    has_function_privilege('anon','public.ql564_commit_source_membership(jsonb)','EXECUTE') OR
    has_function_privilege('authenticated','public.ql564_commit_source_membership(jsonb)','EXECUTE') OR
    NOT has_function_privilege('service_role','public.ql564_commit_source_membership(jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected public access'; END IF;
 IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.ql564_source_staff_memberships'::regclass)
 THEN RAISE EXCEPTION 'RLS not forced'; END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$
DECLARE
 base jsonb; input jsonb; result jsonb; row_value public.ql564_source_staff_memberships%ROWTYPE;
BEGIN
 base:=jsonb_build_object(
  'source_app','icamp','tenant_digest',repeat('a',64),'brand_digest',repeat('b',64),
  'user_id','12345678-1234-4123-8123-123456789abc','session_id','87654321-4321-4321-8321-abcdefabcdef',
  'source_subject_digest',repeat('c',64),'access_role','operator','active',true,
  'membership_version',2,'source_receipt_digest',repeat('d',64),'link_receipt_digest',repeat('e',64),
  'verified_at',clock_timestamp()-interval '5 seconds','expires_at',clock_timestamp()+interval '40 seconds');
 result:=public.ql564_commit_source_membership(base);
 IF result->>'state'<>'COMMITTED' OR result->'projection'->>'membership_version'<>'2'
 THEN RAISE EXCEPTION 'initial committed readback failed'; END IF;
 input:=base||jsonb_build_object('membership_version',1,'active',false);
 IF public.ql564_commit_source_membership(input)->>'state'<>'STALE'
 THEN RAISE EXCEPTION 'older version not rejected'; END IF;
 SELECT * INTO STRICT row_value FROM public.ql564_source_staff_memberships;
 IF NOT row_value.active OR row_value.membership_version<>2 THEN RAISE EXCEPTION 'stale write mutated projection'; END IF;
 input:=base||jsonb_build_object('verified_at',clock_timestamp()-interval '4 seconds','source_receipt_digest',repeat('f',64));
 IF public.ql564_commit_source_membership(input)->>'state'<>'COMMITTED'
 THEN RAISE EXCEPTION 'same facts refresh not committed'; END IF;
 input:=base||jsonb_build_object('access_role','auditor','verified_at',clock_timestamp()-interval '3 seconds');
 IF public.ql564_commit_source_membership(input)->>'state'<>'CONFLICT'
 THEN RAISE EXCEPTION 'equal revision conflict not revoked'; END IF;
 SELECT * INTO STRICT row_value FROM public.ql564_source_staff_memberships;
 IF row_value.active OR NOT row_value.conflicted THEN RAISE EXCEPTION 'conflict remains active'; END IF;
 input:=base||jsonb_build_object('verified_at',clock_timestamp()-interval '2 seconds');
 IF public.ql564_commit_source_membership(input)->>'state'<>'CONFLICT'
 THEN RAISE EXCEPTION 'same revision restored conflict'; END IF;
 input:=base||jsonb_build_object('membership_version',3,'active',false,'verified_at',clock_timestamp()-interval '2 seconds');
 IF public.ql564_commit_source_membership(input)->>'state'<>'COMMITTED'
 THEN RAISE EXCEPTION 'new revision revocation not committed'; END IF;
 SELECT * INTO STRICT row_value FROM public.ql564_source_staff_memberships;
 IF row_value.active OR row_value.conflicted OR row_value.membership_version<>3 THEN RAISE EXCEPTION 'revocation state incorrect'; END IF;
 input:=base||jsonb_build_object('membership_version',4,'brand_digest',repeat('0',64),'verified_at',clock_timestamp()-interval '1 second');
 IF public.ql564_commit_source_membership(input)->>'state'<>'CONFLICT'
 THEN RAISE EXCEPTION 'foreign brand accepted'; END IF;
 SELECT * INTO STRICT row_value FROM public.ql564_source_staff_memberships;
 IF row_value.active OR NOT row_value.conflicted OR row_value.brand_digest<>repeat('b',64) THEN RAISE EXCEPTION 'brand rebind escaped'; END IF;
 BEGIN
  PERFORM public.ql564_commit_source_membership(base||jsonb_build_object('expires_at',clock_timestamp()-interval '1 second'));
  RAISE EXCEPTION 'expired projection unexpectedly accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'QL564 stale or invalid projection' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
ROLLBACK;
