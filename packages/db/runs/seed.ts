import type { Pool } from "pg";
import fixture from "../../../fixtures/neutral/success.json" with { type: "json" };
import type { CI } from "./index.ts";

export async function seedHistory(pool: Pool, auth: CI): Promise<void> {
  // A failed capture needs a job but no synthetic receipt or disk object.
  const { id, mode, viewport } = fixture.cases[0];
  const manifest = {
    ...fixture, suite: "history-seed", git: { ...fixture.git, branch: "main" },
    cases: [{ id, mode, viewport, status: "failed", error: "Synthetic capture failure" }],
  };
  await pool.query(`
    WITH seeded AS (
      INSERT INTO runs (project_id, token_id, submission_key, created_at, state, manifest,
                        image_count, failed_captures, failed_scans, issues)
      SELECT $1, $2, 'history-seed-' || n, now() - n * interval '1 second', 'queued', $3, 0, 1, 0, 0
      FROM generate_series(1, 10000) n
      ON CONFLICT (project_id, submission_key) DO NOTHING RETURNING id
    )
    INSERT INTO run_jobs (run_id, case_index) SELECT id, 0 FROM seeded`,
    [auth.projectId, auth.tokenId, manifest]);
}
