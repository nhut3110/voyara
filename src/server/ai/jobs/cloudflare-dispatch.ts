import "server-only";
function config() {
  const raw = process.env.AI_WORKER_URL?.trim();
  const secret = process.env.AI_WORKER_DISPATCH_SECRET?.trim();
  if (!raw && !secret) return null;
  if (!raw || !secret || secret.length < 32) throw new Error("AI_WORKER_DISPATCH_NOT_CONFIGURED");
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || !url.hostname.endsWith(".workers.dev")) throw new Error("AI_WORKER_URL_INVALID");
  return {url:url.origin, secret};
}
export async function checkCloudflareAiWorker() {
  const conf = config();
  if (!conf) return;
  const response = await fetch(`${conf.url}/health`, { headers:{Authorization:`Bearer ${conf.secret}`}, signal:AbortSignal.timeout(15000), cache:"no-store", redirect:"error" });
  if (!response.ok) throw new Error("AI_WORKER_UNAVAILABLE");
}
export async function wakeCloudflareAiJob(jobId: string) {
  const conf = config();
  if (!conf) return;
  const response = await fetch(`${conf.url}/wake`, { method:"POST", headers:{Authorization:`Bearer ${conf.secret}`,"Content-Type":"application/json"}, body:JSON.stringify({job_id:jobId}), signal:AbortSignal.timeout(10000), cache:"no-store", redirect:"error" });
  if (!response.ok) throw new Error("AI_WORKER_DISPATCH_FAILED");
}
