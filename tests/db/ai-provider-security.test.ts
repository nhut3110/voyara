import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { applyMigrations } from "../../scripts/run-migrations.mjs";
import { assertLocalTestDatabase } from "../../scripts/postgres-config.mjs";
const dbUrl=process.env.TEST_DATABASE_URL||"postgresql://postgres:voyara_local_test@127.0.0.1:55439/voyara_test";
let pool:pg.Pool;
vi.mock("@/server/db/private-pg",()=>({getPrivatePgPool:()=>pool,withPrivateTransaction:async(fn:(c:pg.PoolClient)=>Promise<unknown>)=>{
 const c=await pool.connect();try{await c.query("BEGIN");const result=await fn(c);await c.query("COMMIT");return result;}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}}));
import { beginAiUsageBudget, type AiQuotaPolicy } from "@/server/ai/usage-budget";
import { recoverExpiredJobs } from "@/server/ai/jobs/worker";
import { saveAiQuota } from "@/server/ai/quota-settings";
const owner=randomUUID(), editor=randomUUID(), viewer=randomUUID(), spaceId=randomUUID();
const sessions=new Map([owner,editor,viewer].map(id=>[id,randomUUID()]));
const day="2026-12-02";
const policy:AiQuotaPolicy={enabled:true,dailyTurns:10,dailyTokens:1000};
const begin=(userId=owner,p=policy)=>beginAiUsageBudget({userId,spaceId,day},p,{user:3,space:3});
beforeAll(async()=>{
 assertLocalTestDatabase(dbUrl);await applyMigrations(dbUrl,{bootstrapSupabaseCompat:true});pool=new pg.Pool({connectionString:dbUrl,max:10});
 for(const id of [owner,editor,viewer]){await pool.query("INSERT INTO auth.users(id,email) VALUES($1,$2)",[id,`${id}@example.test`]);await pool.query("INSERT INTO public.profiles(user_id,display_name) VALUES($1,'AI fixture')",[id]);await pool.query("INSERT INTO auth.sessions(id,user_id,aal,not_after) VALUES($1,$2,'aal1',now()+interval '1 day')",[sessions.get(id),id]);}
 await pool.query("INSERT INTO public.spaces(id,owner_id,name,start_date,end_date,timezone,home_currency_code,home_currency_scale,default_currency_code) VALUES($1,$2,'AI fixture','2026-12-01','2026-12-10','Asia/Shanghai','VND',0,'VND')",[spaceId,owner]);
 await pool.query("INSERT INTO public.space_members(space_id,user_id,role) VALUES($1,$2,'editor'),($1,$3,'viewer')",[spaceId,editor,viewer]);
 await pool.query("INSERT INTO public.space_ai_settings(space_id,base_url) VALUES($1,'https://private.example/hidden/v1')",[spaceId]);
});
beforeEach(async()=>{await pool.query("DELETE FROM private.ai_usage_buckets WHERE space_id=$1",[spaceId]);});
afterAll(async()=>{if(pool){await pool.query("DELETE FROM public.spaces WHERE id=$1",[spaceId]);await pool.query("DELETE FROM auth.users WHERE id=ANY($1::uuid[])",[[owner,editor,viewer]]);await pool.end();}});
describe("AI shared quota and direct-JWT provider isolation",()=>{
 it("counts shared turns atomically across different members",async()=>{
  const p={...policy,dailyTurns:1};const results=await Promise.allSettled([begin(owner,p),begin(editor,p)]);
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const successful=results.find(r=>r.status==="fulfilled");if(successful?.status==="fulfilled")await successful.value.finish();
  expect(results.find(r=>r.status==="rejected")).toMatchObject({reason:{code:"AI_DAILY_QUOTA_EXCEEDED"}});
 });
 it("blocks parallel reservations from spending the same remaining tokens",async()=>{
  const a=await begin(owner),b=await begin(editor);
  const results=await Promise.allSettled([a.reserve({content:"x"},700),b.reserve({content:"x"},700)]);
  // The second caller receives at most the remainder, never a second 700-token allowance.
  const total=results.reduce((n,r)=>n+(r.status==="fulfilled"?r.value.reserved:0),0);
  expect(total).toBeLessThanOrEqual(1000);
  await Promise.all([a.settle(500),b.settle(null)]);await Promise.all([a.finish(),b.finish()]);
  const row=await pool.query("SELECT tokens_reserved,in_flight_turns FROM private.ai_usage_buckets WHERE bucket_key=$1",[`sp:${spaceId}:${day}`]);
  expect(Number(row.rows[0].tokens_reserved)).toBe(0);expect(row.rows[0].in_flight_turns).toBe(0);
 });
 it("rechecks budget for every model round and charges missing usage conservatively",async()=>{
  const a=await begin();const first=await a.reserve({content:"x"},700);await a.settle(null);
  const next=await a.reserve({content:"x"},700);expect(next.reserved).toBeLessThan(first.reserved);await a.settle(null);
  await expect(a.reserve({content:"x"},700)).rejects.toMatchObject({code:"AI_TOKEN_QUOTA_EXCEEDED"});await a.finish();
 });
 it("releases token reservations for a request rejected before generation",async()=>{
  const a=await begin();await a.reserve({content:"x"},700);await a.settle(0);await a.finish();
  const row=await pool.query("SELECT tokens_used,tokens_reserved FROM private.ai_usage_buckets WHERE bucket_key=$1",[`sp:${spaceId}:${day}`]);
  expect(Number(row.rows[0].tokens_used)).toBe(0);expect(Number(row.rows[0].tokens_reserved)).toBe(0);
 });
 it("truly disables daily quotas while retaining concurrency protection",async()=>{
  for(let n=0;n<4;n++){const a=await begin(owner,{enabled:false,dailyTurns:1,dailyTokens:1});await a.reserve({content:"x"},1000);await a.settle(1500);await a.finish();}
  const row=await pool.query("SELECT turns_used,tokens_used FROM private.ai_usage_buckets WHERE bucket_key=$1",[`sp:${spaceId}:${day}`]);expect(row.rows[0].turns_used).toBe(4);expect(Number(row.rows[0].tokens_used)).toBe(6000);
 });
 it("recovers an expired worker's exact pending reservation and calendar-day bucket",async()=>{
  const conversation=randomUUID(),jobId=randomUUID();
  await pool.query("INSERT INTO public.ai_conversations(id,space_id,user_id,title) VALUES($1,$2,$3,'fixture')",[conversation,spaceId,owner]);
  await pool.query("INSERT INTO private.ai_jobs(id,space_id,user_id,conversation_id,idempotency_key,payload_hash,status,lease_owner,lease_expires_at) VALUES($1::uuid,$2,$3,$4,$1::text,'fixture','running','fixture-worker',now()+interval '1 hour')",[jobId,spaceId,owner,conversation]);
  const budget=await beginAiUsageBudget({userId:owner,spaceId,day,jobId,leaseOwner:"fixture-worker"},policy,{user:3,space:3});
  const reserved=await budget.reserve({content:"hello"},400);
  await pool.query("UPDATE private.ai_jobs SET lease_expires_at=now()-interval '1 minute' WHERE id=$1",[jobId]);
  await recoverExpiredJobs();
  const row=await pool.query("SELECT * FROM private.ai_usage_buckets WHERE bucket_key=$1",[`sp:${spaceId}:${day}`]);
  expect(row.rows[0].in_flight_turns).toBe(0);expect(Number(row.rows[0].tokens_reserved)).toBe(0);expect(Number(row.rows[0].tokens_used)).toBe(reserved.reserved);
  await recoverExpiredJobs();
  const again=await pool.query("SELECT tokens_used FROM private.ai_usage_buckets WHERE bucket_key=$1",[`sp:${spaceId}:${day}`]);expect(Number(again.rows[0].tokens_used)).toBe(reserved.reserved);
 });
 it("rejects non-owner quota writes and stale updates",async()=>{
  const input={enabled:true,daily_turn_limit:20,daily_tokens:50000,expected_version:1};
  for(const id of [editor,viewer])await expect(saveAiQuota(id,spaceId,input)).rejects.toMatchObject({status:403});
  await saveAiQuota(owner,spaceId,input);
  await expect(saveAiQuota(owner,spaceId,input)).rejects.toMatchObject({code:"VERSION_CONFLICT"});
 });
 it("hides base URLs from editor/viewer direct JWT queries and denies writes/Vault reads",async()=>{
  const c=await pool.connect();try{for(const id of [owner,editor,viewer]){
   const claims=JSON.stringify({sub:id,role:"authenticated",session_id:sessions.get(id),aal:"aal1",iat:Math.floor(Date.now()/1000)});
   await c.query("BEGIN");await c.query("SELECT set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[claims,id]);await c.query("SET LOCAL ROLE authenticated");
   await expect(c.query("SELECT base_url FROM public.space_ai_settings WHERE space_id=$1",[spaceId])).rejects.toMatchObject({code:"42501"});await c.query("ROLLBACK");
   await c.query("BEGIN");await c.query("SET LOCAL ROLE authenticated");
   await expect(c.query("UPDATE public.space_ai_settings SET quota_enabled=false WHERE space_id=$1",[spaceId])).rejects.toBeTruthy();await c.query("ROLLBACK");
   await c.query("BEGIN");await c.query("SET LOCAL ROLE authenticated");await expect(c.query("SELECT * FROM private.ai_credentials")).rejects.toBeTruthy();await c.query("ROLLBACK");
  }}finally{await c.query("ROLLBACK");c.release();}
 });
});
