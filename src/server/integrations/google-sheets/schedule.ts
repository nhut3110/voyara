import "server-only";
import { after } from "next/server";
import { getServerEnv } from "@/server/env";
import { runGoogleSheetsWorker } from "./worker";

/** Best-effort immediate dispatch; durable outbox + scheduled sweeper handle retries. */
export function scheduleSheetsSync() {
  if (!getServerEnv().googleSheets.enabled) return;
  after(async () => {
    try { await runGoogleSheetsWorker(); }
    catch { console.warn("VOYARA_SHEETS_DISPATCH_FAILED"); }
  });
}
