import { describe, expect, it } from "vitest";
import { providerTokenReservation } from "@/server/ai/usage-budget";
import { aiQuotaSchema } from "@/server/ai/quota-settings";
import { sanitizeProviderTextOutput } from "@/server/ai/proposal-normalizer";
import { assertSafeProviderToolCalls } from "@/server/ai/provider-response-safety";
import { sensitiveVariants } from "@/server/ai/sensitive-values";
describe("AI budget policy and untrusted provider echoes", () => {
  it("allows unlimited, turns-only and tokens-only budgets and rejects enabled with no cap", () => {
    const base = { expected_version:1,daily_turn_limit:null,daily_tokens:null };
    expect(aiQuotaSchema.safeParse({...base,enabled:false}).success).toBe(true);
    expect(aiQuotaSchema.safeParse({...base,enabled:true}).success).toBe(false);
    expect(aiQuotaSchema.safeParse({...base,enabled:true,daily_turn_limit:150}).success).toBe(true);
    expect(aiQuotaSchema.safeParse({...base,enabled:true,daily_tokens:50000}).success).toBe(true);
    expect(aiQuotaSchema.safeParse({...base,enabled:true,daily_tokens:-1}).success).toBe(false);
  });
  it("reserves input and output and clips completion to the remaining shared budget", () => {
    const input={messages:[{role:"user",content:"Xin chào"}]};
    const cost=Buffer.byteLength(JSON.stringify(input));
    expect(providerTokenReservation(input,2000,cost+37)).toEqual({maxOutput:37,reserved:cost+37});
    expect(()=>providerTokenReservation(input,2000,cost)).toThrow(expect.objectContaining({code:"AI_TOKEN_QUOTA_EXCEEDED"}));
    expect(providerTokenReservation(input,2000,null).maxOutput).toBe(2000);
  });
  it("redacts common encoded keys and private endpoints and blocks them in tools", () => {
    const key="fixture-secret+/123456789",url="https://provider.example/private/v1";
    for(const variant of sensitiveVariants([key,url])) {
      expect(sanitizeProviderTextOutput(`Value: ${variant}`, [key,url])).not.toContain(variant);
      expect(()=>assertSafeProviderToolCalls([{id:"call",type:"function",function:{name:"get_space_context",arguments:JSON.stringify({value:variant})}}],key,[url])).toThrow("AI_CREDENTIAL_ECHO_BLOCKED");
    }
  });
});
