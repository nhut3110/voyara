import { describe, expect, it } from "vitest";
import { postgresConfig, assertLocalTestDatabase } from "../../scripts/postgres-config.mjs";

describe("Postgres TLS and destructive fixture isolation", () => {
  it("does not mistake password or query text for a loopback host", () => {
    const config = postgresConfig("postgresql://user:localhost@db.example.com/db?sslmode=no-verify&sslcert=localhost&host=127.0.0.1");
    expect(config.ssl).toMatchObject({ rejectUnauthorized: true });
    expect(new URL(config.connectionString).search).toBe("");
  });
  it("permits plaintext only on an exact loopback host", () => {
    expect(postgresConfig("postgresql://user@127.0.0.1/voyara_test").ssl).toBe(false);
    expect(postgresConfig("postgresql://user@localhost.attacker.com/db").ssl).toMatchObject({ rejectUnauthorized: true });
  });
  it("blocks fixture bootstrap on cloud and local application databases", () => {
    expect(() => assertLocalTestDatabase("postgresql://user@db.example.com/voyara_test")).toThrow();
    expect(() => assertLocalTestDatabase("postgresql://user@localhost/postgres")).toThrow();
    expect(() => assertLocalTestDatabase("postgresql://user@127.0.0.1/voyara_test")).not.toThrow();
  });
});
