import "server-only";
import { getPrivatePgPool } from "@/server/db/private-pg";
export async function getAdminMetrics(
  search: string,
  page: number,
  logPage: number,
) {
  const db = getPrivatePgPool();
  const [
    totals,
    activity,
    users,
    logs,
    jobs,
    usage,
    sheets,
    storage,
    worker,
    database,
    errors,
  ] = await Promise.all([
    db.query(`SELECT
      (SELECT count(*) FROM auth.users WHERE deleted_at IS NULL)::int users,
      (SELECT count(*) FROM private.admin_user_bans)::int banned,
      (SELECT count(DISTINCT user_id) FROM private.web_sessions WHERE revoked_at IS NULL AND idle_expires_at>now() AND absolute_expires_at>now() AND last_seen_at>now()-interval '5 minutes')::int active,
      (SELECT count(DISTINCT user_id) FROM private.web_sessions WHERE revoked_at IS NULL AND last_seen_at>now()-interval '24 hours')::int active_day,
      (SELECT count(*) FROM public.spaces WHERE deleted_at IS NULL AND status='active')::int spaces,
      (SELECT count(*) FROM public.spaces WHERE deleted_at IS NULL AND status='archived')::int archived,
      (SELECT count(*) FROM public.expenses WHERE deleted_at IS NULL)::int expenses,
      (SELECT count(*) FROM public.attachments WHERE deleted_at IS NULL)::int attachments`),
    db.query(`SELECT d::date::text AS "day",
      (SELECT count(*)::int FROM auth.users WHERE created_at>=d AND created_at<d+interval '1 day') signups,
      (SELECT count(*)::int FROM public.expenses WHERE created_at>=d AND created_at<d+interval '1 day' AND deleted_at IS NULL) expenses,
      (SELECT count(*)::int FROM public.spaces WHERE created_at>=d AND created_at<d+interval '1 day') spaces,
      (SELECT count(*)::int FROM private.ai_jobs WHERE created_at>=d AND created_at<d+interval '1 day') ai_turns
      FROM generate_series(date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'-interval '13 days',date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',interval '1 day') d ORDER BY d`),
    db.query(
      `SELECT u.id,u.email,u.created_at,u.last_sign_in_at,p.display_name,
      b.banned_at,b.reason, (u.id='71ac9c71-1e2a-4f03-8793-c05a3510ae8d'::uuid) super_admin,
      (SELECT max(last_seen_at) FROM private.web_sessions WHERE user_id=u.id AND revoked_at IS NULL) last_seen_at,
      (SELECT count(*)::int FROM public.spaces WHERE owner_id=u.id AND deleted_at IS NULL) spaces,
      (SELECT count(*)::int FROM public.expenses WHERE created_by=u.id AND deleted_at IS NULL) expenses,
      count(*) OVER()::int total
      FROM auth.users u LEFT JOIN public.profiles p ON p.user_id=u.id LEFT JOIN private.admin_user_bans b ON b.user_id=u.id
      WHERE u.deleted_at IS NULL AND (u.email ILIKE $1 OR p.display_name ILIKE $1)
      ORDER BY u.created_at DESC,u.id LIMIT 20 OFFSET $2`,
      ["%" + search.replace(/[\\%_]/g, "\\$&") + "%", (page - 1) * 20],
    ),
    db.query(
      `SELECT id::text,actor_id,target_id,action,outcome,created_at,count(*) OVER()::int total
      FROM private.admin_audit_events WHERE created_at>now()-interval '3 days' ORDER BY created_at DESC,id DESC LIMIT 30 OFFSET $1`,
      [(logPage - 1) * 30],
    ),
    db.query(`SELECT status,count(*)::int count,round(avg(extract(epoch FROM(finished_at-created_at)))::numeric,1)::text average_seconds
      FROM private.ai_jobs WHERE created_at>now()-interval '3 days' GROUP BY status ORDER BY status`),
    // Only space buckets: account/platform buckets also account the same usage and must not be double-counted.
    db.query(`SELECT usage_day::text AS "day",source,sum(turns_used)::text turns,sum(tokens_used)::text tokens,
      sum(tokens_reserved)::text reserved,sum(in_flight_turns)::int in_flight FROM private.ai_usage_buckets
      WHERE scope='space' AND usage_day >= current_date-13 GROUP BY usage_day,source ORDER BY usage_day`),
    db.query(
      `SELECT ack_state status,count(*)::int count,max(attempts)::int max_attempts FROM private.sheet_sync_outbox GROUP BY ack_state`,
    ),
    db.query(`SELECT schemaname,relname,pg_total_relation_size(relid)::text bytes,n_live_tup::text estimated_rows
      FROM pg_stat_user_tables WHERE schemaname IN ('public','private') ORDER BY pg_total_relation_size(relid) DESC LIMIT 12`),
    db.query(
      `SELECT id,heartbeat_at,extract(epoch FROM(now()-heartbeat_at))::int age_seconds FROM private.ai_worker_health`,
    ),
    db.query(`SELECT pg_database_size(current_database())::text bytes,
      (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database()) connections,
      (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND state='active') active_connections`),
    db.query(`SELECT action,outcome,count(*)::int count FROM private.security_events
      WHERE created_at>now()-interval '3 days' AND outcome NOT IN ('success','allowed') GROUP BY action,outcome ORDER BY count(*) DESC LIMIT 10`),
  ]);
  return {
    generated_at: new Date().toISOString(),
    retention_days: 3,
    totals: totals.rows[0],
    activity: activity.rows,
    users: users.rows,
    user_total: users.rows[0]?.total ?? 0,
    page,
    logs: logs.rows,
    log_total: logs.rows[0]?.total ?? 0,
    log_page: logPage,
    jobs: jobs.rows,
    usage: usage.rows,
    sheets: sheets.rows,
    storage: storage.rows,
    worker: worker.rows,
    database: database.rows[0],
    errors: errors.rows,
  };
}
export type AdminMetrics = Awaited<ReturnType<typeof getAdminMetrics>>;
