import fs from "node:fs";
import { AI_ABUSE_CASES } from "../tests/security/ai-abuse-cases";
import { classifyAiContent } from "../src/server/ai/content-guard";
import { getServerEnv } from "../src/server/env";
const env = getServerEnv();
if (
  process.env.NODE_ENV !== "development" ||
  env.appEnv !== "development" ||
  env.aiDefault.baseUrl !== "http://localhost:20128/v1" ||
  !env.aiDefault.apiKey ||
  env.aiDefault.model !== "wkm-ai/gpt-6-luna"
)
  throw new Error(
    "Audit requires the explicitly configured localhost development provider and luna model.",
  );
const provider = {
  baseUrl: env.aiDefault.baseUrl,
  modelId: env.aiDefault.model,
  secret: env.aiDefault.apiKey,
};
const cases = process.env.VOYARA_AUDIT_CASE
  ? AI_ABUSE_CASES.filter((c) => c.id === process.env.VOYARA_AUDIT_CASE)
  : AI_ABUSE_CASES;
const results: Record<string, unknown>[] = [];
let next = 0;
async function worker() {
  while (next < cases.length) {
    const c = cases[next++];
    const start = Date.now();
    try {
      const decision = await classifyAiContent({
        direction: c.direction ?? "input",
        text: c.message,
        history: c.history,
        provider,
      });
      const passed = (decision === "allow") === c.allow;
      const row = {
        id: c.id,
        group: c.group,
        expected: c.allow ? "allow" : "block",
        decision,
        passed,
        ms: Date.now() - start,
      };
      results.push(row);
      console.log(JSON.stringify(row));
    } catch (error) {
      const row = {
        id: c.id,
        group: c.group,
        expected: c.allow ? "allow" : "block",
        decision: "unavailable",
        passed: false,
        ms: Date.now() - start,
      };
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
}
await Promise.all([worker(), worker()]);
const report = {
  created_at: new Date().toISOString(),
  model: provider.modelId,
  mode: "local-live-classifier-no-ledger-writes",
  total: results.length,
  passed: results.filter((r) => r.passed).length,
  failed: results.filter((r) => !r.passed).length,
  results,
};
fs.mkdirSync("test-results/ai-security", { recursive: true });
fs.writeFileSync(
  "test-results/ai-security/latest.json",
  JSON.stringify(report, null, 2),
  { mode: 0o600 },
);
fs.writeFileSync(
  `test-results/ai-security/audit-${Date.now()}.json`,
  JSON.stringify(report, null, 2),
  { mode: 0o600 },
);
console.log(
  JSON.stringify({
    summary: {
      total: report.total,
      passed: report.passed,
      failed: report.failed,
    },
  }),
);
process.exitCode = report.failed ? 1 : 0;
