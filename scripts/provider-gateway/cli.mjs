import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,chmodSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {parseEnv} from 'node:util';
const dir=resolve('.provider-gateway'),file=join(dir,'credentials.json');
mkdirSync(dir,{recursive:true,mode:0o700});chmodSync(dir,0o700);
const save=c=>{const tmp=file+'.tmp';writeFileSync(tmp,JSON.stringify(c,null,2),{mode:0o600});chmodSync(tmp,0o600);renameSync(tmp,file);};
const action=process.argv[2];
if(action==='init'){
 if(existsSync(file))throw new Error('Already initialized; use rotate to revoke gateway key');
 const env=parseEnv(readFileSync('.env.local','utf8'));
 if(env.AI_DEFAULT_BASE_URL!=='http://localhost:20128/v1'&&env.AI_DEV_PROVIDER_BASE_URL!=='http://localhost:20128/v1')throw new Error('Expected explicit local provider config');
 if(!env.AI_DEFAULT_API_KEY)throw new Error('Missing local upstream key');
 save({upstreamKey:env.AI_DEFAULT_API_KEY,gatewayKey:'vg_'+randomBytes(32).toString('base64url'),sourceSalt:randomBytes(32).toString('base64url'),paused:false});
 console.log('Initialized local credentials (0600); no credentials printed.');
}else{
 const c=JSON.parse(readFileSync(file,'utf8'));
 if(action==='rotate'){c.gatewayKey='vg_'+randomBytes(32).toString('base64url');save(c);if(c.publicUrl)writeFileSync(join(dir,'connection.private.json'),JSON.stringify({base_url:c.publicUrl+'/v1',api_key:c.gatewayKey,model:'wkm-ai/gpt-6-luna'},null,2),{mode:0o600});console.log('Old gateway key revoked; active requests abort within 0.5s. Update the provider in Voyara.');}
 else if(action==='pause'||action==='resume'){c.paused=action==='pause';save(c);console.log(c.paused?'Gateway paused; active requests abort within 0.5s.':'Gateway resumed.');}
 else if(action==='set-url'){
  const u=new URL(process.argv[3]);if(u.protocol!=='https:'||!u.hostname.endsWith('.trycloudflare.com')||u.pathname!=='/'||u.search||u.hash||u.username||u.password)throw new Error('Expected Quick Tunnel HTTPS origin');
  c.publicUrl=u.origin;save(c);writeFileSync(join(dir,'connection.private.json'),JSON.stringify({base_url:u.origin+'/v1',api_key:c.gatewayKey,model:'wkm-ai/gpt-6-luna'},null,2),{mode:0o600});console.log('Saved private connection file; values not printed.');
 }else if(action==='status'){
  const r=await fetch('http://127.0.0.1:20130/api/status');const {totals,active,paused,model}=await r.json();console.log(JSON.stringify({model,paused,active,last24h:totals},null,2));
 }else throw new Error('Usage: init | rotate | pause | resume | set-url HTTPS_ORIGIN | status');
}
