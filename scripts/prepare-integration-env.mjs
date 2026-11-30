import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { parseEnv } from "node:util";

// Creates an owner-only file for deliberate import into Vercel Production.
// This does not deploy, modify Vercel, print values, or touch global CLI state.
const input = parseEnv(readFileSync(".env.local", "utf8"));
const target = "/private/tmp/voyara-integration-production.env";
const keys = ["GOOGLE_SHEETS_ENABLED", "GOOGLE_SHEETS_CLIENT_ID", "GOOGLE_SHEETS_CLIENT_SECRET", "GOOGLE_SHEETS_REDIRECT_URI", "SHEETS_SYNC_WORKER_SECRET", "AI_DEFAULT_ENABLED", "AI_DEFAULT_PROVIDER_ID", "AI_DEFAULT_BASE_URL", "AI_DEFAULT_API_KEY", "AI_DEFAULT_MODEL", "AI_DEFAULT_CONFIG_VERSION", "AI_DEFAULT_ALLOWED_ENVIRONMENTS"];
const values = {
  ...input,
  GOOGLE_SHEETS_REDIRECT_URI: "https://voyara-nhut3110.vercel.app/api/v1/integrations/google-sheets/callback",
  AI_DEFAULT_ALLOWED_ENVIRONMENTS: "production",
};
for (const key of keys) if (!values[key]?.trim()) throw new Error(`Missing required variable: ${key}`);
if ((values.GOOGLE_PICKER_API_KEY || "").trim() && (values.GOOGLE_PICKER_APP_ID || "").trim()) {
  keys.push("GOOGLE_PICKER_API_KEY", "GOOGLE_PICKER_APP_ID");
}
// No silent overwrite: a prepared file may contain the exact secret already used by a cron job.
writeFileSync(target, keys.map(key => `${key}=${JSON.stringify(values[key])}`).join("\n") + "\n", { mode: 0o600, flag: "wx" });
chmodSync(target, 0o600);
console.log(`Prepared ${keys.length} variables for production in ${target}; values were not printed.`);
console.log("Import only into Production. Configure cron with the same worker secret after deployment.");
