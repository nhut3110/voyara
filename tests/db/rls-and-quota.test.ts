import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import crypto from "node:crypto";
import { applyMigrations } from "../../scripts/run-migrations.mjs";

const { Pool } = pg;

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres:voyara_local_test@127.0.0.1:55439/voyara_test";

const ALICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; // Owner Space A
const BOB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // Editor Space A
const CAROL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Viewer Space A
const DANA = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"; // Non-member A / Owner B

const SESSION_ALICE = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_BOB = "11111111-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_CAROL = "11111111-cccc-4ccc-8ccc-cccccccccccc";
const SESSION_DANA = "11111111-dddd-4ddd-8ddd-dddddddddddd";

let pool: pg.Pool;

async function asUser<T>(
  userId: string,
  sessionId: string,
  fn: (client: pg.PoolClient) => Promise<T>,
  aal: "aal1" | "aal2" = "aal1",
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const claims = JSON.stringify({
      sub: userId,
      role: "authenticated",
      session_id: sessionId,
      aal,
      iat: Math.floor(Date.now() / 1000),
    });
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      claims,
    ]);
    await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [
      userId,
    ]);
    await client.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', true)`,
    );
    await client.query(`SET LOCAL ROLE authenticated`);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

describe("Database RLS, Grants, Direct-JWT Assurance, Quota Concurrency & Collaboration (AUTHZ-01..06, QUOTA-01..02, INVITE-01..04, PREP-01..05)", () => {
  let spaceAId = "";
  let _spaceBId = "";
  let aliceExpenseId = "";
  let bobExpenseId = "";

  beforeAll(async () => {
    await applyMigrations(TEST_DB_URL, { bootstrapSupabaseCompat: true });
    pool = new Pool({ connectionString: TEST_DB_URL, max: 25 });

    // Clean any prior test rows and seed Auth users + live sessions
    await pool.query(`
      TRUNCATE public.spaces, public.profiles, private.revoked_auth_sessions,
               private.account_security, private.user_space_quotas,
               private.idempotency_keys, private.ai_free_cooldowns CASCADE
    `);
    await pool.query(`DELETE FROM auth.users WHERE id IN ($1, $2, $3, $4)`, [
      ALICE,
      BOB,
      CAROL,
      DANA,
    ]);
    await pool.query(
      `INSERT INTO auth.users (id, email) VALUES
        ($1, 'alice@example.test'),
        ($2, 'bob@example.test'),
        ($3, 'carol@example.test'),
        ($4, 'dana@example.test')`,
      [ALICE, BOB, CAROL, DANA],
    );
    await pool.query(
      `INSERT INTO auth.sessions (id, user_id, aal, not_after) VALUES
        ($5, $1, 'aal1', now() + interval '7 days'),
        ($6, $2, 'aal1', now() + interval '7 days'),
        ($7, $3, 'aal1', now() + interval '7 days'),
        ($8, $4, 'aal1', now() + interval '7 days')`,
      [
        ALICE,
        BOB,
        CAROL,
        DANA,
        SESSION_ALICE,
        SESSION_BOB,
        SESSION_CAROL,
        SESSION_DANA,
      ],
    );

    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_bootstrap_profile('Alice Nguyễn', 'vi-VN')`),
    );
    await asUser(BOB, SESSION_BOB, (c) =>
      c.query(`SELECT public.rpc_bootstrap_profile('Bob Trần', 'vi-VN')`),
    );
    await asUser(CAROL, SESSION_CAROL, (c) =>
      c.query(`SELECT public.rpc_bootstrap_profile('Carol Lê', 'vi-VN')`),
    );
    await asUser(DANA, SESSION_DANA, (c) =>
      c.query(`SELECT public.rpc_bootstrap_profile('Dana Phạm', 'vi-VN')`),
    );
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("QUOTA-01: enforces 10-owned-space limit across 20 concurrent create requests and idempotency retries", async () => {
    // First space for Alice
    const first = await asUser(ALICE, SESSION_ALICE, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_create_space($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) AS data`,
        [
          "idem-space-a1",
          "hash-a1",
          "Chengdu · Winter 2026",
          "Chuyến đi Tứ Xuyên",
          "2026-11-25",
          "2026-12-05",
          "Asia/Shanghai",
          "VND",
          ["CNY"],
          "CNY",
          30000000,
          JSON.stringify([{ country_code: "CN", city_label: "Thành Đô" }]),
        ],
      );
      return r.rows[0].data as { id: string };
    });
    spaceAId = first.id;
    expect(spaceAId).toBeTruthy();

    // Idempotent retry with same key + same hash returns exact same space without consuming 2nd slot
    const retrySame = await asUser(ALICE, SESSION_ALICE, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_create_space($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) AS data`,
        [
          "idem-space-a1",
          "hash-a1",
          "Chengdu · Winter 2026",
          "Chuyến đi Tứ Xuyên",
          "2026-11-25",
          "2026-12-05",
          "Asia/Shanghai",
          "VND",
          ["CNY"],
          "CNY",
          30000000,
          JSON.stringify([{ country_code: "CN", city_label: "Thành Đô" }]),
        ],
      );
      return r.rows[0].data as { id: string };
    });
    expect(retrySame.id).toBe(spaceAId);

    // Fire 20 concurrent distinct create requests when Alice already owns 1 space -> at most 1 commits!
    const concurrentOutcomes = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        asUser(ALICE, SESSION_ALICE, (c) =>
          c.query(
            `SELECT public.rpc_create_space($1, $2, $3, NULL, '2026-12-10', '2026-12-15', 'Asia/Tokyo', 'VND', ARRAY['JPY'], 'JPY', NULL, '[]'::jsonb) AS data`,
            [
              `idem-race-${i}-${crypto.randomUUID()}`,
              `hash-race-${i}`,
              `Tokyo Race ${i}`,
            ],
          ),
        ),
      ),
    );

    const succeeded = concurrentOutcomes.filter(
      (o) => o.status === "fulfilled",
    );
    const quotaRejected = concurrentOutcomes.filter(
      (o) =>
        o.status === "rejected" &&
        String(o.reason?.message || "").includes("SPACE_QUOTA_EXCEEDED"),
    );
    expect(succeeded).toHaveLength(9);
    expect(quotaRejected).toHaveLength(11);

    const countRes = await pool.query(
      `SELECT count(*)::int AS cnt FROM public.spaces WHERE owner_id = $1 AND deleted_at IS NULL`,
      [ALICE],
    );
    expect(countRes.rows[0].cnt).toBe(10);

    // QUOTA-02: Archiving the 2nd space STILL counts toward quota; soft-deleting frees slot; restoring rechecks!
    const secondSpaceId = (
      (succeeded[0] as PromiseFulfilledResult<pg.QueryResult>).value.rows[0]
        .data as { id: string }
    ).id;

    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_set_space_archive($1, true, 1)`, [
        secondSpaceId,
      ]),
    );

    await expect(
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(
          `SELECT public.rpc_create_space('idem-over-archive', 'h-over', 'Extra', NULL, '2026-12-01', '2026-12-03', 'Asia/Bangkok', 'VND', ARRAY['THB'], 'THB', NULL, '[]'::jsonb)`,
        ),
      ),
    ).rejects.toThrowError(/SPACE_QUOTA_EXCEEDED/);

    // A live session is still required for realtime authorization; no reauth proof.
    await pool.query(
      `INSERT INTO private.web_sessions
      (session_hash,user_id,auth_session_id,ciphertext_tokens,encryption_key_version,csrf_hash,
       idle_expires_at,absolute_expires_at)
      VALUES ('fixture-reauth-alice',$1,$2,'fixture','v1','fixture',now()+interval '1 hour',now()+interval '1 day')
      ON CONFLICT (session_hash) DO UPDATE SET revoked_at=NULL, reauth_verified_at=NULL`,
      [ALICE, SESSION_ALICE],
    );
    // A different user cannot delete the owner's space even without reauth.
    await expect(
      asUser(BOB, SESSION_BOB, (c) =>
        c.query(`SELECT public.rpc_soft_delete_space($1, 2)`, [secondSpaceId]),
      ),
    ).rejects.toThrow(/FORBIDDEN|NOT_FOUND/);

    // Soft-delete 2nd space (now version 2) -> frees slot
    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_soft_delete_space($1, 2)`, [secondSpaceId]),
    );

    const thirdSpace = await asUser(ALICE, SESSION_ALICE, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_create_space('idem-replacement', 'h-rep', 'Seoul Trip', NULL, '2026-12-01', '2026-12-04', 'Asia/Seoul', 'VND', ARRAY['KRW'], 'KRW', NULL, '[]'::jsonb) AS data`,
      );
      return r.rows[0].data as { id: string };
    });
    expect(thirdSpace.id).toBeTruthy();

    // Restoring deleted 2nd space while owning 2 active spaces MUST fail with SPACE_QUOTA_EXCEEDED
    await expect(
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(`SELECT public.rpc_restore_space($1)`, [secondSpaceId]),
      ),
    ).rejects.toThrowError(/SPACE_QUOTA_EXCEEDED/);

    // Clean up Alice's 2nd active space so Alice has 1 slot free if needed
    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_soft_delete_space($1, 1)`, [thirdSpace.id]),
    );
  });

  it("INVITE-01..04 & AUTHZ-01..03: enforces bearer invite single-use race, denies direct DML, and isolates Space A vs Space B", async () => {
    // Dana creates her own Space B
    const resB = await asUser(DANA, SESSION_DANA, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_create_space('idem-dana-b', 'h-dana', 'Dana Private Trip', NULL, '2026-11-20', '2026-11-30', 'Asia/Bangkok', 'VND', ARRAY['THB'], 'THB', NULL, '[]'::jsonb) AS data`,
      );
      return r.rows[0].data as { id: string };
    });
    _spaceBId = resB.id;
    expect(_spaceBId).toBeTruthy();

    // Direct INSERT into public.spaces or public.space_members by authenticated user MUST fail (permission denied!)
    await expect(
      asUser(DANA, SESSION_DANA, (c) =>
        c.query(
          `INSERT INTO public.space_members (space_id, user_id, role) VALUES ($1, $2, 'editor')`,
          [spaceAId, DANA],
        ),
      ),
    ).rejects.toThrow();

    // Alice creates an editor invite (for Bob) and a viewer invite (raced by Carol and Dana -> Carol wins)
    const bobTokenHash = crypto
      .createHash("sha256")
      .update("token-bob-editor")
      .digest("hex");
    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_create_invitation($1, 'editor', $2)`, [
        spaceAId,
        bobTokenHash,
      ]),
    );

    // Verify column-level grant: even Owner Alice CANNOT SELECT token_hash from space_invitations!
    await expect(
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(
          `SELECT token_hash FROM public.space_invitations WHERE space_id = $1`,
          [spaceAId],
        ),
      ),
    ).rejects.toThrow();

    // Bob accepts editor invite
    await asUser(BOB, SESSION_BOB, (c) =>
      c.query(
        `SELECT public.rpc_accept_invitation('idem-bob-join', 'h-bj', $1)`,
        [bobTokenHash],
      ),
    );

    // Viewer single-use invite raced by Carol and Dana concurrently -> exactly ONE wins!
    const viewerTokenHash = crypto
      .createHash("sha256")
      .update("token-viewer-race")
      .digest("hex");
    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_create_invitation($1, 'viewer', $2)`, [
        spaceAId,
        viewerTokenHash,
      ]),
    );

    const raceAccept = await Promise.allSettled([
      asUser(CAROL, SESSION_CAROL, (c) =>
        c.query(
          `SELECT public.rpc_accept_invitation('idem-carol-join', 'h-cj', $1)`,
          [viewerTokenHash],
        ),
      ),
      asUser(DANA, SESSION_DANA, (c) =>
        c.query(
          `SELECT public.rpc_accept_invitation('idem-dana-join', 'h-dj', $1)`,
          [viewerTokenHash],
        ),
      ),
    ]);

    const winners = raceAccept.filter((r) => r.status === "fulfilled");
    expect(winners).toHaveLength(1);

    // Ensure Carol is the viewer and Dana is NOT a member of Space A
    if (raceAccept[0]?.status === "rejected") {
      // If Dana won the random race, remove Dana and invite Carol cleanly so matrix is exact
      await asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(`SELECT public.rpc_remove_member($1, $2)`, [spaceAId, DANA]),
      );
      const carolHash2 = crypto
        .createHash("sha256")
        .update("token-carol-2")
        .digest("hex");
      await asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(`SELECT public.rpc_create_invitation($1, 'viewer', $2)`, [
          spaceAId,
          carolHash2,
        ]),
      );
      await asUser(CAROL, SESSION_CAROL, (c) =>
        c.query(
          `SELECT public.rpc_accept_invitation('idem-carol-2', 'h-c2', $1)`,
          [carolHash2],
        ),
      );
    }

    // INVITE-03: Existing viewer Carol CANNOT elevate role using a new editor link!
    const extraEditorHash = crypto
      .createHash("sha256")
      .update("token-extra-editor")
      .digest("hex");
    await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT public.rpc_create_invitation($1, 'editor', $2)`, [
        spaceAId,
        extraEditorHash,
      ]),
    );
    await expect(
      asUser(CAROL, SESSION_CAROL, (c) =>
        c.query(
          `SELECT public.rpc_accept_invitation('idem-carol-elev', 'h-ce', $1)`,
          [extraEditorHash],
        ),
      ),
    ).rejects.toThrowError(/ALREADY_SPACE_MEMBER/);

    // AUTHZ-01: Dana (non-member of Space A) sees 0 rows on Space A via RLS
    const danaSpaces = await asUser(DANA, SESSION_DANA, (c) =>
      c.query(`SELECT id FROM public.spaces WHERE id = $1`, [spaceAId]),
    );
    expect(danaSpaces.rows).toHaveLength(0);
  });

  it("INVITE-05: bounds reusable links and restricts email invitations to the canonical account", async () => {
    const hash = crypto
      .createHash("sha256")
      .update("reusable-link")
      .digest("hex");
    await asUser(DANA, SESSION_DANA, (c) =>
      c.query("SELECT public.rpc_create_invitation($1,'viewer',$2,2,NULL,1)", [
        _spaceBId,
        hash,
      ]),
    );
    const joined = await Promise.all([
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(
          "SELECT public.rpc_accept_invitation('multi-alice','multi-a',$1)",
          [hash],
        ),
      ),
      asUser(BOB, SESSION_BOB, (c) =>
        c.query(
          "SELECT public.rpc_accept_invitation('multi-bob','multi-b',$1)",
          [hash],
        ),
      ),
    ]);
    expect(joined).toHaveLength(2);
    await expect(
      asUser(CAROL, SESSION_CAROL, (c) =>
        c.query(
          "SELECT public.rpc_accept_invitation('multi-carol','multi-c',$1)",
          [hash],
        ),
      ),
    ).rejects.toThrow(/INVITATION_INVALID/);
    await asUser(DANA, SESSION_DANA, (c) =>
      c.query("SELECT public.rpc_remove_member($1,$2)", [_spaceBId, BOB]),
    );
    await expect(
      asUser(BOB, SESSION_BOB, (c) =>
        c.query(
          "SELECT public.rpc_accept_invitation('multi-bob-again','multi-b2',$1)",
          [hash],
        ),
      ),
    ).rejects.toThrow(/INVITATION_INVALID/);
    const emailHash = crypto
      .createHash("sha256")
      .update("email-link")
      .digest("hex");
    await asUser(DANA, SESSION_DANA, (c) =>
      c.query(
        "SELECT public.rpc_create_invitation($1,'editor',$2,1,'carol@example.test',7)",
        [_spaceBId, emailHash],
      ),
    );
    await expect(
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query("SELECT public.rpc_inspect_invitation($1)", [emailHash]),
      ),
    ).rejects.toThrow(/INVITATION_INVALID/);
    await asUser(CAROL, SESSION_CAROL, (c) =>
      c.query(
        "SELECT public.rpc_accept_invitation('email-carol','email-c',$1)",
        [emailHash],
      ),
    );
    const member = await pool.query(
      "SELECT role FROM public.space_members WHERE space_id=$1 AND user_id=$2",
      [_spaceBId, CAROL],
    );
    expect(member.rows[0].role).toBe("editor");
  });

  it("RT-01: binds topics to live member sessions and stops future delivery after membership/session revocation", async () => {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS realtime;
      CREATE TABLE IF NOT EXISTS private.realtime_test_events(payload jsonb, event text, topic text);
      TRUNCATE private.realtime_test_events;
      CREATE OR REPLACE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true)
      RETURNS void LANGUAGE sql AS 'INSERT INTO private.realtime_test_events VALUES ($1,$2,$3)';`);
    await pool.query(
      `INSERT INTO private.web_sessions(session_hash,user_id,auth_session_id,ciphertext_tokens,encryption_key_version,csrf_hash,idle_expires_at,absolute_expires_at)
      VALUES ('rt-alice',$1,$3,'test','test','test',now()+interval '1 day',now()+interval '1 day'),
             ('rt-bob',$2,$4,'test','test','test',now()+interval '1 day',now()+interval '1 day')`,
      [ALICE, BOB, SESSION_ALICE, SESSION_BOB],
    );
    try {
      const check = (userId: string, sessionId: string, topic: string) =>
        asUser(userId, sessionId, (c) =>
          c.query("SELECT public.rpc_authorize_realtime_topic($1) AS allowed", [
            topic,
          ]),
        );
      expect(
        (await check(BOB, SESSION_BOB, `voyara:${spaceAId}:${SESSION_BOB}`))
          .rows[0].allowed,
      ).toBe(true);
      const checkPresence = (
        userId: string,
        sessionId: string,
        topic: string,
      ) =>
        asUser(userId, sessionId, (c) =>
          c.query("SELECT public.rpc_authorize_presence_topic($1) AS allowed", [
            topic,
          ]),
        );
      expect(
        (await checkPresence(BOB, SESSION_BOB, `voyara-presence:${spaceAId}`))
          .rows[0].allowed,
      ).toBe(true);
      expect(
        (await checkPresence(DANA, SESSION_DANA, `voyara-presence:${spaceAId}`))
          .rows[0].allowed,
      ).toBe(false);
      expect(
        (
          await checkPresence(
            BOB,
            SESSION_BOB,
            `voyara-presence:${spaceAId}:unexpected`,
          )
        ).rows[0].allowed,
      ).toBe(false);
      expect(
        (await check(BOB, SESSION_BOB, `voyara:${spaceAId}:${SESSION_ALICE}`))
          .rows[0].allowed,
      ).toBe(false);
      expect(
        (await check(DANA, SESSION_DANA, `voyara:${spaceAId}:${SESSION_DANA}`))
          .rows[0].allowed,
      ).toBe(false);
      await pool.query(
        "SELECT private.publish_space_event($1,'expenses',$1,1,'UPDATE')",
        [spaceAId],
      );
      const sent = await pool.query(
        "SELECT * FROM private.realtime_test_events",
      );
      expect(sent.rows).toHaveLength(2);
      expect(Object.keys(sent.rows[0].payload).sort()).toEqual([
        "operation",
        "resource",
        "resource_id",
        "space_id",
        "version",
      ]);
      await pool.query(
        "UPDATE public.space_members SET removed_at=now() WHERE space_id=$1 AND user_id=$2",
        [spaceAId, BOB],
      );
      expect(
        (await checkPresence(BOB, SESSION_BOB, `voyara-presence:${spaceAId}`))
          .rows[0].allowed,
      ).toBe(false);
      await pool.query("TRUNCATE private.realtime_test_events");
      expect(
        (await check(BOB, SESSION_BOB, `voyara:${spaceAId}:${SESSION_BOB}`))
          .rows[0].allowed,
      ).toBe(false);
      await pool.query(
        "SELECT private.publish_space_event($1,'expenses',$1,2,'UPDATE')",
        [spaceAId],
      );
      expect(
        (await pool.query("SELECT topic FROM private.realtime_test_events"))
          .rows,
      ).toEqual([{ topic: `voyara:${spaceAId}:${SESSION_ALICE}` }]);
      await pool.query(
        "UPDATE private.web_sessions SET revoked_at=now() WHERE auth_session_id=$1",
        [SESSION_ALICE],
      );
      expect(
        (
          await check(
            ALICE,
            SESSION_ALICE,
            `voyara:${spaceAId}:${SESSION_ALICE}`,
          )
        ).rows[0].allowed,
      ).toBe(false);
      await pool.query("TRUNCATE private.realtime_test_events");
      await pool.query(
        "SELECT private.publish_space_event($1,'expenses',$1,3,'UPDATE')",
        [spaceAId],
      );
      expect(
        (await pool.query("SELECT * FROM private.realtime_test_events")).rows,
      ).toHaveLength(0);
    } finally {
      await pool.query(
        "UPDATE public.space_members SET removed_at=NULL WHERE space_id=$1 AND user_id=$2",
        [spaceAId, BOB],
      );
      await pool.query(
        "DELETE FROM private.web_sessions WHERE session_hash IN ('rt-alice','rt-bob')",
      );
      await pool.query(
        "UPDATE private.web_sessions SET revoked_at=NULL WHERE session_hash='fixture-reauth-alice'",
      );
      await pool.query("DROP FUNCTION realtime.send(jsonb,text,text,boolean)");
    }
  });

  it("AI-JOBS: privately scopes events, claims once and never replays an expired running job", async () => {
    const jobId = crypto.randomUUID(),
      conversationId = crypto.randomUUID();
    await pool.query(
      "INSERT INTO public.ai_conversations(id,space_id,user_id,title) VALUES($1,$2,$3,'Queue fixture')",
      [conversationId, spaceAId, ALICE],
    );
    await pool.query(
      "INSERT INTO private.ai_jobs(id,space_id,user_id,conversation_id,idempotency_key,payload_hash,sealed_payload,key_version) VALUES($1,$2,$3,$4,'queue-fixture','hash','sealed-fixture','v1')",
      [jobId, spaceAId, ALICE, conversationId],
    );
    await expect(
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query("SELECT * FROM private.ai_jobs"),
      ),
    ).rejects.toThrow(/permission denied/);
    const topic = `voyara-ai:${spaceAId}:${ALICE}`;
    expect(
      (
        await asUser(ALICE, SESSION_ALICE, (c) =>
          c.query("SELECT public.rpc_authorize_ai_topic($1) AS allowed", [
            topic,
          ]),
        )
      ).rows[0].allowed,
    ).toBe(true);
    expect(
      (
        await asUser(BOB, SESSION_BOB, (c) =>
          c.query("SELECT public.rpc_authorize_ai_topic($1) AS allowed", [
            topic,
          ]),
        )
      ).rows[0].allowed,
    ).toBe(false);
    const claims = await Promise.all(
      Array.from({ length: 6 }, async (_, index) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const found = await c.query(
            "SELECT id FROM private.ai_jobs WHERE id=$1 AND status='queued' FOR UPDATE SKIP LOCKED",
            [jobId],
          );
          if (found.rowCount)
            await c.query(
              "UPDATE private.ai_jobs SET status='running',lease_owner=$2,lease_expires_at=now()+interval '60 seconds' WHERE id=$1",
              [jobId, `fixture-${index}`],
            );
          await c.query("COMMIT");
          return found.rowCount;
        } finally {
          c.release();
        }
      }),
    );
    expect(claims.reduce<number>((a, b) => a + (b ?? 0), 0)).toBe(1);
    vi.doMock("@/server/db/private-pg", () => ({
      getPrivatePgPool: () => pool,
      withPrivateTransaction: async (
        fn: (c: pg.PoolClient) => Promise<unknown>,
      ) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const result = await fn(c);
          await c.query("COMMIT");
          return result;
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
    }));
    const { appendEvents, recoverExpiredJobs } = await import(
      "@/server/ai/jobs/worker"
    );
    const job = { id: jobId, space_id: spaceAId, user_id: ALICE };
    await expect(
      appendEvents(
        job,
        [{ type: "text_delta", text: "wrong lease" }],
        "intruder",
      ),
    ).rejects.toThrow(/LEASE_LOST/);
    await appendEvents(job, [
      { type: "status", status: "thinking" },
      { type: "text_delta", text: "fixture" },
    ]);
    expect(
      (
        await pool.query(
          "SELECT sequence FROM private.ai_job_events WHERE job_id=$1 ORDER BY sequence",
          [jobId],
        )
      ).rows,
    ).toEqual([{ sequence: 1 }, { sequence: 2 }]);
    await pool.query(
      "UPDATE private.ai_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1",
      [jobId],
    );
    await recoverExpiredJobs();
    expect(
      (
        await pool.query(
          "SELECT status,sealed_payload FROM private.ai_jobs WHERE id=$1",
          [jobId],
        )
      ).rows[0],
    ).toEqual({ status: "interrupted", sealed_payload: null });
    expect(
      (
        await pool.query(
          "SELECT event->>'code' AS code FROM private.ai_job_events WHERE job_id=$1 ORDER BY sequence DESC LIMIT 1",
          [jobId],
        )
      ).rows[0].code,
    ).toBe("AI_JOB_INTERRUPTED");
    vi.doUnmock("@/server/db/private-pg");
    await pool.query("DELETE FROM public.ai_conversations WHERE id=$1", [
      conversationId,
    ]);
  });

  it("BATCH: rolls back the whole transaction and retries each row idempotently", async () => {
    const create = (c: pg.PoolClient, key: string, category = "restaurants") =>
      c.query(
        `SELECT public.rpc_create_expense(
        p_idempotency_key => $1, p_payload_hash => 'batch-hash', p_space_id => $2,
        p_category_slug => $3, p_title => 'Batch fixture', p_note => NULL,
        p_expense_date => '2026-11-20', p_expense_stage => 'preparation',
        p_acknowledge_stage_mismatch => false, p_payer_kind => 'member',
        p_payer_user_id => $4, p_payer_name => NULL, p_payer_name_normalized => NULL,
        p_foreign_currency_code => 'VND', p_amount_foreign_minor => 1000,
        p_amount_home_minor => 1000, p_fx_mode => 'identity', p_rate_home_per_foreign => 1,
        p_quote_grant_id => NULL, p_accept_stale => false, p_attachment_id => NULL
      ) AS data`,
        [key, spaceAId, category, ALICE],
      );
    await expect(
      asUser(ALICE, SESSION_ALICE, async (c) => {
        await create(c, "batch-rollback-one");
        await create(c, "batch-rollback-two", "invalid-category");
      }),
    ).rejects.toThrow();
    expect(
      (
        await pool.query(
          "SELECT id FROM public.expenses WHERE space_id=$1 AND title='Batch fixture'",
          [spaceAId],
        )
      ).rowCount,
    ).toBe(0);
    const first = await asUser(ALICE, SESSION_ALICE, async (c) => [
      await create(c, "batch-one"),
      await create(c, "batch-two"),
    ]);
    const retry = await asUser(ALICE, SESSION_ALICE, async (c) => [
      await create(c, "batch-one"),
      await create(c, "batch-two"),
    ]);
    expect(retry.map((r) => r.rows[0].data.id)).toEqual(
      first.map((r) => r.rows[0].data.id),
    );
    expect(
      (
        await pool.query(
          "SELECT id FROM public.expenses WHERE space_id=$1 AND title='Batch fixture'",
          [spaceAId],
        )
      ).rowCount,
    ).toBe(2);
    await expect(
      asUser(CAROL, SESSION_CAROL, (c) => create(c, "batch-viewer")),
    ).rejects.toThrow();
    await expect(
      asUser(DANA, SESSION_DANA, (c) => create(c, "batch-outsider")),
    ).rejects.toThrow();
    await pool.query(
      "DELETE FROM public.expenses WHERE space_id=$1 AND title='Batch fixture'",
      [spaceAId],
    );
  });

  it("PREP-01..04 & AUTHZ-02: enforces stage/home-freeze invariants, third-currency usage, and creator-scoped editor mutations", async () => {
    // Alice creates a preparation VND identity expense (freezes home currency!)
    const exp1 = await asUser(ALICE, SESSION_ALICE, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_create_expense(
          'idem-exp-visa', 'h-visa', $1, 'visa-documents', 'Visa Trung Quốc', 'Nộp tại trung tâm',
          '2026-11-20', 'preparation', false,
          'member', $2, NULL, NULL,
          'VND', 1500000, 1500000, 'identity', 1, NULL, false, NULL
        ) AS data`,
        [spaceAId, BOB], // Paid by Bob, created by Alice!
      );
      return r.rows[0].data as { id: string };
    });
    aliceExpenseId = exp1.id;

    // PREP-04: Home currency is now frozen even if Alice tries to change it!
    await expect(
      asUser(ALICE, SESSION_ALICE, (c) =>
        c.query(
          `SELECT public.rpc_update_space($1, 1, NULL, NULL, false, NULL, NULL, NULL, 'USD', NULL, NULL, NULL, false, NULL, false)`,
          [spaceAId],
        ),
      ),
    ).rejects.toThrowError(/HOME_CURRENCY_FROZEN/);

    // AUTHZ-02: Even though Bob is the PAYER of Alice's expense, Bob is an editor who did NOT create it -> FORBIDDEN!
    await expect(
      asUser(BOB, SESSION_BOB, (c) =>
        c.query(`SELECT public.rpc_update_expense($1, $2, 1, 'Hack Title')`, [
          spaceAId,
          aliceExpenseId,
        ]),
      ),
    ).rejects.toThrowError(/FORBIDDEN/);

    // Carol (viewer) cannot create expenses -> FORBIDDEN!
    await expect(
      asUser(CAROL, SESSION_CAROL, (c) =>
        c.query(
          `SELECT public.rpc_create_expense(
            'idem-carol-exp', 'h-cexp', $1, 'cafes', 'Cafe', NULL,
            '2026-11-26', 'during_trip', false, 'member', $2, NULL, NULL,
            'VND', 50000, 50000, 'identity', 1, NULL, false, NULL
          )`,
          [spaceAId, CAROL],
        ),
      ),
    ).rejects.toThrowError(/FORBIDDEN/);

    // PREP-02: Bob (editor) creates a USD third-currency preparation expense with external payer "Mẹ"
    const exp2 = await asUser(BOB, SESSION_BOB, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_create_expense(
          'idem-bob-esim', 'h-esim', $1, 'sim-data', 'eSIM Quốc tế', NULL,
          '2026-11-22', 'preparation', false,
          'external', NULL, 'Mẹ', 'mẹ',
          'USD', 1000, 250000, 'manual_rate', 25000, NULL, false, NULL
        ) AS data`,
        [spaceAId],
      );
      return r.rows[0].data as { id: string };
    });
    bobExpenseId = exp2.id;

    // Verify USD was recorded with used_in_ledger=true while is_trip_currency stays false and default stays CNY!
    const curCheck = await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(
        `SELECT is_trip_currency, used_in_ledger FROM public.space_currencies WHERE space_id = $1 AND currency_code = 'USD'`,
        [spaceAId],
      ),
    );
    expect(curCheck.rows[0]).toEqual({
      is_trip_currency: false,
      used_in_ledger: true,
    });

    // Bob CAN update his own expense note without repricing!
    const updatedBobExp = await asUser(BOB, SESSION_BOB, async (c) => {
      const r = await c.query(
        `SELECT public.rpc_update_expense($1, $2, 1, NULL, NULL, true, 'Gói 10GB 7 ngày') AS data`,
        [spaceAId, bobExpenseId],
      );
      return r.rows[0].data as {
        version: number;
        amount_home_minor: string;
        note: string;
      };
    });
    expect(updatedBobExp.version).toBe(2);
    expect(updatedBobExp.amount_home_minor).toBe("250000");
    expect(updatedBobExp.note).toBe("Gói 10GB 7 ngày");
  });

  it("AUTHZ-05 & AUTHZ-06: blocks owner reading partner AI chats, blocks revoked JWT immediately, and blocks AAL1 when MFA enabled", async () => {
    // Insert a private AI conversation for Bob in Space A (via service_role / pool)
    const convRes = await pool.query(
      `INSERT INTO public.ai_conversations (space_id, user_id, title)
       VALUES ($1, $2, 'Chat riêng của Bob') RETURNING id`,
      [spaceAId, BOB],
    );
    const bobConvId = convRes.rows[0].id as string;

    // Bob sees his own chat
    const bobRead = await asUser(BOB, SESSION_BOB, (c) =>
      c.query(`SELECT id FROM public.ai_conversations WHERE id = $1`, [
        bobConvId,
      ]),
    );
    expect(bobRead.rows).toHaveLength(1);

    // Space Owner Alice CANNOT read Bob's private chat!
    const aliceSnooping = await asUser(ALICE, SESSION_ALICE, (c) =>
      c.query(`SELECT id FROM public.ai_conversations WHERE id = $1`, [
        bobConvId,
      ]),
    );
    expect(aliceSnooping.rows).toHaveLength(0);

    // AUTHZ-06 (Session revocation): Revoke Carol's auth_session_id in private.revoked_auth_sessions -> unexpired JWT immediately denied!
    await pool.query(
      `INSERT INTO private.revoked_auth_sessions (auth_session_id, user_id, reason) VALUES ($1, $2, 'logout')`,
      [SESSION_CAROL, CAROL],
    );
    const carolAfterLogout = await asUser(CAROL, SESSION_CAROL, (c) =>
      c.query(`SELECT id FROM public.expenses WHERE space_id = $1`, [spaceAId]),
    );
    expect(carolAfterLogout.rows).toHaveLength(0);

    // AUTHZ-06 (MFA AAL2 enforcement): Enable mfa_required=true on Bob -> AAL1 JWT sees 0 rows, AAL2 JWT succeeds!
    await pool.query(
      `UPDATE private.account_security SET mfa_required = true WHERE user_id = $1`,
      [BOB],
    );
    const bobAal1 = await asUser(
      BOB,
      SESSION_BOB,
      (c) =>
        c.query(`SELECT id FROM public.expenses WHERE space_id = $1`, [
          spaceAId,
        ]),
      "aal1",
    );
    expect(bobAal1.rows).toHaveLength(0);

    const bobAal2 = await asUser(
      BOB,
      SESSION_BOB,
      (c) =>
        c.query(`SELECT id FROM public.expenses WHERE space_id = $1`, [
          spaceAId,
        ]),
      "aal2",
    );
    expect(bobAal2.rows).toHaveLength(2);
  });

  it("rejects missing Auth session claims and deleted identities", async () => {
    const missing = await asUser(ALICE, "", (c) =>
      c.query("SELECT id FROM public.spaces"),
    );
    expect(missing.rows).toHaveLength(0);
    await pool.query("UPDATE auth.users SET deleted_at = now() WHERE id = $1", [
      ALICE,
    ]);
    try {
      const deleted = await asUser(ALICE, SESSION_ALICE, (c) =>
        c.query("SELECT id FROM public.spaces"),
      );
      expect(deleted.rows).toHaveLength(0);
    } finally {
      await pool.query(
        "UPDATE auth.users SET deleted_at = NULL WHERE id = $1",
        [ALICE],
      );
    }
  });

  it("AI-09: enforces strict 5000ms account-scoped rolling free AI cooldown across concurrent requests", async () => {
    const parallelAdmissions = await Promise.all(
      Array.from({ length: 5 }, () =>
        pool.query(`SELECT * FROM private.rpc_admit_free_ai_turn($1, 5000)`, [
          ALICE,
        ]),
      ),
    );
    const admittedCount = parallelAdmissions.filter(
      (r) => r.rows[0]?.admitted === true,
    ).length;
    const rejectedRows = parallelAdmissions.filter(
      (r) => r.rows[0]?.admitted === false,
    );
    expect(admittedCount).toBe(1);
    expect(rejectedRows).toHaveLength(4);
    expect(rejectedRows[0]?.rows[0]?.retry_after_ms).toBeGreaterThan(0);
    expect(
      rejectedRows[0]?.rows[0]?.retry_after_seconds,
    ).toBeGreaterThanOrEqual(1);
  });
});
