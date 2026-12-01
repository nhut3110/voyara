import fs from "node:fs";
import path from "node:path";
let cachedSystemPrompt: string | null = null;
export function loadCanonicalSystemPrompt(): string {
  if (cachedSystemPrompt && process.env.NODE_ENV !== "development")
    return cachedSystemPrompt;
  const promptPath = path.resolve(process.cwd(), "docs/prompts/system.md");
  const raw = fs.readFileSync(promptPath, "utf8");
  const sepIdx = raw.indexOf("---");
  const base = sepIdx >= 0 ? raw.slice(sepIdx + 3).trim() : raw.trim();
  const skills = [
    fs.readFileSync(
      path.resolve(process.cwd(), "docs/prompts/skills/expense.md"),
      "utf8",
    ),
    fs.readFileSync(
      path.resolve(process.cwd(), "docs/prompts/skills/ledger.md"),
      "utf8",
    ),
  ];
  cachedSystemPrompt = [base, ...skills].join("\n\n");
  return cachedSystemPrompt;
}
