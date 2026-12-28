import { readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";
import type { components } from "../../sdk/generated.ts";
import { AccessError, mutate } from "../identity/index.ts";
import { snapshot } from "../identity/transaction.ts";

type Schema = components["schemas"];
type ManifestV1 = Schema["ManifestV1"];
type Run = Schema["Run"];
export type CI = { tokenId: string; projectId: string };
type Reader = { userId: string } | CI;
type Query = { branch?: string; sha?: string; status?: string; cursor?: string };

export async function migrateRuns(pool: Pool) {
  await mutate(pool, async client => {
    await client.query("CREATE TABLE IF NOT EXISTS run_migrations (version integer PRIMARY KEY)");
    const added = await client.query("INSERT INTO run_migrations VALUES (1) ON CONFLICT DO NOTHING");
    if (added.rowCount) await client.query(await readFile(new URL("001.sql", import.meta.url), "utf8"));
  });
}

function found<T>(row: T | undefined): T {
  if (!row) throw new AccessError(404, "NOT_FOUND");
  return row;
}

async function asCI<T>(pool: Pool, auth: CI, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    // Concurrent uploads can share this lock. Rotation and revocation delete the row.
    const active = await client.query(`
      SELECT FROM credentials WHERE id = $1 AND project_id = $2
        AND expires_at > clock_timestamp() FOR SHARE`, [auth.tokenId, auth.projectId]);
    if (!active.rowCount) throw new AccessError(401, "UNAUTHORIZED");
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

function prepare(manifest: ManifestV1) {
  const images = new Map<string, number>();
  let failedCaptures = 0, failedScans = 0, issues = 0, bytes = 0;
  for (const outcome of manifest.cases) {
    if (outcome.status === "failed") {
      failedCaptures++;
      continue;
    }
    if (outcome.scan.status === "failed") failedScans++;
    else issues += outcome.scan.issues.length;
    if (!images.has(outcome.image.sha256)) {
      images.set(outcome.image.sha256, outcome.image.bytes);
      bytes += outcome.image.bytes;
    }
  }
  if (bytes > 512 * 1024 * 1024) throw new AccessError(413, "UPLOAD_QUOTA");
  // JSON permits escapes for NUL and lone surrogates. PostgreSQL jsonb cannot store them.
  const payload = JSON.stringify(manifest, (_, value) => {
    if (typeof value === "string" && (value.includes("\0") || !value.isWellFormed())) {
      throw new AccessError(422, "INVALID_MANIFEST");
    }
    return value;
  });
  return { payload, images, failedCaptures, failedScans, issues };
}

async function missing(client: PoolClient, id: string) {
  const { rows } = await client.query<{ digest: string }>(`
    SELECT digest FROM run_reservations
    LEFT JOIN run_receipts USING (run_id, project_id, digest)
    WHERE run_id = $1 AND run_receipts.run_id IS NULL ORDER BY position`, [id]);
  return rows.map(row => row.digest);
}

async function evidence(client: PoolClient, auth: CI, run: string, digest: string): Promise<Schema["Evidence"]> {
  const { rows } = await client.query<{ bytes: number }>(`
    SELECT bytes FROM run_reservations s JOIN runs r ON r.id = s.run_id AND r.project_id = s.project_id
    WHERE r.id = $1 AND r.project_id = $2 AND r.token_id = $3 AND s.digest = $4`,
    [run, auth.projectId, auth.tokenId, digest]);
  return { sha256: digest, bytes: found(rows[0]).bytes, mediaType: "image/png" };
}

const granted = `EXISTS (SELECT FROM active_grants WHERE user_id = $1 AND project_id = r.project_id)`;
const summary = `
  r.id, r.project_id AS "projectId", r.created_at AS "createdAt", r.suite, r.producer, r.branch, r.sha,
  r.state, r.failed_captures AS "failedCaptures", r.failed_scans AS "failedScans",
  r.issues, r.case_count, r.image_count,
  (SELECT count(*)::int FROM run_receipts WHERE run_id = r.id) AS received`;
type Summary = Pick<Run, "id" | "projectId" | "suite" | "producer" | "branch" | "sha" | "state"
  | "failedCaptures" | "failedScans"> & {
  createdAt: Date; issues: number; case_count: number; image_count: number; received: number;
};

function toRun({ createdAt, issues, case_count, image_count, received, ...fields }: Summary): Run {
  return {
    ...fields, createdAt: createdAt.toISOString(),
    upload: { received, total: image_count },
    progress: { completed: 0, total: case_count },
    counts: { added: 0, changed: 0, removed: 0, issues },
    baselineId: null, verdict: "pending",
  };
}

async function submitted(client: PoolClient, auth: CI, run: string) {
  const { rows } = await client.query<Summary>(`
    SELECT ${summary} FROM runs r WHERE r.id = $1 AND r.project_id = $2 AND r.token_id = $3`,
    [run, auth.projectId, auth.tokenId]);
  return toRun(found(rows[0]));
}

export function runs(pool: Pool) {
  return {
    async submit(auth: CI, project: string, key: string, manifest: ManifestV1):
      Promise<{ created: boolean; submission: Schema["Submission"] }> {
      if (project !== auth.projectId) throw new AccessError(404, "NOT_FOUND");
      const { payload, images, failedCaptures, failedScans, issues } = prepare(manifest);
      return asCI(pool, auth, async client => {
        const inserted = await client.query<{ id: string }>(`
          INSERT INTO runs (project_id, token_id, submission_key, manifest, image_count,
                            failed_captures, failed_scans, issues)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (project_id, submission_key) DO NOTHING RETURNING id`,
          [project, auth.tokenId, key, payload, images.size, failedCaptures, failedScans, issues]);
        if (inserted.rowCount) {
          const { id } = inserted.rows[0];
          const missingDigests = [...images.keys()];
          await client.query(`
            INSERT INTO run_reservations (run_id, project_id, digest, bytes, position)
            SELECT $1, $2, digest, bytes, position
            FROM unnest($3::text[], $4::integer[]) WITH ORDINALITY AS images(digest, bytes, position)`,
            [id, project, missingDigests, [...images.values()]]);
          return { created: true, submission: { id, reviewUrl: `/runs/${id}`, missingDigests } };
        }
        // A separate statement sees the winner even when the insert waited on its commit.
        const { rows } = await client.query<{ id: string; same: boolean }>(`
          SELECT id, manifest = $4::jsonb AS same FROM runs
          WHERE project_id = $1 AND token_id = $2 AND submission_key = $3`,
          [project, auth.tokenId, key, payload]);
        const { id, same } = found(rows[0]);
        if (!same) throw new AccessError(409, "IDEMPOTENCY_CONFLICT");
        return { created: false, submission: { id, reviewUrl: `/runs/${id}`, missingDigests: await missing(client, id) } };
      });
    },

    reservation(auth: CI, run: string, digest: string) {
      return asCI(pool, auth, client => evidence(client, auth, run, digest));
    },

    receipt(auth: CI, run: string, digest: string) {
      return asCI(pool, auth, async client => {
        await evidence(client, auth, run, digest);
        await client.query(`
          INSERT INTO run_receipts (run_id, project_id, digest) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [run, auth.projectId, digest]);
      });
    },

    complete(auth: CI, run: string): Promise<{ run: Run } | { missingDigests: string[] }> {
      return asCI(pool, auth, async client => {
        const { rows } = await client.query<{ state: Run["state"]; case_count: number }>(`
          SELECT state, case_count FROM runs WHERE id = $1 AND project_id = $2 AND token_id = $3 FOR UPDATE`,
          [run, auth.projectId, auth.tokenId]);
        const current = found(rows[0]);
        if (current.state === "uploading") {
          const missingDigests = await missing(client, run);
          if (missingDigests.length) return { missingDigests };
          await client.query(`
            INSERT INTO artifact_refs (run_id, project_id, digest)
            SELECT run_id, project_id, digest FROM run_reservations WHERE run_id = $1`, [run]);
          await client.query(`
            INSERT INTO run_jobs (run_id, case_index)
            SELECT $1, generate_series(0, $2::int - 1)`, [run, current.case_count]);
          await client.query("UPDATE runs SET state = 'queued' WHERE id = $1", [run]);
        }
        return { run: await submitted(client, auth, run) };
      });
    },

    list(user: string, project: string, query: Query): Promise<Schema["RunPage"]> {
      return snapshot(pool, async client => {
        const access = await client.query(
          "SELECT FROM active_grants WHERE user_id = $1 AND project_id = $2 LIMIT 1", [user, project]);
        found(access.rows[0]);
        const { branch, sha, status, cursor } = query;
        if (branch?.includes("\0") || (branch && !branch.isWellFormed())) throw new AccessError(400, "BAD_REQUEST");
        let before: string | undefined;
        if (cursor !== undefined) {
          if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(cursor)) throw new AccessError(400, "BAD_REQUEST");
          const { rows } = await client.query<{ at: string }>(
            "SELECT created_at::text AS at FROM runs WHERE project_id = $1 AND id = $2", [project, cursor]);
          if (!rows.length) throw new AccessError(400, "BAD_REQUEST");
          before = rows[0].at;
        }
        const { rows } = await client.query<Summary>(`
          SELECT ${summary} FROM runs r WHERE r.project_id = $1
            AND ($2::text IS NULL OR r.branch = $2)
            AND ($3::text IS NULL OR starts_with(r.sha, $3))
            AND ($4::text IS NULL OR r.state = $4)
            AND ($5::timestamptz IS NULL OR (r.created_at, r.id) < ($5, $6::uuid))
          ORDER BY r.created_at DESC, r.id DESC LIMIT 21`, [project, branch, sha, status, before, cursor]);
        const nextCursor = rows.length > 20 ? rows[19].id : null;
        return { runs: rows.slice(0, 20).map(toRun), nextCursor };
      });
    },

    async get(reader: Reader, run: string): Promise<Run> {
      if ("tokenId" in reader) return asCI(pool, reader, client => submitted(client, reader, run));
      const { rows } = await pool.query<Summary>(
        `SELECT ${summary} FROM runs r WHERE ${granted} AND r.id = $2`, [reader.userId, run]);
      return toRun(found(rows[0]));
    },

    async cases(user: string, run: string): Promise<Schema["RunCases"]> {
      const { rows } = await pool.query<Schema["RunCases"]>(
        `SELECT manifest -> 'cases' AS cases FROM runs r WHERE ${granted} AND r.id = $2`, [user, run]);
      return found(rows[0]);
    },

    async artifact(user: string, run: string, digest: string) {
      const { rows } = await pool.query<{ projectId: string; bytes: number }>(`
        SELECT r.project_id AS "projectId", s.bytes FROM runs r
        JOIN artifact_refs a ON a.run_id = r.id AND a.project_id = r.project_id
        JOIN run_reservations s ON (s.run_id, s.project_id, s.digest) = (a.run_id, a.project_id, a.digest)
        WHERE ${granted} AND r.id = $2 AND a.digest = $3 AND r.state = 'queued'`, [user, run, digest]);
      return found(rows[0]);
    },
  };
}
