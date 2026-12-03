import { describe, it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({process:vi.fn(), recover:vi.fn(), query:vi.fn()}));
vi.mock("../../deploy/cloudflare/database",()=>({withWorkerDatabase:(fn:()=>unknown)=>fn(),getPrivatePgPool:()=>({query:mocks.query})}));
vi.mock("../../src/server/ai/jobs/worker",()=>({processQueuedAiJob:mocks.process,recoverExpiredJobs:mocks.recover}));
// The entrypoint is JavaScript because its platform interfaces belong to Wrangler.
// @ts-expect-error worker runtime module
import worker from "../../deploy/cloudflare/entry.mjs";
beforeEach(()=>vi.clearAllMocks());
describe("Cloudflare queue boundary",()=>{
  it("does not allow public wake or health requests to spend budget or touch SQL",async()=>{
    const queue={send:vi.fn()};
    const res=await worker.fetch(new Request('https://example.workers.dev/wake',{method:'POST',body:'{}'}),{AI_QUEUE:queue,AI_WORKER_DISPATCH_SECRET:'a'.repeat(48)});
    expect(res.status).toBe(404); expect(queue.send).not.toHaveBeenCalled(); expect(mocks.query).not.toHaveBeenCalled();
  });
  it("keeps safety diagnostics private even though the probe can spend model tokens",async()=>{
    const res=await worker.fetch(new Request('https://example.workers.dev/diagnostics/safety',{method:'POST'}),{AI_WORKER_DISPATCH_SECRET:'a'.repeat(48)});
    expect(res.status).toBe(404);expect(mocks.process).not.toHaveBeenCalled();expect(mocks.query).not.toHaveBeenCalled();
  });
  it("only accepts a job ID, queues metadata and returns without running the model",async()=>{
    const queue={send:vi.fn()}; const id='11111111-1111-4111-8111-111111111111';
    const res=await worker.fetch(new Request('https://example.workers.dev/wake',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(48)},body:JSON.stringify({job_id:id})}),{AI_QUEUE:queue,AI_WORKER_DISPATCH_SECRET:'a'.repeat(48)});
    expect(res.status).toBe(202); expect(queue.send).toHaveBeenCalledWith({job_id:id}); expect(mocks.process).not.toHaveBeenCalled();
  });
  it("awaits durable processing before ack and retries infrastructure failure only",async()=>{
    const message={body:{job_id:'11111111-1111-4111-8111-111111111111'},ack:vi.fn(),retry:vi.fn()};
    mocks.process.mockResolvedValueOnce(false); await worker.queue({messages:[message]}, {});
    expect(message.ack).toHaveBeenCalledOnce(); expect(message.retry).not.toHaveBeenCalled();
    mocks.process.mockRejectedValueOnce(new Error('unreachable'));await worker.queue({messages:[message]}, {});
    expect(message.retry).toHaveBeenCalledWith({delaySeconds:30});
  });
});

 describe("Worker request size boundary",()=>{
  it("rejects null JSON and oversized body without dispatching a queue message",async()=>{
    const queue={send:vi.fn()};
    const env={AI_QUEUE:queue,AI_WORKER_DISPATCH_SECRET:'a'.repeat(48)};
    for(const [body,status] of [['null',400],['x'.repeat(257),413]] as const){
      const response=await worker.fetch(new Request('https://example.workers.dev/wake',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(48)},body}),env);
      expect(response.status).toBe(status);
    }
    expect(queue.send).not.toHaveBeenCalled();
  });
});
