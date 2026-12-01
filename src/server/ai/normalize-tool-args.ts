/** Normalize common nullable-field serialization errors without filling or guessing financial facts. */
export function normalizeToolArgs(name: string, value: unknown, userMessage: string): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  if (name !== "propose_expense") return value;
  const args = { ...(value as Record<string, unknown>) };
  for (const key of ["home_paid", "manual_rate", "payer", "note"]) {
    const field = args[key];
    if (typeof field !== "string" || !/^(none|null)$/i.test(field.trim())) continue;
    // A literal name or note may actually be part of the user's request.
    if ((key === "payer" || key === "note") && userMessage.toLocaleLowerCase().includes(field.trim().toLocaleLowerCase())) continue;
    args[key] = null;
  }
  return args;
}
