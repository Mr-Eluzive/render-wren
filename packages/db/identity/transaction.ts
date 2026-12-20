import { readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";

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

export async function migrate(pool: Pool) {
  await mutate(pool, async client => {
    await client.query("CREATE TABLE IF NOT EXISTS identity_migrations (version integer PRIMARY KEY)");
    const added = await client.query("INSERT INTO identity_migrations VALUES (1) ON CONFLICT DO NOTHING");
    if (added.rowCount) await client.query(await readFile(new URL("001.sql", import.meta.url), "utf8"));
  });
}
