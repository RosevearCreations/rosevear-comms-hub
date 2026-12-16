-- QL564 service-only storage and atomic projection writer.
-- Apply independently of the browser cutover ONLY after protected CI.
-- No authenticated/anon table access, no changes to existing QL503 policies.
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
 conflicted boolean NOT NULL DEFAULT false,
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
GRANT SELECT,INSERT,UPDATE ON public.ql564_source_staff_memberships TO service_role;

CREATE FUNCTION public.ql564_commit_source_membership(p_projection jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,public
AS $$
DECLARE
 candidate public.ql564_source_staff_memberships%ROWTYPE;
 stored public.ql564_source_staff_memberships%ROWTYPE;
BEGIN
 IF jsonb_typeof(p_projection) IS DISTINCT FROM 'object' OR NOT
   (p_projection ?& ARRAY['source_app','tenant_digest','brand_digest','user_id','session_id','source_subject_digest','access_role','active','membership_version','source_receipt_digest','link_receipt_digest','verified_at','expires_at'])
   OR (SELECT count(*) FROM jsonb_object_keys(p_projection))<>13
   OR jsonb_typeof(p_projection->'active') IS DISTINCT FROM 'boolean'
   OR jsonb_typeof(p_projection->'membership_version') IS DISTINCT FROM 'number'
   OR (p_projection->>'membership_version') !~ '^[1-9][0-9]*$'
 THEN RAISE EXCEPTION 'QL564 projection shape denied'; END IF;
 candidate:=jsonb_populate_record(NULL::public.ql564_source_staff_memberships,p_projection);
 candidate.conflicted:=false;
 IF candidate.verified_at IS NULL OR candidate.expires_at IS NULL
   OR candidate.verified_at>clock_timestamp() OR candidate.expires_at<=clock_timestamp()
   OR candidate.membership_version>9007199254740991
 THEN RAISE EXCEPTION 'QL564 stale or invalid projection'; END IF;
 -- The first insertion and all transitions use the same row uniqueness and
 -- row-lock boundary. A concurrent caller cannot overwrite a newer revision.
 INSERT INTO public.ql564_source_staff_memberships SELECT candidate.*
 ON CONFLICT(source_app,tenant_digest,user_id,session_id) DO NOTHING
 RETURNING * INTO stored;
 IF FOUND THEN
   IF candidate.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'QL564 expired while waiting'; END IF;
   RETURN jsonb_build_object('state','COMMITTED','projection',to_jsonb(stored)-'conflicted');
 END IF;
 SELECT * INTO STRICT stored FROM public.ql564_source_staff_memberships
 WHERE source_app=candidate.source_app AND tenant_digest=candidate.tenant_digest
 AND user_id=candidate.user_id AND session_id=candidate.session_id FOR UPDATE;
 IF candidate.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'QL564 expired while waiting'; END IF;
 IF candidate.membership_version<stored.membership_version THEN
   RETURN jsonb_build_object('state','STALE','projection',NULL);
 END IF;
 -- Conflicting brand/subject may not rebind an existing session. An equal
 -- version with different membership facts revokes, never escalates.
 IF candidate.brand_digest<>stored.brand_digest OR candidate.source_subject_digest<>stored.source_subject_digest
   OR (candidate.membership_version=stored.membership_version AND
       (stored.conflicted OR candidate.active<>stored.active OR candidate.access_role<>stored.access_role))
 THEN
   UPDATE public.ql564_source_staff_memberships SET active=false,conflicted=true,
     membership_version=greatest(stored.membership_version,candidate.membership_version)
   WHERE source_app=stored.source_app AND tenant_digest=stored.tenant_digest
     AND user_id=stored.user_id AND session_id=stored.session_id;
   RETURN jsonb_build_object('state','CONFLICT','projection',NULL);
 END IF;
 IF candidate.membership_version=stored.membership_version AND candidate.verified_at<=stored.verified_at THEN
   RETURN jsonb_build_object('state','STALE','projection',NULL);
 END IF;
 UPDATE public.ql564_source_staff_memberships SET
   access_role=candidate.access_role,active=candidate.active,conflicted=false,
   membership_version=candidate.membership_version,source_receipt_digest=candidate.source_receipt_digest,
   link_receipt_digest=candidate.link_receipt_digest,verified_at=candidate.verified_at,expires_at=candidate.expires_at
 WHERE source_app=stored.source_app AND tenant_digest=stored.tenant_digest
   AND user_id=stored.user_id AND session_id=stored.session_id
 RETURNING * INTO stored;
 RETURN jsonb_build_object('state','COMMITTED','projection',to_jsonb(stored)-'conflicted');
END $$;
REVOKE ALL ON FUNCTION public.ql564_commit_source_membership(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ql564_commit_source_membership(jsonb) TO service_role;
COMMIT;
