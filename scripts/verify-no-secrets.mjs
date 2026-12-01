import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const STATIC_DIR = path.join(ROOT, ".next", "static");

if (!fs.existsSync(STATIC_DIR)) {
  console.error("Missing .next/static — run `npm run build` before `verify:bundle`.");
  process.exit(1);
}

// Patterns that must NEVER appear inside client-downloaded `.next/static` assets
const FORBIDDEN_SUBSTRINGS = [
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "AI_DEFAULT_API_KEY",
  "AI_CREDENTIAL_KEYS_JSON",
  "AI_JOB_KEYS_JSON",
  "AI_WORKER_DISPATCH_SECRET",
  "AUTH_SESSION_ENCRYPTION_KEYS_JSON",
  "INVITE_CONTEXT_ENCRYPTION_KEYS_JSON",
  "MFA_RECOVERY_PEPPERS_JSON",
  "CURSOR_SIGNING_KEY_BASE64",
  "SHEETS_SYNC_WORKER_SECRET",
  "GOOGLE_SHEETS_CLIENT_SECRET",
  "AUTH_GOOGLE_CLIENT_SECRET",
  "TURNSTILE_SECRET_KEY",
  "postgresql://",
  "postgres://",
];

// Also load non-empty secret values from `.env.local` (if present) without ever printing them!
const envLocalPath = path.join(ROOT, ".env.local");
const secretEnvKeys = [
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "AI_DEFAULT_API_KEY",
  "AI_CREDENTIAL_KEYS_JSON",
  "AI_JOB_KEYS_JSON",
  "AI_WORKER_DISPATCH_SECRET",
  "DATABASE_URL",
  "DIRECT_URL",
  "AUTH_SESSION_ENCRYPTION_KEYS_JSON",
  "INVITE_CONTEXT_ENCRYPTION_KEYS_JSON",
  "MFA_RECOVERY_PEPPERS_JSON",
  "CURSOR_SIGNING_KEY_BASE64",
  "SHEETS_SYNC_WORKER_SECRET",
  "GOOGLE_SHEETS_CLIENT_SECRET",
  "AUTH_GOOGLE_CLIENT_SECRET",
  "TURNSTILE_SECRET_KEY",
];
const secretValuesToCheck = [];

if (fs.existsSync(envLocalPath)) {
  const lines = fs.readFileSync(envLocalPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (secretEnvKeys.includes(key) && val.length >= 12) {
      secretValuesToCheck.push({ key, val });
      if (key.endsWith('_JSON')) {
        try {
          for (const part of Object.values(JSON.parse(val))) {
            if (typeof part === 'string' && part.length >= 12) secretValuesToCheck.push({ key, val: part });
          }
        } catch { throw new Error('Invalid secret key ring JSON'); }
      }
    }
  }
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (/\.(js|mjs|css|json|html|rsc|body|txt)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const prerendered = path.join(ROOT, '.next', 'server', 'app');
const files = [...walkFiles(STATIC_DIR), ...(fs.existsSync(prerendered)
  ? walkFiles(prerendered).filter(f => /\.(html|rsc|body|txt)$/.test(f)) : [])];
const violations = [];

for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  const rel = path.relative(ROOT, file);

  for (const forbidden of FORBIDDEN_SUBSTRINGS) {
    if (content.includes(forbidden)) {
      violations.push(`${rel}: matched forbidden token marker "${forbidden}"`);
    }
  }

  // Supabase SDK contains startsWith("sb_secret_") as a format classifier.
  // Detect actual key material; the literal prefix alone is not a credential.
  if (/sb_secret_[A-Za-z0-9_-]{16,}/.test(content)) {
    violations.push(`${rel}: matched Supabase secret key material`);
  }

  for (const { key, val } of secretValuesToCheck) {
    if (content.includes(val)) {
      violations.push(`${rel}: leaked runtime secret value from ${key}`);
    }
  }
}

if (violations.length > 0) {
  console.error("Bundle secret scan FAILED:");
  for (const v of violations) {
    console.error(` - ${v}`);
  }
  process.exit(1);
}

console.log(
  `Bundle secret scan PASSED: scanned ${files.length} client assets and prerendered responses with 0 secret leaks.`
);
