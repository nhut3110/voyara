import { getServerEnv, validateAiDefaultReadiness } from '../../src/server/env';
import {classifyAiContent,trustedAiSafetyProvider} from '../../src/server/ai/content-guard';
import { timingSafeEqual } from 'node:crypto';
import { withWorkerDatabase, getPrivatePgPool } from './database';
import { processQueuedAiJob, recoverExpiredJobs } from '../../src/server/ai/jobs/worker';

function authorized(request, env) {
  const expected = env.AI_WORKER_DISPATCH_SECRET;
  const actual = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!expected || expected.length < 32) return false;
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function sweep(env) {
  await withWorkerDatabase(async () => {
    await recoverExpiredJobs();
    await getPrivatePgPool().query("SELECT private.cleanup_admin_audit()");
    const pool = getPrivatePgPool();
    await pool.query("INSERT INTO private.ai_worker_health(id,heartbeat_at) VALUES('cloudflare-queue',now()) ON CONFLICT(id) DO UPDATE SET heartbeat_at=now()");
    const pending = await pool.query("SELECT id FROM private.ai_jobs WHERE status='queued' AND expires_at>now() ORDER BY created_at LIMIT 10");
    if (pending.rows.length) await env.AI_QUEUE.sendBatch(pending.rows.map(row => ({ body: { job_id: row.id } })));
  }, env.AI_DATABASE);
}
export default {
  async fetch(request, env) {
    if (!authorized(request, env)) return new Response('Not found', {status:404});
    const path = new URL(request.url).pathname;
    if (path === '/diagnostics/safety' && request.method === 'POST') {
      let diagnostic=null;
      try {
        const config=getServerEnv();
        const decision=await classifyAiContent({direction:'input',text:'100 CNY at 3500 VND per CNY equals how many VND? Do not create expenses.',provider:trustedAiSafetyProvider(config),onDiagnostic:info=>{diagnostic=info;}});
        return Response.json({ok:true,decision},{headers:{'Cache-Control':'no-store'}});
      } catch {
        return Response.json({ok:false,readiness:validateAiDefaultReadiness(process.env).reason,diagnostic},{status:503,headers:{'Cache-Control':'no-store'}});
      }
    }
    if (path === '/health' && request.method === 'GET') {
      await withWorkerDatabase(async () => {
        await getPrivatePgPool().query("INSERT INTO private.ai_worker_health(id,heartbeat_at) VALUES('cloudflare-queue',now()) ON CONFLICT(id) DO UPDATE SET heartbeat_at=now()");
      }, env.AI_DATABASE);
      return Response.json({ok:true, runtime:'cloudflare-queue'}, {headers:{'Cache-Control':'no-store'}});
    }
    if (path !== '/wake' || request.method !== 'POST') return new Response('Not found', {status:404});
    if (Number(request.headers.get('content-length') ?? 0) > 256) return new Response(null,{status:413});
    const reader=request.body?.getReader();
    if (!reader) return new Response(null,{status:400});
    let size=0;const chunks=[];
    try {
      while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>256){await reader.cancel();return new Response(null,{status:413});}chunks.push(part.value);}
    } finally {reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const raw=new TextDecoder().decode(bytes);
    let data; try {data = JSON.parse(raw);} catch {return new Response(null,{status:400});}
    if (!data || typeof data !== 'object' || Array.isArray(data)) return new Response(null,{status:400});
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.job_id ?? '')) return new Response(null,{status:400});
    await env.AI_QUEUE.send({job_id:data.job_id});
    return Response.json({accepted:true},{status:202,headers:{'Cache-Control':'no-store'}});
  },
  async queue(batch, env) {
    for (const message of batch.messages) {
      try {
        if (!/^[0-9a-f-]{36}$/i.test(message.body?.job_id ?? '')) {message.ack(); continue;}
        await withWorkerDatabase(() => processQueuedAiJob(message.body.job_id), env.AI_DATABASE);
        message.ack();
      } catch {
        // A queued job can be claimed later. A running/uncertain job is never
        // replayed: the DB lease reaper marks it interrupted, preserving writes.
        console.error('VOYARA_AI_QUEUE_DELIVERY_FAILED');
        message.retry({delaySeconds:30});
      }
    }
  },
  async scheduled(_event, env, ctx) {
    // Provisioning may intentionally stop before secrets are approved. Stay
    // dormant instead of creating one scheduled error every minute.
    if (!env.AI_WORKER_DISPATCH_SECRET || !env.AI_JOB_KEYS_JSON || !env.AI_DATABASE) return;
    ctx.waitUntil(sweep(env));
  },
};
