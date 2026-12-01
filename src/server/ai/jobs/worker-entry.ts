import { startAiWorker } from "./worker";
process.env.VOYARA_AI_WORKER_PROCESS = "true";
if (!process.env.NODE_ENV)
  Object.assign(process.env, {
    NODE_ENV:
      process.env.APP_ENV === "development" ? "development" : "production",
  });
startAiWorker().catch(() => {
  console.error(
    "AI worker stopped. Check database connectivity and required server environment.",
  );
  process.exitCode = 1;
});
