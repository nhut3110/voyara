CREATE TABLE private.ai_worker_health (id text PRIMARY KEY, heartbeat_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE private.ai_jobs (
 id uuid PRIMARY KEY,
 space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 conversation_id uuid NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
 idempotency_key text NOT NULL,
 payload_hash text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN('queued','running','completed','failed','interrupted')),
 sealed_payload text,
 key_version text,
 next_sequence integer NOT NULL DEFAULT 0,
 lease_owner text,
 lease_expires_at timestamptz,
 quota_reserved boolean NOT NULL DEFAULT false,
 usage_day date,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 finished_at timestamptz,
 UNIQUE(user_id,space_id,idempotency_key)
);
CREATE INDEX ai_jobs_pending ON private.ai_jobs(created_at) WHERE status='queued';
CREATE UNIQUE INDEX ai_jobs_one_active_per_actor ON private.ai_jobs(user_id) WHERE status IN('queued','running');
CREATE TABLE private.ai_job_events (
 job_id uuid NOT NULL REFERENCES private.ai_jobs(id) ON DELETE CASCADE,
 sequence integer NOT NULL,
 event jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(job_id,sequence),
 CHECK(octet_length(event::text)<=262144)
);
ALTER TABLE private.ai_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.ai_job_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.ai_worker_health ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ai_jobs,private.ai_job_events,private.ai_worker_health FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.rpc_authorize_ai_topic(p_topic text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,private AS $$
DECLARE parts text[]; sid text;
BEGIN
 parts:=string_to_array(p_topic,':');
 IF array_length(parts,1)<>3 OR parts[1]<>'voyara-ai' OR parts[3]<>auth.uid()::text THEN RETURN false; END IF;
 sid:=current_setting('request.jwt.claims',true)::jsonb->>'session_id';
 IF sid IS NULL THEN RETURN false; END IF;
 RETURN private.realtime_topic_allowed('voyara:'||parts[2]||':'||sid);
END $$;
REVOKE ALL ON FUNCTION public.rpc_authorize_ai_topic(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_authorize_ai_topic(text) TO authenticated;
DO $$ BEGIN IF to_regclass('realtime.messages') IS NOT NULL THEN
 EXECUTE 'CREATE POLICY voyara_ai_receive ON realtime.messages FOR SELECT TO authenticated USING (extension=''broadcast'' AND public.rpc_authorize_ai_topic(realtime.topic()))';
END IF; END $$;
-- No client INSERT/send policy: only trusted worker broadcasts are accepted.
