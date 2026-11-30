/** Fail closed for automatic writes: the model must quote the user and must not invent amounts. */
function mentionedNumbers(text: string): Set<number> {
  const result = new Set<number>();
  for (const match of text.toLowerCase().matchAll(/\d+(?:[.,]\d+)*(?:\s*(?:triệu|tr|nghìn|ngàn|k))?/gu)) {
    const raw = match[0].replace(/\s/g, "");
    const suffix = raw.match(/(triệu|tr|nghìn|ngàn|k)$/u)?.[0];
    let number = raw.replace(/(triệu|tr|nghìn|ngàn|k)$/u, "");
    if (/^\d{1,3}(?:[.,]\d{3})+$/.test(number)) number = number.replace(/[.,]/g, "");
    else number = number.replace(",", ".");
    const value = Number(number) * (suffix === "triệu" || suffix === "tr" ? 1000000 : suffix ? 1000 : 1);
    if (Number.isFinite(value)) result.add(value);
  }
  return result;
}
export function proposalMatchesUserEvidence(message: string, proposal: { evidence?: unknown; amountForeignMajor?: unknown; homePaidMinor?: unknown; manualRate?: unknown }, homeScale: number): boolean {
  const evidence = typeof proposal.evidence === "string" ? proposal.evidence.trim() : "";
  if (!evidence || !message.toLocaleLowerCase().includes(evidence.toLocaleLowerCase())) return false;
  const mentioned = mentionedNumbers(message);
  const values = [proposal.amountForeignMajor, proposal.manualRate].filter((v): v is string => typeof v === "string" && v.length > 0).map(Number);
  if (proposal.homePaidMinor != null) values.push(Number(proposal.homePaidMinor) / 10 ** homeScale);
  return values.length > 0 && values.every(value => Number.isFinite(value) && mentioned.has(value));
}
