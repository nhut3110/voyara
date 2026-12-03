import fs from "node:fs";
import { parseEnv } from "node:util";
import { build } from "esbuild";
import path from "node:path";
import { spawn } from "node:child_process";
if (!process.argv.includes("--live"))
  throw new Error(
    "Use --live to explicitly run the local-provider security suite.",
  );
const env = parseEnv(fs.readFileSync(".env.local", "utf8"));
const flow = process.argv.includes("--flow");
const output = flow
  ? ".ai-worker/security-flow-audit.mjs"
  : ".ai-worker/security-audit.mjs";
await build({
  entryPoints: [
    flow ? "scripts/ai-security-flow-audit.ts" : "scripts/ai-security-audit.ts",
  ],
  outfile: output,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  packages: "external",
  alias: {
    "next/server": "next/server.js",
    "@": path.resolve("src"),
    "server-only": path.resolve("tests/shims/server-only.ts"),
  },
  logLevel: "warning",
});
const child = spawn(process.execPath, [output], {
  stdio: "inherit",
  env: {
    ...process.env,
    ...env,
    NODE_ENV: "development",
    APP_ENV: "development",
  },
});
child.on("exit", (code) => process.exit(code ?? 1));
