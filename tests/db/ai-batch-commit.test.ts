import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { applyMigrations } from "../../scripts/run-migrations.mjs";
import { commitBatchAiDraftsInTransaction } from "@/server/ai/batch-commit";

const { Pool } = pg;

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres:voyara_local_test@127.0.0.1:55439/voyara_test";

const OWNER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const SESSION_ID = "22222222-eeee-4eee-8eee-eeeeeeeeeeee";

describe("Atomic AI Batch Draft Commit (1..10 drafts all-or-nothing)", () => {
  let pool: pg.Pool;
  let spaceId = "";
  let convId = "";

  beforeAll(async () => {
    await applyMigrations(TEST_DB_URL, { bootstrapSupabaseCompat: true });
    pool = new Pool({ connectionString: TEST_DB_URL, max: 10 });

    await pool.query(`DELETE FROM public.spaces WHERE owner_id = $1`, [OWNER_ID]);
    await pool.query(`DELETE FROM auth.users WHERE id = $1`, [OWNER_ID]);
    await pool.query(
      `INSERT INTO auth.users (id, email) VALUES ($1, 'batch-owner@example.test')`,
      [OWNER_ID]
    );
    await pool.query(
      `INSERT INTO auth.sessions (id, user_id, aal, not_after) VALUES ($1, $2, 'aal1', now() + interval '1 day')`,
      [SESSION_ID, OWNER_ID]
    );
    await pool.query(
      `INSERT INTO public.profiles (user_id, display_name) VALUES ($1, 'Batch Owner')`,
      [OWNER_ID]
    );

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const claims = JSON.stringify({
        sub: OWNER_ID,
        role: "authenticated",
        session_id: SESSION_ID,
        aal: "aal1",
        iat: Math.floor(Date.now() / 1000),
      });
      await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        claims,
      ]);
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [
        OWNER_ID,
      ]);
      await client.query(`SET LOCAL ROLE authenticated`);
      const sp = await client.query(
        `SELECT public.rpc_create_space($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) AS data`,
        [
          "idem-batch-space-1",
          "hash-batch-space-1",
          "Kyoto Winter",
          "Chuyến đi Kyoto",
          "2026-01-10",
          "2026-01-20",
          "Asia/Tokyo",
          "VND",
          ["VND", "JPY"],
          "VND",
          null,
          JSON.stringify([{ country_code: "JP", city_label: "Kyoto" }]),
        ]
      );
      spaceId = sp.rows[0].data.id as string;
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    const convRes = await pool.query(
      `INSERT INTO public.ai_conversations (space_id, user_id, title)
       VALUES ($1, $2, 'Batch Chat')
       RETURNING id`,
      [spaceId, OWNER_ID]
    );
    convId = convRes.rows[0].id as string;
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("rolls back the entire batch when the second draft fails validation or version check", async () => {
    const d1Res = await pool.query(
      `INSERT INTO private.ai_drafts (
         space_id, conversation_id, actor_user_id, draft_kind, proposal_json, status, version
       ) VALUES ($1, $2, $3, 'create', $4, 'pending', 1)
       RETURNING id`,
      [
        spaceId,
        convId,
        OWNER_ID,
        JSON.stringify({
          title: "Cà phê sáng",
          categorySlug: "cafes",
          expenseDate: "2026-01-12",
          expenseStage: "during_trip",
          foreignCurrency: "VND",
          amountForeignMinor: "65000",
          fxMode: "identity",
          homePaidMinor: null,
          manualRate: null,
          payer: null,
          note: null,
          missingFields: [],
        }),
      ]
    );
    const d2Res = await pool.query(
      `INSERT INTO private.ai_drafts (
         space_id, conversation_id, actor_user_id, draft_kind, proposal_json, status, version
       ) VALUES ($1, $2, $3, 'create', $4, 'pending', 2)
       RETURNING id`,
      [
        spaceId,
        convId,
        OWNER_ID,
        JSON.stringify({
          title: "Bữa trưa ramen",
          categorySlug: "restaurants",
          expenseDate: "2026-01-12",
          expenseStage: "during_trip",
          foreignCurrency: "VND",
          amountForeignMinor: "45000",
          fxMode: "identity",
          homePaidMinor: null,
          manualRate: null,
          payer: null,
          note: null,
          missingFields: [],
        }),
      ]
    );

    const draft1Id = d1Res.rows[0].id as string;
    const draft2Id = d2Res.rows[0].id as string;

    await expect(
      commitBatchAiDraftsInTransaction({
        pgPool: pool,
        jwtClaims: {
          sub: OWNER_ID,
          sessionId: SESSION_ID,
          aal: "aal1",
          iat: Math.floor(Date.now() / 1000),
        },
        spaceId,
        homeCurrencyCode: "VND",
        activeMemberNamesById: new Map([[OWNER_ID, "Batch Owner"]]),
        batchIdempotencyKey: "batch-idem-fail-1",
        items: [
          { draft_id: draft1Id, expected_draft_version: 1 },
          { draft_id: draft2Id, expected_draft_version: 1 }, // stale version! actual is 2
        ],
      })
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });

    // Verify ZERO expenses were persisted and draft 1 is still pending!
    const expCount = await pool.query(
      `SELECT count(*)::int AS cnt FROM public.expenses WHERE space_id = $1`,
      [spaceId]
    );
    expect(expCount.rows[0].cnt).toBe(0);

    const d1Status = await pool.query(
      `SELECT status FROM private.ai_drafts WHERE id = $1`,
      [draft1Id]
    );
    expect(d1Status.rows[0].status).toBe("pending");

    // Now commit both with matching expected versions and verify both commit atomically!
    const committed = await commitBatchAiDraftsInTransaction({
      pgPool: pool,
      jwtClaims: {
        sub: OWNER_ID,
        sessionId: SESSION_ID,
        aal: "aal1",
        iat: Math.floor(Date.now() / 1000),
      },
      spaceId,
      homeCurrencyCode: "VND",
      activeMemberNamesById: new Map([[OWNER_ID, "Batch Owner"]]),
      batchIdempotencyKey: "batch-idem-ok-1",
      items: [
        { draft_id: draft1Id, expected_draft_version: 1 },
        { draft_id: draft2Id, expected_draft_version: 2 },
      ],
    });

    expect(committed.results).toHaveLength(2);
    const expCountAfter = await pool.query(
      `SELECT count(*)::int AS cnt FROM public.expenses WHERE space_id = $1`,
      [spaceId]
    );
    expect(expCountAfter.rows[0].cnt).toBe(2);
  });
});
