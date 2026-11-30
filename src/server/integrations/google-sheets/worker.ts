import "server-only";
import crypto from "node:crypto";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool, withPrivateTransaction } from "@/server/db/private-pg";
import { formatDeletedExpenseSlotRow, formatExpenseProjectionRow, SHEETS_PROJECTION_HEADERS } from "./projection";
import { getCategoryBySlug } from "@/lib/catalogs";
import type { ExpenseStage, FxMode } from "@/lib/money";

class SyncError extends Error { constructor(public readonly safeCode: string) { super(safeCode); } }
type Connection = { id: string; space_id: string; google_sub: string; generation: number; include_notes: boolean; spreadsheet_id: string | null; spreadsheet_title: string | null; managed_sheet_ids: { expenses?: number }; credential_version: number; vault_refresh_secret_id: string };

/** Fixed Google origins, no redirects, bounded response, no upstream bodies in logs/errors. */
async function googleJson(url: string, init: RequestInit = {}, googleUser?: string) {
  const env = getServerEnv();
  const write = init.method === "POST" || init.method === "PUT" || init.method === "PATCH";
  const projectLimit = write ? env.googleSheets.writesPerMinuteProject : env.googleSheets.readsPerMinuteProject;
  const userLimit = write ? env.googleSheets.writesPerMinuteGoogleUser : env.googleSheets.readsPerMinuteGoogleUser;
  for (const [key, limit] of [[`sheets:${write ? "write" : "read"}:project`, projectLimit], ...(googleUser ? [[`sheets:${write ? "write" : "read"}:google:${googleUser}`, userLimit]] : [])] as Array<[string, number]>) {
    const quota = await getPrivatePgPool().query("SELECT * FROM private.consume_rate_limit($1,$2,60)", [key,limit]);
    if (!quota.rows[0]?.allowed) throw new SyncError("GOOGLE_QUOTA_DELAY");
  }
  const response = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(env.googleSheets.googleTimeoutSeconds * 1000) });
  if (!response.ok) throw new SyncError(`GOOGLE_${response.status}`);
  const reader = response.body?.getReader();
  if (!reader) return {};
  let size = 0; const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new SyncError("GOOGLE_RESPONSE_TOO_LARGE"); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

export async function runGoogleSheetsWorker() {
  const env = getServerEnv(); const pool = getPrivatePgPool();
  const lease = crypto.randomUUID(); const started = Date.now();
  const claimed = await pool.query(`UPDATE private.google_sheet_connections c SET lease_owner=$1,lease_until=now()+make_interval(secs=>$2),updated_at=now()
    WHERE c.id IN (SELECT c2.id FROM private.google_sheet_connections c2 JOIN public.spaces s ON s.id=c2.space_id
      WHERE c2.disconnected_at IS NULL AND c2.state IN ('backfilling','syncing','up_to_date','retrying')
        AND s.deleted_at IS NULL AND s.status='active' AND s.owner_id=c2.exporting_owner_id
        AND (c2.lease_until IS NULL OR c2.lease_until<now())
        AND EXISTS(SELECT 1 FROM private.sheet_sync_outbox o WHERE o.space_id=c2.space_id AND o.ack_state='pending' AND o.next_attempt_at<=now())
      ORDER BY c2.updated_at LIMIT $3 FOR UPDATE OF c2 SKIP LOCKED) RETURNING c.id`, [lease,env.googleSheets.leaseSeconds,env.googleSheets.maxConcurrentConnections]);
  const summary = { claimed_connections: claimed.rowCount ?? 0, written_rows: 0, synced_connections: 0, failed_connections: 0 };

  for (const claimedRow of claimed.rows) {
    if (Date.now()-started > (env.googleSheets.workerBudgetSeconds-env.googleSheets.googleTimeoutSeconds)*1000) break;
    let conn: Connection | undefined;
    const assertLease = async () => {
      if (!conn) throw new SyncError("CONNECTION_INVALIDATED");
      const check = await pool.query(`SELECT 1 FROM private.google_sheet_connections c JOIN public.spaces s ON s.id=c.space_id JOIN private.google_oauth_grants g ON g.connection_id=c.id
        WHERE c.id=$1 AND c.generation=$2 AND c.lease_owner=$3 AND c.lease_until>now() AND c.disconnected_at IS NULL
          AND c.state IN ('backfilling','syncing','up_to_date','retrying') AND s.deleted_at IS NULL AND s.status='active'
          AND s.owner_id=c.exporting_owner_id AND g.revoked_at IS NULL AND g.credential_version=$4`, [conn.id,conn.generation,lease,conn.credential_version]);
      if (!check.rowCount) throw new SyncError("CONNECTION_INVALIDATED");
    };
    try {
      const result = await pool.query(`SELECT c.*,g.vault_refresh_secret_id,g.credential_version FROM private.google_sheet_connections c JOIN private.google_oauth_grants g ON g.connection_id=c.id WHERE c.id=$1 AND g.revoked_at IS NULL`,[claimedRow.id]);
      conn = result.rows[0] as Connection | undefined;
      await assertLease(); if (!conn) continue;
      const secret = await pool.query("SELECT private.vault_read_secret($1) AS secret",[conn.vault_refresh_secret_id]);
      if (!secret.rows[0]?.secret) throw new SyncError("GOOGLE_GRANT_MISSING");
      const token = await googleJson("https://oauth2.googleapis.com/token", { method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:env.googleSheets.clientId!,client_secret:env.googleSheets.clientSecret!,refresh_token:String(secret.rows[0].secret),grant_type:"refresh_token"}) });
      if (typeof token.access_token!=="string") throw new SyncError("GOOGLE_TOKEN_INVALID");
      const headers = {Authorization:`Bearer ${token.access_token}`,"Content-Type":"application/json"};
      const read = (url: string) => googleJson(url,{headers},conn!.google_sub);
      const write = async (url: string, body: unknown) => { await assertLease(); return googleJson(url,{method:"POST",headers,body:JSON.stringify(body)},conn!.google_sub); };

      let spreadsheetId = conn.spreadsheet_id;
      if (!spreadsheetId) throw new SyncError("DESTINATION_REQUIRED");
      if (spreadsheetId.startsWith("pending_create_")) {
        const marker = spreadsheetId;
        const query = new URLSearchParams({q:`trashed=false and appProperties has { key='voyara_creation' and value='${marker}' }`,fields:"files(id,name)",pageSize:"10"});
        const found = await read(`https://www.googleapis.com/drive/v3/files?${query}`);
        const files = (found.files ?? []) as Array<{id:string;name:string}>;
        if (files.length>1) throw new SyncError("GOOGLE_CREATION_AMBIGUOUS");
        const file = files[0] ?? await write("https://www.googleapis.com/drive/v3/files?fields=id,name",{name:conn.spreadsheet_title || "Voyara",mimeType:"application/vnd.google-apps.spreadsheet",appProperties:{voyara_creation:marker}}) as {id:string;name:string};
        if (!file.id) throw new SyncError("GOOGLE_FILE_INVALID");
        spreadsheetId=file.id;
        await assertLease();
        await pool.query(`UPDATE private.google_sheet_connections SET spreadsheet_id=$2,spreadsheet_title=$3,spreadsheet_url=$4 WHERE id=$1 AND lease_owner=$5 AND generation=$6`,[conn.id,spreadsheetId,file.name,`https://docs.google.com/spreadsheets/d/${spreadsheetId}`,lease,conn.generation]);
      }
      const root=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
      const metadata=await read(`${root}?fields=sheets(properties,developerMetadata)`);
      const sheets=(metadata.sheets ?? []) as Array<{properties:{sheetId:number;title:string;gridProperties?:{rowCount:number;columnCount:number}};developerMetadata?:Array<{metadataKey:string;metadataValue:string}>}>;
      const ownershipMarker=`${conn.id}:${conn.generation}`;
      let managed=sheets.find(s=>s.developerMetadata?.some(m=>m.metadataKey==="voyara_connection" && m.metadataValue===ownershipMarker));
      const sheetId=managed?.properties.sheetId ?? Number.parseInt(crypto.createHash("sha256").update(ownershipMarker).digest("hex").slice(0,7),16);
      const title=`Voyara ${conn.space_id.slice(0,8)} g${conn.generation}`;
      if (!managed) {
        if (conn.managed_sheet_ids?.expenses!==undefined || sheets.some(s=>s.properties.sheetId===sheetId || s.properties.title===title)) throw new SyncError("GOOGLE_STRUCTURE_CHANGED");
        await write(`${root}:batchUpdate`,{requests:[{addSheet:{properties:{sheetId,title,gridProperties:{rowCount:Math.min(env.googleSheets.maxActiveRows+1,1001),columnCount:SHEETS_PROJECTION_HEADERS.length,frozenRowCount:1}}}},{createDeveloperMetadata:{developerMetadata:{metadataKey:"voyara_connection",metadataValue:ownershipMarker,visibility:"DOCUMENT",location:{sheetId}}}}]});
        managed={properties:{sheetId,title,gridProperties:{rowCount:Math.min(env.googleSheets.maxActiveRows+1,1001),columnCount:SHEETS_PROJECTION_HEADERS.length}}};
        await pool.query("UPDATE private.google_sheet_connections SET managed_sheet_ids=$2 WHERE id=$1 AND lease_owner=$3 AND generation=$4",[conn.id,JSON.stringify({expenses:sheetId}),lease,conn.generation]);
      }
      if (conn.managed_sheet_ids?.expenses!==undefined && conn.managed_sheet_ids.expenses!==sheetId) throw new SyncError("GOOGLE_STRUCTURE_CHANGED");
      const watermarkResult=await pool.query(`SELECT COALESCE(max(source_sequence),0)::text AS watermark,COALESCE(max(source_sequence) FILTER(WHERE resource_type='space'),0)::text AS metadata_sequence FROM private.sheet_sync_outbox WHERE space_id=$1 AND ack_state='pending'`,[conn.space_id]);
      const watermark=String(watermarkResult.rows[0].watermark); const metadataSequence=String(watermarkResult.rows[0].metadata_sequence);
      const snapshot=await withPrivateTransaction(async db=>{
        await db.query("SELECT id FROM private.google_sheet_connections WHERE id=$1 FOR UPDATE",[conn!.id]);
        const expenses=await db.query(`SELECT e.*,e.expense_date::text AS expense_date,e.fx_observed_date::text AS fx_observed_date FROM public.expenses e WHERE e.space_id=$1 ORDER BY e.id LIMIT $2`,[conn!.space_id,env.googleSheets.maxActiveRows+1]);
        if (expenses.rows.length>env.googleSheets.maxActiveRows) throw new SyncError("GOOGLE_CAPACITY_REACHED");
        const slots=await db.query("SELECT * FROM private.sheet_row_slots WHERE connection_id=$1 AND generation=$2",[conn!.id,conn!.generation]);
        const byId=new Map(slots.rows.map(s=>[String(s.expense_id),s])); let nextRow=Math.max(1,...slots.rows.map(s=>Number(s.row_index)))+1;
        for(const expense of expenses.rows) if(!byId.has(String(expense.id))){
          const slot=await db.query(`INSERT INTO private.sheet_row_slots(connection_id,generation,expense_id,row_index) VALUES($1,$2,$3,$4) RETURNING *`,[conn!.id,conn!.generation,expense.id,nextRow++]);byId.set(String(expense.id),slot.rows[0]);
        }
        return expenses.rows.map(expense=>({expense,slot:byId.get(String(expense.id))!}));
      });
      const needed=snapshot.filter(({expense,slot})=>Number(slot.last_written_version)<Number(expense.version) || BigInt(slot.last_written_sequence)<BigInt(metadataSequence));
      // Detect sorting/inserting/deleting rows or header edits before touching fixed slots.
      const maxSlot=Math.max(1,...snapshot.map(s=>Number(s.slot.row_index)));
      const escapedTitle=managed.properties.title.replace(/'/g,"''");
      const identityValues=await read(`${root}/values/${encodeURIComponent(`'${escapedTitle}'!A1:A${maxSlot}`)}`);
      const identities=(identityValues.values ?? []) as string[][];
      const hasWritten=snapshot.some(s=>Number(s.slot.last_written_version)>0);
      if(hasWritten && identities[0]?.[0]!==SHEETS_PROJECTION_HEADERS[0]) throw new SyncError("GOOGLE_STRUCTURE_CHANGED");
      for(const {expense,slot} of snapshot) if(Number(slot.last_written_version)>0 && identities[Number(slot.row_index)-1]?.[0]!==String(expense.id)) throw new SyncError("GOOGLE_STRUCTURE_CHANGED");
      const batch=needed.slice(0,env.googleSheets.batchRows);
      const requests: unknown[]=[{updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:SHEETS_PROJECTION_HEADERS.length},rows:[{values:SHEETS_PROJECTION_HEADERS.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:"userEnteredValue"}}];
      const requiredRows=Math.max(2,...snapshot.map(s=>Number(s.slot.row_index))) ;
      if ((managed.properties.gridProperties?.rowCount ?? 0)<requiredRows) requests.unshift({updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount:requiredRows,columnCount:SHEETS_PROJECTION_HEADERS.length}},fields:"gridProperties.rowCount,gridProperties.columnCount"}});
      for(const {expense:e,slot} of batch){
        const projected=e.deleted_at ? formatDeletedExpenseSlotRow({expenseId:String(e.id),expenseVersion:Number(e.version),sourceSequence:watermark}) : formatExpenseProjectionRow({expenseId:String(e.id),expenseVersion:Number(e.version),expenseStage:e.expense_stage as ExpenseStage,paymentDate:String(e.expense_date).slice(0,10),title:String(e.title),categorySlug:String(e.category_slug),categoryLabel:getCategoryBySlug(String(e.category_slug))?.label_vi ?? String(e.category_slug),payerKind:e.payer_kind as "member"|"external",payerName:String(e.payer_display_name_snapshot),originalCurrency:String(e.foreign_currency_code).trim(),originalScale:Number(e.foreign_currency_scale),originalAmountMinor:String(e.amount_foreign_minor),homeCurrency:String(e.home_currency_code).trim(),homeScale:Number(e.home_currency_scale),homeAmountMinor:String(e.amount_home_minor),fxMode:e.fx_mode as FxMode,rateHomePerOriginal:String(e.rate_home_per_foreign),fxObservedDate:e.fx_observed_date?String(e.fx_observed_date).slice(0,10):null,fxProvider:e.fx_provider,note:e.note,hasAttachment:Boolean(e.attachment_id),createdAt:new Date(e.created_at).toISOString(),updatedAt:new Date(e.updated_at).toISOString(),sourceSequence:watermark},{includeNotes:conn.include_notes});
        requests.push({updateCells:{range:{sheetId,startRowIndex:Number(slot.row_index)-1,endRowIndex:Number(slot.row_index),startColumnIndex:0,endColumnIndex:SHEETS_PROJECTION_HEADERS.length},rows:[{values:projected.cells}],fields:"userEnteredValue"}});
      }
      if(Buffer.byteLength(JSON.stringify({requests}))>env.googleSheets.maxPayloadBytes) throw new SyncError("GOOGLE_BATCH_TOO_LARGE");
      await write(`${root}:batchUpdate`,{requests});
      await assertLease();
      await withPrivateTransaction(async db=>{
        const live=await db.query("SELECT id FROM private.google_sheet_connections WHERE id=$1 AND generation=$2 AND lease_owner=$3 AND disconnected_at IS NULL FOR UPDATE",[conn!.id,conn!.generation,lease]);
        if(!live.rowCount) throw new SyncError("CONNECTION_INVALIDATED");
        for(const {expense,slot} of batch) await db.query("UPDATE private.sheet_row_slots SET last_written_version=$4,last_written_sequence=$5,record_status=$6 WHERE connection_id=$1 AND generation=$2 AND expense_id=$3",[conn!.id,conn!.generation,slot.expense_id,expense.version,watermark,expense.deleted_at?"deleted":"active"]);
        if(needed.length<=batch.length){
          await db.query("UPDATE private.sheet_sync_outbox SET ack_state='acked' WHERE space_id=$1 AND source_sequence<=$2 AND ack_state='pending'",[conn!.space_id,watermark]);
          await db.query(`UPDATE private.google_sheet_connections SET last_confirmed_sequence=$2,last_synced_at=now(),state=CASE WHEN EXISTS(SELECT 1 FROM private.sheet_sync_outbox WHERE space_id=$3 AND ack_state='pending') THEN 'syncing' ELSE 'up_to_date' END,safe_error_code=NULL,note_clear_pending=false WHERE id=$1`,[conn!.id,watermark,conn!.space_id]);
          summary.synced_connections++;
        }
      });
      summary.written_rows+=batch.length;
    } catch(error){
      summary.failed_connections++;
      const code=error instanceof SyncError?error.safeCode:"GOOGLE_TEMPORARY_FAILURE";
      if(conn && code!=="CONNECTION_INVALIDATED"){
        const state=code==="GOOGLE_401"||code==="GOOGLE_GRANT_MISSING"?"needs_reauth":code==="GOOGLE_STRUCTURE_CHANGED"?"paused_structure_changed":code==="GOOGLE_CAPACITY_REACHED"?"capacity_reached":code==="GOOGLE_CREATION_AMBIGUOUS"?"needs_attention":"retrying";
        if (code === "GOOGLE_QUOTA_DELAY" || code === "GOOGLE_429") {
          // Provider throttling is not a failed projection and must not exhaust retries.
          await pool.query(`UPDATE private.sheet_sync_outbox SET next_attempt_at=now()+interval '60 seconds',last_error_code=$2 WHERE space_id=$1 AND ack_state='pending'`,[conn.space_id,code]);
        } else {
          await pool.query(`UPDATE private.sheet_sync_outbox SET attempts=attempts+1,next_attempt_at=now()+make_interval(secs=>LEAST(3600,POWER(2,LEAST(attempts+1,11))::integer)),last_error_code=$2,ack_state=CASE WHEN attempts+1>=$3 THEN 'dead_letter' ELSE ack_state END WHERE space_id=$1 AND ack_state='pending'`,[conn.space_id,code,env.googleSheets.maxAttempts]);
        }
        await pool.query(`UPDATE private.google_sheet_connections SET state=CASE WHEN EXISTS(SELECT 1 FROM private.sheet_sync_outbox WHERE space_id=$4 AND ack_state='dead_letter') THEN 'needs_attention' ELSE $2 END,safe_error_code=$3 WHERE id=$1 AND lease_owner=$5`,[conn.id,state,code,conn.space_id,lease]);
      }
    } finally { await pool.query("UPDATE private.google_sheet_connections SET lease_owner=NULL,lease_until=NULL WHERE id=$1 AND lease_owner=$2",[claimedRow.id,lease]); }
  }
  // Connections claimed but skipped by the execution budget must not wait for lease expiry.
  await pool.query("UPDATE private.google_sheet_connections SET lease_owner=NULL,lease_until=NULL WHERE lease_owner=$1",[lease]);
  return summary;
}
