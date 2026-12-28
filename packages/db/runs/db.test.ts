import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import fixture from "../../../fixtures/neutral/success.json" with { type: "json" };
import { validateManifest } from "../../contracts/manifest.ts";
import type { ManifestV1 } from "../../sdk/index.ts";
import { migrate } from "../identity/index.ts";
import { migrateRuns, runs, type CI } from "./index.ts";
import { seedHistory } from "./seed.ts";

const hidden = { status: 404, code: "NOT_FOUND" };
const invalid = { status: 401, code: "UNAUTHORIZED" };
const sample = fixture as ManifestV1;
const capture = sample.cases[0];
assert.ok(capture.status === "captured");
const { image } = capture;
const digest = image.sha256;
const other = "a".repeat(64);

function manifest(cases: ManifestV1["cases"]): ManifestV1 {
  const expected = cases.map(({ id, mode, viewport }) => JSON.stringify([id, mode, viewport]));
  const value = { ...sample, inventory: { complete: true, expected }, cases };
  assert.equal(validateManifest(value), null);
  return value;
}

test("run ingestion on disposable PostgreSQL", async t => {
  const url = URL.parse(process.env.DATABASE_URL ?? "");
  const loopback = ["127.0.0.1", "localhost", "[::1]"];
  assert.ok(url && ["postgres:", "postgresql:"].includes(url.protocol)
    && loopback.includes(url.hostname) && url.pathname === "/renderwren_test" && !url.search && !url.hash,
  "DATABASE_URL must point to a disposable loopback renderwren_test database");
  const pool = new Pool({ connectionString: url.href });
  t.after(() => pool.end());
  const client = await pool.connect();
  try {
    assert.ok(loopback.includes(client.host) || client.host === "::1");
    assert.equal((await client.query("SELECT current_database() AS db")).rows[0].db, "renderwren_test");
  } finally {
    client.release();
  }
  await migrate(pool);
  await Promise.all([migrateRuns(pool), migrateRuns(pool)]);
  const db = runs(pool);
  const userId = randomUUID();
  await pool.query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'unused')",
    [userId, `${userId}@example.test`]);

  async function token(projectId: string): Promise<CI> {
    const tokenId = randomUUID();
    await pool.query(`
      INSERT INTO credentials (id, project_id, name, secret_hash, expires_at)
      VALUES ($1, $2, 'test', gen_random_uuid(), now() + interval '1 hour')`, [tokenId, projectId]);
    return { tokenId, projectId };
  }
  async function project() {
    const id = randomUUID();
    await pool.query("INSERT INTO projects (id, name) VALUES ($1, $2)", [id, id]);
    await pool.query("INSERT INTO user_grants VALUES ($1, $2, 'maintainer')", [id, userId]);
    return token(id);
  }
  async function counts(run: string) {
    return (await pool.query(`
      SELECT (SELECT count(*)::int FROM run_receipts WHERE run_id = $1) AS receipts,
             (SELECT count(*)::int FROM artifact_refs WHERE run_id = $1) AS refs,
             (SELECT count(*)::int FROM run_jobs WHERE run_id = $1) AS jobs`, [run])).rows[0];
  }

  await t.test("concurrent submissions resume the same payload and isolate project and credential", async () => {
    const ci = await project();
    const peer = await token(ci.projectId);
    const foreign = await project();
    const submit = (auth: CI, value = sample) => db.submit(auth, auth.projectId, "build", value);
    const [a, b] = await Promise.all([submit(ci), submit(ci)]);
    assert.notEqual(a.created, b.created);
    assert.deepEqual(a.submission, b.submission);
    const { id } = a.submission;
    assert.deepEqual(a.submission, { id, reviewUrl: `/runs/${id}`, missingDigests: [digest] });
    await migrateRuns(pool);
    const { cases, ...rest } = sample;
    assert.deepEqual(await submit(ci, { cases, ...rest }), { created: false, submission: a.submission });
    await assert.rejects(submit(ci, { ...sample, suite: "different" }),
      { status: 409, code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(submit(peer), hidden);
    await assert.rejects(db.submit(foreign, ci.projectId, "build", sample), hidden);
    assert.notEqual((await submit(foreign)).submission.id, id);
    for (const actor of [peer, foreign]) {
      await assert.rejects(db.get(actor, id), hidden);
      await assert.rejects(db.reservation(actor, id, digest), hidden);
      await assert.rejects(db.receipt(actor, id, digest), hidden);
      await assert.rejects(db.complete(actor, id), hidden);
    }
    await assert.rejects(db.reservation(ci, id, other), hidden);
    await assert.rejects(db.receipt(ci, id, other), hidden);
    await assert.rejects(pool.query(`
      INSERT INTO run_reservations (run_id, project_id, digest, bytes, position) VALUES ($1,$2,$3,68,1)`,
      [id, foreign.projectId, digest]), { code: "23503" });
    await assert.rejects(pool.query("INSERT INTO run_receipts VALUES ($1,$2,$3)", [id, ci.projectId, other]),
      { code: "23503" });
    await assert.rejects(pool.query("INSERT INTO artifact_refs VALUES ($1,$2,$3)", [id, ci.projectId, digest]),
      { code: "23503" });
    await db.receipt(ci, id, digest);
    await assert.rejects(pool.query("INSERT INTO artifact_refs VALUES ($1,$2,$3)", [id, foreign.projectId, digest]),
      { code: "23503" });
  });

  await t.test("retries preserve order, seal once, and queue every case including failures and large keys", async () => {
    const ci = await project();
    const label = (base: number) => Array.from({ length: 256 }, (_, n) => String.fromCodePoint(base + n)).join("");
    const issue = { rule: "contrast", target: ["button"], impact: null, help: "Check contrast" };
    const value = manifest([
      { ...capture, id: label(0x10000), mode: label(0x20000), viewport: label(0x30000),
        scan: { status: "ok", issues: [issue], incomplete: [issue] } },
      { ...capture, id: "another", scan: { status: "failed", error: "timeout" } },
      { ...capture, id: "last", image: { ...image, sha256: other } },
      { id: "failed", mode: "light", viewport: "wide", status: "failed", error: "No capture" },
    ]);
    const submit = () => db.submit(ci, ci.projectId, "upload", value);
    const { submission: { id, missingDigests } } = await submit();
    assert.deepEqual(missingDigests, [digest, other]);
    assert.deepEqual(await db.cases(userId, id), { cases: value.cases });
    assert.deepEqual(await db.reservation(ci, id, digest), image);
    assert.deepEqual(await db.complete(ci, id), { missingDigests });
    await Promise.all([db.receipt(ci, id, digest), db.receipt(ci, id, digest)]);
    assert.deepEqual((await submit()).submission.missingDigests, [other]);
    await assert.rejects(db.artifact(userId, id, digest), hidden);
    const pending = await db.get(ci, id);
    assert.equal(pending.state, "uploading");
    assert.equal(pending.failedCaptures, 1);
    assert.equal(pending.failedScans, 1);
    assert.deepEqual(pending.upload, { received: 1, total: 2 });
    assert.deepEqual(pending.progress, { completed: 0, total: 4 });
    assert.deepEqual(pending.counts, { added: 0, changed: 0, removed: 0, issues: 1 });
    const race = () => Promise.all([db.complete(ci, id), db.complete(ci, id)]);
    assert.deepEqual(await race(), [{ missingDigests: [other] }, { missingDigests: [other] }]);
    assert.deepEqual(await counts(id), { receipts: 1, refs: 0, jobs: 0 });
    await db.receipt(ci, id, other);
    const queued = { ...pending, state: "queued", upload: { received: 2, total: 2 } };
    assert.deepEqual(await race(), [{ run: queued }, { run: queued }]);
    assert.deepEqual(await db.get({ userId }, id), queued);
    assert.deepEqual(await db.artifact(userId, id, digest), { projectId: ci.projectId, bytes: image.bytes });
    assert.deepEqual(await db.reservation(ci, id, digest), image);
    await db.receipt(ci, id, digest);
    assert.deepEqual((await submit()).submission.missingDigests, []);
    assert.deepEqual(await db.complete(ci, id), { run: queued });
    assert.deepEqual(await counts(id), { receipts: 2, refs: 2, jobs: 4 });
    const next = await db.submit(ci, ci.projectId, "separate", value);
    assert.deepEqual(next.submission.missingDigests, [digest, other]);
    await assert.rejects(db.artifact(userId, next.submission.id, digest), hidden);
  });

  await t.test("all failed captures queue without PNGs", async () => {
    const ci = await project();
    const value = manifest([{ id: "error", mode: "light", viewport: "wide", status: "failed", error: "timeout" }]);
    const { submission: { id, missingDigests } } = await db.submit(ci, ci.projectId, "no-images", value);
    assert.deepEqual(missingDigests, []);
    const result = await db.complete(ci, id);
    assert.ok("run" in result);
    assert.equal(result.run.state, "queued");
    assert.deepEqual(result.run.upload, { received: 0, total: 0 });
    assert.deepEqual(await counts(id), { receipts: 0, refs: 0, jobs: 1 });
  });

  await t.test("a failed job insert rolls back every reference and leaves completion retryable", async () => {
    const ci = await project();
    const { submission: { id } } = await db.submit(ci, ci.projectId, "rollback", sample);
    await db.receipt(ci, id, digest);
    await pool.query("INSERT INTO run_jobs VALUES ($1, 0)", [id]);
    await assert.rejects(db.complete(ci, id), { code: "23505" });
    assert.equal((await db.get(ci, id)).state, "uploading");
    assert.deepEqual(await counts(id), { receipts: 1, refs: 0, jobs: 1 });
    await pool.query("DELETE FROM run_jobs WHERE run_id = $1", [id]);
    await db.complete(ci, id);
    assert.deepEqual(await counts(id), { receipts: 1, refs: 1, jobs: 1 });
  });

  await t.test("quota counts distinct digests, rejects invalid PostgreSQL text and leaves no reservation", async () => {
    const ci = await project();
    const images = Array.from({ length: 17 }, (_, n) => ({
      ...capture, id: `image-${n}`, image: { ...image, sha256: n.toString(16).padStart(64, "0"), bytes: 33554432 },
    }));
    const submit = (value: ManifestV1) => db.submit(ci, ci.projectId, "limit", value);
    await assert.rejects(submit(manifest(images)), { status: 413, code: "UPLOAD_QUOTA" });
    for (const suite of ["bad\0", "\ud800", "\udfff"]) {
      await assert.rejects(submit({ ...sample, suite }), { status: 422, code: "INVALID_MANIFEST" });
    }
    assert.deepEqual(await db.list(userId, ci.projectId, {}), { runs: [], nextCursor: null });
    images[16].image = images[0].image;
    assert.equal((await submit(manifest(images))).submission.missingDigests.length, 16);
  });

  await t.test("revocation between reservation and receipt blocks stale CI without erasing history", async () => {
    const ci = await project();
    const { submission: { id } } = await db.submit(ci, ci.projectId, "revoked", sample);
    await db.reservation(ci, id, digest);
    await pool.query("UPDATE credentials SET expires_at = now() WHERE id = $1", [ci.tokenId]);
    await assert.rejects(db.receipt(ci, id, digest), invalid);
    await pool.query("DELETE FROM credentials WHERE id = $1", [ci.tokenId]);
    await assert.rejects(db.submit(ci, ci.projectId, "revoked", sample), invalid);
    await assert.rejects(db.reservation(ci, id, digest), invalid);
    await assert.rejects(db.receipt(ci, id, digest), invalid);
    await assert.rejects(db.get(ci, id), invalid);
    await assert.rejects(db.complete(ci, id), invalid);
    assert.deepEqual((await db.get({ userId }, id)).upload, { received: 0, total: 1 });
  });

  await t.test("team membership grants every read and removal hides saved links immediately", async () => {
    const ci = await project();
    const { submission: { id } } = await db.submit(ci, ci.projectId, "team", sample);
    await db.receipt(ci, id, digest);
    await db.complete(ci, id);
    const viewer = randomUUID(), team = randomUUID();
    await pool.query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'unused')",
      [viewer, `${viewer}@example.test`]);
    await pool.query("INSERT INTO teams (id, name) VALUES ($1, $2)", [team, team]);
    await pool.query("INSERT INTO team_grants VALUES ($1, $2, 'viewer')", [ci.projectId, team]);
    await pool.query("INSERT INTO team_members VALUES ($1, $2)", [team, viewer]);
    const { runs: page } = await db.list(viewer, ci.projectId, {});
    assert.equal(page.length, 1);
    assert.deepEqual(page[0], await db.get({ userId: viewer }, id));
    assert.deepEqual(await db.cases(viewer, id), { cases: sample.cases });
    assert.equal((await db.artifact(viewer, id, digest)).bytes, image.bytes);
    await assert.rejects(db.artifact(viewer, id, other), hidden);
    await pool.query("DELETE FROM team_members WHERE team_id = $1", [team]);
    await assert.rejects(db.list(viewer, ci.projectId, {}), hidden);
    await assert.rejects(db.get({ userId: viewer }, id), hidden);
    await assert.rejects(db.cases(viewer, id), hidden);
    await assert.rejects(db.artifact(viewer, id, digest), hidden);
  });

  await t.test("history filters precede keyset pagination including timestamp ties and concurrent inserts", async () => {
    const ci = await project();
    const { projectId } = ci;
    await seedHistory(pool, ci);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM runs WHERE project_id = $1", [projectId])).rows[0].n, 10000);
    const value = { ...sample, git: { ...sample.git, branch: "feature/é🌐'_%", sha: "ab".repeat(32) } };
    const ids = await Promise.all(Array.from({ length: 22 }, async (_, i) =>
      (await db.submit(ci, projectId, `page-${i}`, value)).submission.id));
    await pool.query("UPDATE runs SET created_at = now() WHERE id = ANY($1::uuid[])", [ids]);
    const filter = { branch: value.git.branch, sha: "aba", status: "uploading" };
    const list = (query: Parameters<typeof db.list>[2]) => db.list(userId, projectId, query);
    const first = await list(filter);
    assert.ok(first.nextCursor);
    assert.equal(first.runs.length, 20);
    await db.submit(ci, projectId, "new", value);
    const last = await list({ ...filter, cursor: first.nextCursor });
    assert.equal(last.nextCursor, null);
    assert.deepEqual([...first.runs, ...last.runs].map(row => row.id), ids.sort().reverse());
    assert.equal((await list({ branch: "feature/" })).runs.length, 0);
    assert.equal((await list({ ...filter, sha: "ba" })).runs.length, 0);
    assert.equal((await list({ ...filter, status: "queued" })).runs.length, 0);
    const seeded = await list({ branch: "main" });
    assert.equal(seeded.runs.length, 20);
    assert.ok(seeded.runs.every((row, i) => row.branch === "main" && (!i || row.createdAt < seeded.runs[i - 1].createdAt)));
    for (const cursor of ["bad", "", randomUUID()]) await assert.rejects(list({ cursor }), { status: 400 });
  });
});
