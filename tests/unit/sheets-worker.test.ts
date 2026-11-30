import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(()=>({query:vi.fn(),fetch:vi.fn()}));
vi.mock("@/server/db/private-pg",()=>({getPrivatePgPool:()=>({query:mocks.query}),withPrivateTransaction:async(fn:(db:{query:typeof mocks.query})=>unknown)=>fn({query:mocks.query})}));
vi.mock("@/server/env",()=>({getServerEnv:()=>({googleSheets:{clientId:"fixture-client",clientSecret:"fixture-secret",leaseSeconds:90,maxConcurrentConnections:1,workerBudgetSeconds:50,googleTimeoutSeconds:10,maxActiveRows:100,batchRows:20,maxPayloadBytes:1000000,maxAttempts:5,readsPerMinuteProject:200,writesPerMinuteProject:200,readsPerMinuteGoogleUser:50,writesPerMinuteGoogleUser:50}})}));
import { runGoogleSheetsWorker } from "@/server/integrations/google-sheets/worker";

describe("Sheets confirmed-write and retry invariants",()=>{
  beforeEach(()=>{
    vi.stubGlobal("fetch",mocks.fetch);mocks.fetch.mockReset();mocks.query.mockReset();
    mocks.query.mockImplementation(async(sql:string)=>{
      if(sql.includes("consume_rate_limit"))return {rows:[{allowed:true}],rowCount:1};
      if(sql.startsWith("UPDATE private.google_sheet_connections c SET lease_owner"))return {rows:[{id:"connection"}],rowCount:1};
      if(sql.includes("SELECT c.*,g.vault_refresh_secret_id"))return {rows:[{id:"connection",space_id:"space",generation:1,include_notes:false,spreadsheet_id:"spreadsheet",managed_sheet_ids:{expenses:42},credential_version:1,vault_refresh_secret_id:"secret"}],rowCount:1};
      if(sql.includes("vault_read_secret"))return {rows:[{secret:"fixture-refresh-token"}],rowCount:1};
      if(sql.includes("AS watermark"))return {rows:[{watermark:"1",metadata_sequence:"1"}],rowCount:1};
      if(sql.includes("SELECT e.*,e.expense_date"))return {rows:[{id:"expense",version:1,title:"=SUM(A1)",category_slug:"restaurants",expense_date:"2026-11-30",expense_stage:"during_trip",payer_kind:"member",payer_display_name_snapshot:"Test",foreign_currency_code:"CNY",foreign_currency_scale:2,amount_foreign_minor:"5000",home_currency_code:"VND",home_currency_scale:0,amount_home_minor:"190000",fx_mode:"manual_rate",rate_home_per_foreign:"3800",created_at:new Date("2026-11-30"),updated_at:new Date("2026-11-30"),note:"private note"}],rowCount:1};
      if(sql.startsWith("SELECT * FROM private.sheet_row_slots"))return {rows:[],rowCount:0};
      if(sql.includes("INSERT INTO private.sheet_row_slots"))return {rows:[{expense_id:"expense",row_index:2,last_written_version:0,last_written_sequence:"0"}],rowCount:1};
      return {rows:[{id:"connection"}],rowCount:1};
    });
    mocks.fetch.mockImplementation(async(url:string)=>{
      if(url.includes("oauth2.googleapis.com"))return Response.json({access_token:"fixture-access-token"});
      if(url.includes("/values/"))return Response.json({values:[]});
      if(url.includes(":batchUpdate"))return Response.json({replies:[]});
      return Response.json({sheets:[{properties:{sheetId:42,title:"Managed",gridProperties:{rowCount:100,columnCount:30}},developerMetadata:[{metadataKey:"voyara_connection",metadataValue:"connection:1"}]}]});
    });
  });
  it("acks only after upstream confirmation and writes strings without formulas or opted-out notes",async()=>{
    const result=await runGoogleSheetsWorker();
    expect(result.written_rows).toBe(1);
    const write=mocks.fetch.mock.calls.find(([url])=>String(url).includes(":batchUpdate"));
    const body=JSON.parse(String(write?.[1]?.body));
    expect(JSON.stringify(body)).toContain('"stringValue":"=SUM(A1)"');
    expect(JSON.stringify(body)).not.toContain("formulaValue");
    expect(JSON.stringify(body)).not.toContain("private note");
    expect(mocks.query.mock.calls.some(([sql])=>String(sql).includes("ack_state='acked'"))).toBe(true);
  });
  it("does not ack or update written slot versions when Google write outcome is unknown",async()=>{
    const previous=mocks.fetch.getMockImplementation()!;
    mocks.fetch.mockImplementation(async(...args)=>{if(String(args[0]).includes(":batchUpdate"))throw new Error("network timeout");return previous(...args);});
    const result=await runGoogleSheetsWorker();
    expect(result.failed_connections).toBe(1);
    expect(mocks.query.mock.calls.some(([sql])=>String(sql).includes("ack_state='acked'"))).toBe(false);
    expect(mocks.query.mock.calls.some(([sql])=>String(sql).includes("SET last_written_version"))).toBe(false);
    expect(mocks.query.mock.calls.some(([sql])=>String(sql).includes("attempts=attempts+1"))).toBe(true);
  });
  it("defers safely when shared Google quota is exhausted", async () => {
    const previous = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation(async (...args) => {
      if (String(args[0]).includes("consume_rate_limit")) return { rows: [{ allowed: false }], rowCount: 1 };
      return previous(...args);
    });
    const result = await runGoogleSheetsWorker();
    expect(result.failed_connections).toBe(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.query.mock.calls.some(([sql]) => String(sql).includes("ack_state='acked'"))).toBe(false);
    expect(mocks.query.mock.calls.some(call => JSON.stringify(call[1]).includes("GOOGLE_QUOTA_DELAY"))).toBe(true);
  });
  it("does not write Google data after the connection grant is invalidated", async () => {
    const previous = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation(async (...args) => {
      if (String(args[0]).includes("SELECT 1 FROM private.google_sheet_connections c JOIN public.spaces")) return { rows: [], rowCount: 0 };
      return previous(...args);
    });
    const result = await runGoogleSheetsWorker();
    expect(result.failed_connections).toBe(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.query.mock.calls.some(([sql]) => String(sql).includes("ack_state='acked'"))).toBe(false);
  });

});
