import {readFile} from "node:fs/promises";
import {afterEach,it,expect,vi} from "vitest";
import {fetchAiProvider} from "@/server/ai/provider-fetch";
afterEach(()=>vi.unstubAllEnvs());
it.skipIf(!process.env.AI_LOCAL_SMOKE_CREDENTIAL_FILE)("connects to explicitly configured local provider without exposing its key",async()=>{
 const config=JSON.parse(await readFile(process.env.AI_LOCAL_SMOKE_CREDENTIAL_FILE!,"utf8")) as {base_url:string;api_key:string};
 vi.stubEnv("NODE_ENV","development");vi.stubEnv("APP_ENV","development");vi.stubEnv("AI_DEV_PROVIDER_BASE_URL",config.base_url);
 const response=await fetchAiProvider(`${config.base_url}/models`,{headers:{Authorization:`Bearer ${config.api_key}`},signal:AbortSignal.timeout(10000)});
 expect(response.ok).toBe(true);const models=await response.json() as {data:Array<{id:string}>};expect(models.data.some(m=>m.id==="wkm-ai/gpt-6-luna")).toBe(true);
});
