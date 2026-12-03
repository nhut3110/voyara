import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { applyMigrations } from "../../scripts/run-migrations.mjs";
import { assertLocalTestDatabase } from "../../scripts/postgres-config.mjs";
const dbUrl =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres:voyara_local_test@127.0.0.1:55439/voyara_test";
let pool: pg.Pool;
vi.mock("@/server/db/private-pg", () => ({
  getPrivatePgPool: () => pool,
  withPrivateTransaction: async (
    fn: (c: pg.PoolClient) => Promise<unknown>,
  ) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const v = await fn(c);
      await c.query("COMMIT");
      return v;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  },
}));
vi.mock("@/server/spaces/service", () => ({
  getAuthorizedSpaceDetail: async () => ({ role: "owner", status: "active" }),
}));
vi.mock("@/server/env", () => ({
  getServerEnv: () => ({ aiDefault: { enabled: false, baseUrl: "" } }),
}));
import { manageOwnerAiProfile } from "@/server/ai/settings";
const owner = randomUUID(),
  outsider = randomUUID(),
  spaceId = randomUUID();
const call = (profileId: string, version: number, userId = owner) =>
  manageOwnerAiProfile({
    userId,
    accessToken: "fixture",
    spaceId,
    profileId,
    expectedVersion: version,
    action: "delete",
    allowEditors: true,
  });
const createdSecrets: string[] = [];
async function secret() {
  const id = (
    await pool.query(
      "INSERT INTO private.fallback_vault_secrets(name,secret) VALUES('fixture','encrypted-fixture-envelope') RETURNING id",
    )
  ).rows[0].id as string;
  createdSecrets.push(id);
  return id;
}
async function profile(url: string) {
  const vault = await secret(),
    id = randomUUID();
  await pool.query(
    "INSERT INTO private.ai_provider_profiles(id,space_id,owner_id,label,base_url,model_id,vault_secret_id) VALUES($1::uuid,$2,$3,$1::text,$4,'fixture',$5)",
    [id, spaceId, owner, url, vault],
  );
  return { id, vault };
}
beforeAll(async () => {
  assertLocalTestDatabase(dbUrl);
  await applyMigrations(dbUrl, { bootstrapSupabaseCompat: true });
  pool = new pg.Pool({ connectionString: dbUrl, max: 4 });
  for (const id of [owner, outsider])
    await pool.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
      id,
      `${id}@example.test`,
    ]);
  await pool.query(
    "INSERT INTO public.spaces(id,owner_id,name,start_date,end_date,timezone,home_currency_code,home_currency_scale,default_currency_code) VALUES($1,$2,'delete fixture','2026-12-01','2026-12-10','Asia/Shanghai','VND',0,'VND')",
    [spaceId, owner],
  );
  await pool.query(
    "INSERT INTO public.space_ai_settings(space_id) VALUES($1)",
    [spaceId],
  );
});
afterAll(async () => {
  if (pool) {
    await pool.query("DELETE FROM public.spaces WHERE id=$1", [spaceId]);
    await pool.query("DELETE FROM auth.users WHERE id=ANY($1::uuid[])", [
      [owner, outsider],
    ]);
    for (const id of createdSecrets)
      await pool.query("SELECT private.vault_delete_secret($1)", [id]);
    await pool.end();
  }
});
describe("Provider removal in live database transaction (local fixture)", () => {
  it("removes both Vault copies, endpoint, proof, unused consent and pending delegated payload", async () => {
    const p = await profile("https://deleted.example/v1"),
      active = await secret(),
      conv = randomUUID(),
      job = randomUUID();
    const setting = await pool.query(
      "UPDATE public.space_ai_settings SET mode='custom',base_url=$2,selected_model_id='fixture',active_profile_id=$3,key_present=true,credential_version=1,version=version+1 WHERE space_id=$1 RETURNING version",
      [spaceId, "https://deleted.example/v1", p.id],
    );
    await pool.query(
      "INSERT INTO private.ai_credentials(space_id,vault_secret_id,credential_version,created_by) VALUES($1,$2,1,$3)",
      [spaceId, active, owner],
    );
    await pool.query(
      "INSERT INTO private.ai_connection_proofs(space_id,actor_user_id,provider_registry_id,canonical_base_url,model_id,key_fingerprint,expires_at) VALUES($1,$2,'custom','https://deleted.example/v1','fixture','fingerprint',now()+interval '10 minutes')",
      [spaceId, owner],
    );
    await pool.query(
      "INSERT INTO private.ai_provider_consents(user_id,space_id,provider_origin,consent_version) VALUES($1,$2,'https://deleted.example','v1')",
      [owner, spaceId],
    );
    await pool.query(
      "INSERT INTO public.ai_conversations(id,space_id,user_id,title) VALUES($1,$2,$3,'fixture')",
      [conv, spaceId, owner],
    );
    await pool.query(
      "INSERT INTO private.ai_jobs(id,space_id,user_id,conversation_id,idempotency_key,payload_hash,sealed_payload,key_version) VALUES($1::uuid,$2,$3,$4,$1::text,'fixture','encrypted-delegation','fixture')",
      [job, spaceId, owner, conv],
    );
    await pool.query("UPDATE private.ai_jobs SET status='running',next_sequence=1,lease_owner='fixture-worker',lease_expires_at=now()+interval '5 minutes',quota_reserved=true,pending_tokens=123 WHERE id=$1", [job]);
    await pool.query("INSERT INTO private.ai_job_events(job_id,sequence,event) VALUES($1,1,$2::jsonb)", [job, JSON.stringify({type:'done',result:{model_id:'fixture',legacy_endpoint:'https://deleted.example/v1'}})]);
    await pool.query("INSERT INTO private.idempotency_keys(actor_user_id,action,idempotency_key,space_id,payload_hash,status,response_json,http_status) VALUES($1,'ai_turn',$2,$3,'fixture','completed',$4::jsonb,200)", [owner,job,spaceId,JSON.stringify({legacy_endpoint:'https://deleted.example/v1'})]);
    await expect(call(p.id, setting.rows[0].version)).resolves.toEqual({
      deleted: true,
    });
    expect((await pool.query("SELECT event FROM private.ai_job_events WHERE job_id=$1", [job])).rows[0].event).toEqual({type:'error',code:'AI_REPLAY_CLEARED',message:'Cấu hình AI đã thay đổi. Kiểm tra lịch sử và khoản chi đã lưu trước khi gửi lại.'});
    expect((await pool.query("SELECT response_json,payload_hash,status FROM private.idempotency_keys WHERE space_id=$1 AND idempotency_key=$2", [spaceId,job])).rows[0]).toEqual({response_json:null,payload_hash:'fixture',status:'completed'});
    expect((await pool.query("SELECT quota_reserved,pending_tokens FROM private.ai_jobs WHERE id=$1", [job])).rows[0]).toEqual({quota_reserved:true,pending_tokens:123});
    const stored = await pool.query(
      "SELECT private.vault_read_secret($1) profile,private.vault_read_secret($2) active",
      [p.vault, active],
    );
    expect(stored.rows[0]).toEqual({ profile: null, active: null });
    for (const table of [
      "ai_provider_profiles",
      "ai_credentials",
      "ai_connection_proofs",
      "ai_provider_consents",
    ])
      expect(
        (
          await pool.query(
            `SELECT count(*)::int n FROM private.${table} WHERE space_id=$1`,
            [spaceId],
          )
        ).rows[0].n,
      ).toBe(0);
    expect(
      (
        await pool.query(
          "SELECT mode,base_url,active_profile_id,key_present FROM public.space_ai_settings WHERE space_id=$1",
          [spaceId],
        )
      ).rows[0],
    ).toEqual({
      mode: "inherit",
      base_url: null,
      active_profile_id: null,
      key_present: false,
    });
    expect(
      (
        await pool.query(
          "SELECT status,sealed_payload,key_version FROM private.ai_jobs WHERE id=$1",
          [job],
        )
      ).rows[0],
    ).toEqual({
      status: "interrupted",
      sealed_payload: null,
      key_version: null,
    });
  });
  it("preserves other saved connections using the same origin, but removes the deleted secret", async () => {
    const a = await profile("https://shared.example/a/v1"),
      b = await profile("https://shared.example/b/v1");
    await pool.query(
      "INSERT INTO private.ai_provider_consents(user_id,space_id,provider_origin,consent_version) VALUES($1,$2,'https://shared.example','v1')",
      [owner, spaceId],
    );
    const { rows } = await pool.query(
      "SELECT version FROM public.space_ai_settings WHERE space_id=$1",
      [spaceId],
    );
    await call(a.id, rows[0].version);
    expect(
      (
        await pool.query("SELECT private.vault_read_secret($1) secret", [
          a.vault,
        ])
      ).rows[0].secret,
    ).toBeNull();
    expect(
      (
        await pool.query("SELECT private.vault_read_secret($1) secret", [
          b.vault,
        ])
      ).rows[0].secret,
    ).not.toBeNull();
    expect(
      (
        await pool.query(
          "SELECT count(*)::int n FROM private.ai_provider_consents WHERE space_id=$1",
          [spaceId],
        )
      ).rows[0].n,
    ).toBe(1);
  });
  it("does not delete anything for another owner, wrong version or missing profile", async () => {
    const p = await profile("https://keep.example/v1"),
      { rows } = await pool.query(
        "SELECT version FROM public.space_ai_settings WHERE space_id=$1",
        [spaceId],
      );
    await expect(call(p.id, rows[0].version, outsider)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(call(p.id, rows[0].version - 1)).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });
    await expect(call(randomUUID(), rows[0].version)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(
      (
        await pool.query("SELECT private.vault_read_secret($1) secret", [
          p.vault,
        ])
      ).rows[0].secret,
    ).not.toBeNull();
  });
});
