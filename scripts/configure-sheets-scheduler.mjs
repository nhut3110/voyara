import pg from 'pg';
import { postgresConfig } from './postgres-config.mjs';
process.loadEnvFile('.env.local');
const origin=process.env.SHEETS_SCHEDULER_ORIGIN;
if(origin!=='https://voyara-nhut3110.vercel.app')throw new Error('Set exact production SHEETS_SCHEDULER_ORIGIN after deploying worker env');
if(!process.env.SHEETS_SYNC_WORKER_SECRET)throw new Error('Worker secret missing');
const db=new pg.Client(postgresConfig(process.env.DATABASE_URL));
try {
 await db.connect();
 await db.query('BEGIN');
 await db.query('CREATE EXTENSION IF NOT EXISTS pg_cron');
 await db.query('CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions');
 const secret=await db.query("SELECT id FROM vault.secrets WHERE name='voyara_sheets_worker' LIMIT 1");
 if(secret.rowCount)await db.query('SELECT vault.update_secret($1,$2)',[secret.rows[0].id,process.env.SHEETS_SYNC_WORKER_SECRET]);
 else await db.query("SELECT vault.create_secret($1,'voyara_sheets_worker','Voyara worker bearer, server only')",[process.env.SHEETS_SYNC_WORKER_SECRET]);
 // The cron text contains only a Vault reference, never the bearer itself.
 const retryJob = await db.query(`SELECT cron.schedule('voyara-sheets-retry','* * * * *',$1) AS id`,[
  `SELECT net.http_post(url:='${origin}/api/internal/sheets-sync', headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='voyara_sheets_worker' LIMIT 1)),body:='{}'::jsonb,timeout_milliseconds:=55000);`
 ]);
 // Leave the retry job paused until the matching application and worker env are deployed.
 await db.query('SELECT cron.alter_job($1, active := false)', [retryJob.rows[0].id]);
 // Presence is ephemeral and should not grow without bound after crashes or revoked sessions.
 await db.query("SELECT cron.schedule('voyara-presence-cleanup','*/15 * * * *',$1)", ["DELETE FROM private.space_presence WHERE last_seen_at < now() - interval '1 day'"]);
 await db.query('COMMIT');
 console.log('Configured paused Sheets retry and active presence cleanup schedulers using Vault. No credentials printed.');
}catch(error){await db.query('ROLLBACK').catch(()=>{});console.error('Scheduler setup failed:',error.code || 'configuration error');process.exitCode=1;}finally{await db.end();}
