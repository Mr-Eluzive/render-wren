import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { on, once } from "node:events";
import { openAsBlob } from "node:fs";
import { mkdir, mkdtempDisposable, readFile, readdir, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, loadavg, release, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { Pool } from "pg";
import { digest, newSecret } from "../../apps/api/identity/secrets.ts";
import seed from "../../fixtures/neutral/success.json" with { type: "json" };
import { migrate } from "../../packages/db/identity/index.ts";
import { migrateRuns } from "../../packages/db/runs/index.ts";
import { seedHistory } from "../../packages/db/runs/seed.ts";
import type { components } from "../../packages/sdk/generated.ts";
import { evidence, screenshot } from "../storage/fixtures.ts";
import type { ApiCounters } from "./ingest-api.ts";

type Schema = components["schemas"];
const writers = 4;
const readers = 20;
const perRun = 100;
const budgetMs = 300;
const budgetKiB = 256 * 1024;

async function setup(pool: Pool) {
  await migrate(pool);
  await migrateRuns(pool);
  const user = randomUUID();
  await pool.query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'unused')",
    [user, `${user}@example.test`]);
  const projects = await pool.query<{ project_id: string }>(`
    WITH added AS (
      INSERT INTO projects (name) SELECT $1::text || '-' || i FROM generate_series(1,100) i RETURNING id
    )
    INSERT INTO user_grants (project_id, user_id, role)
    SELECT id, $2, 'maintainer' FROM added RETURNING project_id`, [user, user]);
  assert.equal(projects.rowCount, 100);
  const projectId = projects.rows[0].project_id;
  const ci = newSecret();
  const personal = newSecret();
  const tokenId = randomUUID();
  await pool.query(`
    INSERT INTO credentials (id, user_id, project_id, name, secret_hash, expires_at) VALUES
      ($1, NULL, $2, 'writer', $3, now() + interval '1 hour'),
      (gen_random_uuid(), $4, NULL, 'reader', $5, now() + interval '1 hour')`,
  [tokenId, projectId, digest(ci), user, digest(personal)]);
  await seedHistory(pool, { projectId, tokenId });
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM runs WHERE project_id = $1", [projectId]);
  assert.equal(rows[0].n, 10_000);
  return { projectId, ci, personal };
}

async function fixtures(input: string) {
  // Linux can carry the parent's resident pages into a forked process's maxRSS.
  const data = [];
  for (let lane = 0; lane < writers; lane++) {
    const images = [];
    for (let i = 0; i < perRun; i++) {
      const png = screenshot(lane * perRun + i + 1);
      const path = join(input, `${lane}-${i}.png`);
      await writeFile(path, png);
      images.push({ image: evidence(png), body: await openAsBlob(path, { type: "image/png" }) });
    }
    const cases = images.map(({ image }, i) => ({ ...seed.cases[0], id: `case-${i}`, image }));
    const expected = cases.map(({ id, mode, viewport }) => JSON.stringify([id, mode, viewport]));
    const manifest = JSON.stringify({ ...seed, inventory: { complete: true, expected }, cases });
    data.push({ images, manifest });
  }
  return data;
}

async function load(pool: Pool, origin: string, auth: Awaited<ReturnType<typeof setup>>, data: Awaited<ReturnType<typeof fixtures>>) {
  const { projectId, ci, personal } = auth;
  const history = `${origin}/api/v1/projects/${projectId}/runs`;
  const authorization = `Bearer ${ci}`;
  const viewer = { authorization: `Bearer ${personal}` };
  const cpu = process.cpuUsage();
  const loop = performance.eventLoopUtilization();
  const uploads = await Promise.all(data.map(async ({ images, manifest }) => {
    const response = await fetch(history, {
      method: "POST", body: manifest, signal: AbortSignal.timeout(30_000),
      headers: { authorization, "content-type": "application/json", "idempotency-key": randomUUID() },
    });
    assert.equal(response.status, 201);
    const { id, missingDigests }: Schema["Submission"] = await response.json();
    assert.equal(missingDigests.length, perRun);
    assert.deepEqual(new Set(missingDigests), new Set(images.map(({ image }) => image.sha256)));
    return { id, url: `${origin}/api/v1/runs/${id}`, images };
  }));
  const ids = new Set(uploads.map(upload => upload.id));
  assert.equal(ids.size, writers);
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM runs WHERE project_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20", [projectId]);
  const expected = rows.map(row => row.id);
  assert.equal(expected.length, 20);
  assert.deepEqual(new Set(expected.slice(0, writers)), ids);

  const start = performance.now();
  let firstFinish = Infinity;
  const durations: number[] = [];
  const progressed = new Set<string>();
  const writes = uploads.map(async ({ url, images }) => {
    for (const { body, image } of images) {
      const response = await fetch(`${url}/artifacts/${image.sha256}`, {
        method: "PUT", headers: { authorization }, body, signal: AbortSignal.timeout(30_000),
      });
      assert.equal(response.status, 204);
    }
    const end = performance.now();
    firstFinish = Math.min(firstFinish, end);
    return end - start;
  });
  const reads = Array.from({ length: readers }, async () => {
    let completed = 0;
    while (firstFinish === Infinity) {
      const begin = performance.now();
      const response = await fetch(history, { headers: viewer, signal: AbortSignal.timeout(30_000) });
      assert.equal(response.status, 200);
      const { runs, nextCursor }: Schema["RunPage"] = await response.json();
      const end = performance.now();
      durations.push(end - begin);
      if (end < firstFinish) completed++;
      assert.ok(nextCursor);
      assert.deepEqual(runs.map(run => run.id), expected);
      assert.ok(runs.every(run => run.projectId === projectId));
      for (const run of runs.slice(0, writers)) {
        assert.equal(run.state, "uploading");
        assert.equal(run.branch, seed.git.branch);
        assert.equal(run.upload.total, perRun);
        assert.ok(run.upload.received >= 0 && run.upload.received <= perRun);
        if (run.upload.received > 0 && run.upload.received < perRun) progressed.add(run.id);
      }
    }
    return completed;
  });
  const [uploadMs, readCounts] = await Promise.all([Promise.all(writes), Promise.all(reads)]);
  const fullyOverlapped = readCounts.reduce((sum, n) => sum + n, 0);
  assert.ok(Math.min(...readCounts) > 0, "every reader must overlap all four uploads");
  assert.ok(fullyOverlapped >= 200, `only ${fullyOverlapped} reads finished during all four uploads`);
  assert.deepEqual(progressed, ids);
  await Promise.all(uploads.map(async ({ url, id }) => {
    const response = await fetch(`${url}/complete`, {
      method: "POST", headers: { authorization }, signal: AbortSignal.timeout(30_000),
    });
    assert.equal(response.status, 202);
    const run: Schema["Run"] = await response.json();
    assert.equal(run.id, id);
    assert.equal(run.state, "queued");
    assert.deepEqual(run.upload, { received: perRun, total: perRun });
    assert.deepEqual(run.progress, { completed: 0, total: perRun });
  }));
  const { user, system } = process.cpuUsage(cpu);
  const clientEventLoopUtilization = performance.eventLoopUtilization(loop).utilization;
  durations.sort((a, b) => a - b);
  return {
    ids: [...ids], uploadMs, fullyOverlapped, requests: durations.length,
    p95Ms: durations[Math.ceil(durations.length * 0.95) - 1],
    clientCpuMs: (user + system) / 1000, clientEventLoopUtilization,
  };
}

async function exercise(pool: Pool) {
  const auth = await setup(pool);
  await using input = await mkdtempDisposable(join(tmpdir(), "wren-screenshots-"));
  const data = await fixtures(input.path);
  const images = data.flatMap(({ images }) => images.map(({ image }) => image));
  assert.equal(new Set(images.map(image => image.sha256)).size, writers * perRun);

  async function batch() {
    await using root = await mkdtempDisposable(join(tmpdir(), "wren-ingest-"));
    const api = fork(new URL("ingest-api.ts", import.meta.url), { cwd: root.path });
    const exited = once(api, "exit");
    const messages = on(api, "message", { close: ["exit"], signal: AbortSignal.timeout(180_000) });
    try {
      const ready = await messages.next();
      assert.ok(!ready.done, "API exited before listening");
      const { ids, ...result } = await load(pool, ready.value[0], auth, data);
      api.send("finish");
      const measured = await messages.next();
      assert.ok(!measured.done, "API exited before reporting counters");
      const counters: ApiCounters = measured.value[0];
      assert.equal((await exited)[0], 0);
      const sealed = await pool.query(`
        SELECT FROM runs r WHERE id = ANY($1) AND state = 'queued'
          AND (SELECT count(*) FROM run_jobs WHERE run_id = r.id) = $2
          AND (SELECT count(*) FROM run_receipts WHERE run_id = r.id) = $2
          AND (SELECT count(*) FROM artifact_refs WHERE run_id = r.id) = $2`, [ids, perRun]);
      assert.equal(sealed.rowCount, writers);
      const output = join(root.path, auth.projectId);
      assert.equal((await readdir(output)).length, images.length);
      for (const image of images) {
        assert.deepEqual(evidence(await readFile(join(output, image.sha256))), image);
      }
      return { ...result, api: counters, sealedRuns: sealed.rowCount, verifiedFiles: images.length };
    } finally {
      if (api.exitCode === null && api.signalCode === null) api.kill();
      await exited;
    }
  }

  const loadAverage = loadavg();
  const warmup = await batch();
  const samples = [];
  for (let i = 0; i < 5; i++) samples.push(await batch());
  const p95 = samples.map(sample => sample.p95Ms).sort((a, b) => a - b);
  const growth = samples.map(sample => sample.api.growthKiB).sort((a, b) => a - b);
  const report = {
    commit: process.env.COMMIT, image: process.env.MIRROR, node: process.version,
    os: `${process.platform} ${release()} ${process.arch}`, cpu: cpus()[0].model,
    parallelism: availableParallelism(), memory: totalmem(), memoryLimit: process.constrainedMemory(), loadAverage,
    postgres: (await pool.query("SHOW server_version")).rows[0].server_version,
    baseline: "No live history endpoint before Phase 04.",
    scope: "Loopback GET first page through JSON decode. Readers start requests until the first of four uploads finishes. Includes in-flight reads. One personal token.",
    memoryScope: "Fresh API process and private disk root per batch. Process maxRSS less RSS at listen. Client and PostgreSQL excluded.",
    projects: 100, priorRuns: 10_000, writers, readers, perRun, dimensions: "1280x720",
    bytesPerBatch: images.reduce((sum, image) => sum + image.bytes, 0),
    warmup, samples, failures: 0, medianP95Ms: p95[2], rangeP95Ms: [p95[0], p95[4]], budgetMs,
    medianKiB: growth[2], rangeKiB: [growth[0], growth[4]], budgetKiB,
  };
  await mkdir("evidence", { recursive: true });
  await writeFile("evidence/ingest-perf.json", JSON.stringify(report, null, 2));
  console.log("Mixed upload and history", { p95Ms: p95, medianP95Ms: p95[2], growthKiB: growth, budgetMs, budgetKiB });
  assert.ok(p95[2] <= budgetMs, "median history p95 exceeded 300 ms");
  assert.ok(growth[4] <= budgetKiB, "API peak growth exceeded 256 MiB");
}

const url = URL.parse(process.env.DATABASE_URL ?? "");
assert.ok(url && url.protocol === "postgres:" && url.hostname === "127.0.0.1" &&
  url.pathname === "/renderwren_test" && !url.search && !url.hash, "Disposable local test database required");
const pool = new Pool({ connectionString: url.href });
try {
  await exercise(pool);
} finally {
  await pool.end();
}
