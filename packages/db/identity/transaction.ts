import { readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";
import { AccessError } from "../../domain/access/index.ts";

type Work<T> = (client: PoolClient) => Promise<T>;

async function transaction<T>(pool: Pool, write: boolean, work: Work<T>): Promise<T> {
  const client = await pool.connect();
  try {
    if (write) {
      // Take the lock before the first read, with a fresh snapshot after any wait.
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await client.query("SELECT pg_advisory_xact_lock(82734201)");
    } else {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    }
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function snapshot<T>(pool: Pool, work: Work<T>) {
  return transaction(pool, false, work);
}

export function mutate<T>(pool: Pool, work: Work<T>) {
  return transaction(pool, true, work);
}

export type SessionWriter = { userId: string; sessionHash: string };

export function writeAs<T>(pool: Pool, writer: SessionWriter, work: (client: PoolClient, actor: string) => Promise<T>) {
  return mutate(pool, async client => {
    const active = await client.query(`
      SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.user_id = $1 AND s.secret_hash = $2 AND s.expires_at > clock_timestamp() AND u.active`,
      [writer.userId, writer.sessionHash]);
    if (!active.rowCount) throw new AccessError(401, "UNAUTHORIZED");
    return work(client, writer.userId);
  });
}

export async function migrate(pool: Pool) {
  await mutate(pool, async client => {
    await client.query("CREATE TABLE IF NOT EXISTS identity_migrations (version integer PRIMARY KEY)");
    const added = await client.query("INSERT INTO identity_migrations VALUES (1) ON CONFLICT DO NOTHING");
    if (added.rowCount) await client.query(await readFile(new URL("001.sql", import.meta.url), "utf8"));
  });
}
