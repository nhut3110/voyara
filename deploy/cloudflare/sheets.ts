// Ledger writes persist the existing Sheets outbox atomically. Its deployed
// Supabase scheduled sweeper owns delivery; Next after() has no Worker context.
export function scheduleSheetsSync() {}
