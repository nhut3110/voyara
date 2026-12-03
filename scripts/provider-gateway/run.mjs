import {spawn,execFileSync} from 'node:child_process';
import {openSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
const root=process.cwd(),dir=resolve('.provider-gateway'),state=join(dir,'processes.json');
const action=process.argv[2]||'start';
const alive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
if(action==='stop'){
 if(existsSync(state)){const p=JSON.parse(readFileSync(state,'utf8'));for(const key of ['tunnel','gateway','awake'])if(p[key]&&alive(p[key])){const cmd=execFileSync('ps',['-p',String(p[key]),'-o','command='],{encoding:'utf8'});if(cmd.includes('provider-gateway/server.mjs')||cmd.includes('cloudflared tunnel --url http://127.0.0.1:20129')||cmd.includes('caffeinate -i -w '+p.gateway))process.kill(p[key],'SIGTERM');}writeFileSync(state,'{}',{mode:0o600});}console.log('Stopped the local gateway and its tunnel.');
}else if(action==='restart'){
 const p=JSON.parse(readFileSync(state,'utf8'));
 if(!p.gateway||!alive(p.gateway))throw new Error('Gateway not running; use start');
 const cmd=execFileSync('ps',['-p',String(p.gateway),'-o','command='],{encoding:'utf8'});if(!cmd.includes('provider-gateway/server.mjs'))throw new Error('PID no longer belongs to this gateway');
 process.kill(p.gateway,'SIGTERM');await new Promise(r=>setTimeout(r,700));
 const launch=(bin,args,file)=>{const fd=openSync(join(dir,file),'a',0o600);const child=spawn(bin,args,{cwd:root,detached:true,stdio:['ignore',fd,fd]});child.unref();return child.pid;};
 p.gateway=launch(process.execPath,[resolve('scripts/provider-gateway/server.mjs')],'gateway.log');p.awake=launch('/usr/bin/caffeinate',['-i','-w',String(p.gateway)],'awake.log');writeFileSync(state,JSON.stringify(p),{mode:0o600});console.log('Restarted gateway; existing tunnel URL preserved.');
}else if(action==='start'){
 if(!existsSync(join(dir,'credentials.json')))throw new Error('Run gateway init first');
 if(existsSync(state)){const p=JSON.parse(readFileSync(state,'utf8'));if(p.gateway&&alive(p.gateway))throw new Error('Gateway is already running');}
 const launch=(bin,args,file)=>{const fd=openSync(join(dir,file),'a',0o600);const p=spawn(bin,args,{cwd:root,detached:true,stdio:['ignore',fd,fd]});p.unref();return p.pid;};
 const gateway=launch(process.execPath,[resolve('scripts/provider-gateway/server.mjs')],'gateway.log');
 writeFileSync(join(dir,'tunnel.log'),'',{mode:0o600});
 const tunnel=launch('/opt/homebrew/bin/cloudflared',['tunnel','--url','http://127.0.0.1:20129','--no-autoupdate'],'tunnel.log');
 const awake=launch('/usr/bin/caffeinate',['-i','-w',String(gateway)],'awake.log');
 writeFileSync(state,JSON.stringify({gateway,tunnel,awake},null,2),{mode:0o600});
 console.log('Started gateway/tunnel and idle-sleep prevention. Local monitor: http://127.0.0.1:20130');
}else throw new Error('Usage: run.mjs start | stop | restart');
