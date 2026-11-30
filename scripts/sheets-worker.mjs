import { existsSync } from 'node:fs';
if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const origin=process.env.VOYARA_WORKER_ORIGIN || 'http://localhost:3100';
if (!/^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) throw new Error('Local worker requires an explicit loopback origin');
if (!process.env.SHEETS_SYNC_WORKER_SECRET) throw new Error('SHEETS_SYNC_WORKER_SECRET is missing');
let stopped=false;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopped=true;});
console.log('Voyara local Sheets retry worker started. No credentials will be printed.');
while(!stopped){
 try{
  const response=await fetch(`${origin}/api/internal/sheets-sync`,{method:'POST',headers:{Authorization:`Bearer ${process.env.SHEETS_SYNC_WORKER_SECRET}`},signal:AbortSignal.timeout(55000)});
  const payload=await response.json();
  if(response.ok && payload.data?.claimed_connections)console.log(JSON.stringify(payload.data));
  else if(!response.ok)console.log(`Worker HTTP ${response.status}`);
 }catch{console.log('Worker connection failed; will retry.');}
 if(!stopped)await new Promise(resolve=>setTimeout(resolve,5000));
}
