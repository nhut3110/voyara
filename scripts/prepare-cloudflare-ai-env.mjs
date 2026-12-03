import fs from 'node:fs';
import {parseEnv} from 'node:util';
const input=parseEnv(fs.readFileSync('.env.local','utf8'));
const required=['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','CURSOR_SIGNING_KEY_BASE64','AI_CREDENTIAL_ACTIVE_KEY_VERSION','AI_CREDENTIAL_KEYS_JSON','AI_JOB_ACTIVE_KEY_VERSION','AI_JOB_KEYS_JSON','AI_WORKER_DISPATCH_SECRET'];
for(const key of required) if(!input[key]?.trim()) throw new Error(`Missing ${key}; run prepare-ai-key-env.mjs and configure local server environment.`);
if(input.AI_DEFAULT_ENABLED==='true'){
 const endpoint=new URL(input.AI_DEFAULT_BASE_URL||'');
 if(endpoint.protocol!=='https:'||['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname)||!input.AI_DEFAULT_ALLOWED_ENVIRONMENTS?.split(',').map(x=>x.trim()).includes('production'))throw new Error('Refusing to export a development-only AI provider into Cloudflare production secrets. Use the approved production secret source.');
}
const safeAiKeys=['AI_DEFAULT_ENABLED','AI_DEFAULT_PROVIDER_ID','AI_DEFAULT_BASE_URL','AI_DEFAULT_API_KEY','AI_DEFAULT_MODEL','AI_DEFAULT_CONFIG_VERSION','AI_DEFAULT_DATA_POLICY','AI_DEFAULT_MAX_REQUESTS_PER_MINUTE','AI_PROVIDER_REGISTRY_JSON','AI_FREE_MIN_INTERVAL_MS','AI_FREE_DAILY_TURN_LIMIT_PER_USER','AI_DEFAULT_DAILY_TOKEN_LIMIT','AI_DEFAULT_MAX_CONCURRENT_REQUESTS','AI_DAILY_TURN_LIMIT_PER_USER_SPACE','AI_DAILY_TURN_LIMIT_PER_SPACE','AI_DAILY_TOKEN_LIMIT_PER_SPACE','AI_MAX_CONCURRENT_TURNS_PER_USER','AI_MAX_CONCURRENT_TURNS_PER_SPACE','AI_MAX_MODEL_CALLS_PER_TURN','AI_MAX_TOOL_CALLS_PER_TURN','AI_MAX_OUTPUT_TOKENS'];
const output=Object.fromEntries([...required,...safeAiKeys].filter(k=>input[k]?.trim()).map(k=>[k,input[k]]));
output.APP_ORIGIN='https://voyara-nhut3110.vercel.app';
output.AI_DEFAULT_ALLOWED_ENVIRONMENTS='production';
const target='/tmp/voyara-cloudflare-secrets.json';
fs.writeFileSync(target,JSON.stringify(output),{mode:0o600});fs.chmodSync(target,0o600);
console.log('Prepared owner-only Worker env file at '+target+'; no secrets printed or uploaded.');
console.log('Excludes login/invite/MFA keys, Supabase elevated keys, Google OAuth secrets and provisioning credentials. Database credentials belong only in the encrypted Hyperdrive origin configuration.');
