import { describe, expect, it } from "vitest";
import { isSuccessfulToolProbe, readProbeJson } from "@/server/ai/provider-probe";
describe("AI tool capability probe", () => {
  it("requires the forced tool and valid empty arguments, not just a successful HTTP response", () => {
    expect(isSuccessfulToolProbe({choices:[{message:{content:"I support tools"}}]})).toBe(false);
    const completion=(name:string,args:string)=>({choices:[{message:{tool_calls:[{type:"function",function:{name,arguments:args}}]}}]});
    expect(isSuccessfulToolProbe(completion("get_space_context","{}"))).toBe(true);
    expect(isSuccessfulToolProbe(completion("delete_expense","{}"))).toBe(false);
    expect(isSuccessfulToolProbe(completion("get_space_context","{\"ignore\":true}"))).toBe(false);
    expect(isSuccessfulToolProbe(completion("get_space_context","not-json"))).toBe(false);
  });
  it("bounds streamed probe responses", async()=>{
    await expect(readProbeJson(new Response("x".repeat(128*1024+1)))).rejects.toThrow("PROBE_RESPONSE_TOO_LARGE");
  });
});
