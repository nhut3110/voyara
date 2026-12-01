import fs from 'node:fs';
import crypto from 'node:crypto';
const file='.env.local';
let text=fs.readFileSync(file,'utf8');
const vars={AI_JOB_ACTIVE_KEY_VERSION:'v1',AI_JOB_KEYS_JSON:JSON.stringify({v1:crypto.randomBytes(32).toString('base64')}),AI_WORKER_DISPATCH_SECRET:crypto.randomBytes(48).toString('base64url'),AI_CREDENTIAL_ACTIVE_KEY_VERSION:'v1',AI_CREDENTIAL_KEYS_JSON:JSON.stringify({v1:crypto.randomBytes(32).toString('base64')})};
for(const [key,value] of Object.entries(vars)){if(!new RegExp(`^${key}=`, 'm').test(text))text+=`\n${key}='${value}'\n`;}
fs.writeFileSync(file,text,{mode:0o600});
fs.chmodSync(file,0o600);
console.log('AI credential keyring prepared locally; existing values retained. No secrets printed.');
