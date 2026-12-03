import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ space: vi.fn(), query: vi.fn() }));
vi.mock("@/server/spaces/service", () => ({ getAuthorizedSpaceDetail: mocks.space }));
vi.mock("@/server/db/private-pg", () => ({ getPrivatePgPool: () => ({ query: mocks.query }) }));
vi.mock("@/server/env", () => ({ getServerEnv: () => ({ cursorSigningKey: Buffer.alloc(32,1), aiRegistry: [], aiDefault: { enabled: true,baseUrl: "https://default.example/v1",model: "fixture", apiKey: "operator-fixture-key" } }) }));
vi.mock("@/server/auth/session", () => ({ requireAuthenticatedSession: async () => ({ userId: "user", accessToken: "fixture-token" }) }));
import { resolveSpaceAiStatus, getOwnerSpaceAiSettings } from "@/server/ai/settings";
import { dispatchBoundAiTool } from "@/server/ai/dispatcher";
import { GET } from "@/app/api/v1/spaces/[spaceId]/ai/status/route";
import { NextRequest } from "next/server";
const actor = { userId: "user",spaceId: "space",accessToken: "fixture-token" };
beforeEach(() => vi.resetAllMocks());
describe("provider tenant access and public status boundary", () => {
  it.each(["editor","viewer"])("denies %s access to saved provider settings before any private read", async (role) => {
    mocks.space.mockResolvedValue({ role });
    await expect(getOwnerSpaceAiSettings(actor)).rejects.toMatchObject({ status: 403 });
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it.each([[false,false],[true,true]])("allows a viewer only when owner explicitly shares (flag=%s)", async (shared, allowed) => {
    mocks.space.mockResolvedValue({ role: "viewer" });
    mocks.query.mockResolvedValueOnce({ rows: [{ mode: "custom", allow_viewers: shared, key_present: true, base_url: "https://custom.example/private-path/v1",selected_model_id:"fixture" }] }).mockResolvedValueOnce({rowCount:1});
    expect((await resolveSpaceAiStatus(actor)).available).toBe(allowed);
  });
  it("lets a viewer read categories but refuses draft mutations before touching the database", async () => {
    mocks.space.mockResolvedValue({ role: "viewer",timezone:"Asia/Shanghai" });
    const ctx = { accessToken:"fixture",userId:"user",spaceId:"space",conversationId:"conversation",selectedAttachmentIds:[],createdDraftIds:[] };
    expect((await dispatchBoundAiTool(ctx,"list_categories",{})).ok).toBe(true);
    const result = await dispatchBoundAiTool(ctx,"propose_expense",{title:"Lunch",category_slug:"restaurants",expense_date:"2026-12-02",foreign_currency:"VND",amount_foreign:"50000",home_paid:null,manual_rate:null,payer:null,note:null,evidence:"Lunch 50000 VND",expense_stage:"during_trip"});
    expect(result).toMatchObject({ok:false,error:{code:"FORBIDDEN"}});
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("returns opaque consent tokens, never the endpoint, origin or stored credentials", async () => {
    mocks.space.mockResolvedValue({ role: "editor" });
    mocks.query.mockResolvedValueOnce({ rows: [{ mode: "custom", allow_editors: true,key_present:true,base_url:"https://custom.example/private-path/v1",selected_model_id:"fixture",api_key:"must-never-leak" }] }).mockResolvedValueOnce({rowCount:1});
    const response = await GET(new NextRequest("https://app.example/api/v1/spaces/space/ai/status"), { params: Promise.resolve({spaceId:"space"}) });
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(text).not.toContain("https://custom.example");
    expect(text).toContain("consent_tokens");
    expect(text).not.toContain("private-path");
    expect(text).not.toContain("must-never-leak");
    expect(text).not.toContain("api_key");
  });
});

describe('Explicit consent for independent safety processing',()=>{
 it('requires consent for both the custom origin and operator safety origin',async()=>{
  mocks.space.mockResolvedValue({role:'owner'});
  for(const count of [1,2]){
   mocks.query.mockResolvedValueOnce({rows:[{mode:'custom',key_present:true,base_url:'https://custom.example/v1',selected_model_id:'fixture'}]}).mockResolvedValueOnce({rowCount:count});
   const result=await resolveSpaceAiStatus(actor);expect(result.requiredConsentOrigins).toEqual(['https://custom.example','https://default.example']);expect(result.userHasConsent).toBe(count===2);
  }
 });
});

describe('Owner endpoint read-back prevention',()=>{
 it('removes endpoint fields from owner settings, saved profiles and legacy auto-hostname labels',async()=>{
  mocks.space.mockResolvedValue({role:'owner'});
  mocks.query.mockResolvedValueOnce({rows:[{mode:'custom',base_url:'https://hidden.example/private/v1',selected_model_id:'model',key_present:true}]}).mockResolvedValueOnce({rows:[{id:'profile',label:'hidden.example · model',base_url:'https://hidden.example/private/v1',model_id:'model'}]});
  const wire=JSON.stringify(await getOwnerSpaceAiSettings(actor));expect(wire).not.toMatch(/hidden\.example|private\/v1|base_url/);
 });
});
