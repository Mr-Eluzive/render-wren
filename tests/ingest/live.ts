import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Pool } from "pg";
import { createServer } from "../../apps/api/identity/server.ts";
import example from "../../fixtures/neutral/success.json" with { type: "json" };
import { createClient, type components } from "../../packages/sdk/index.ts";
import { diskStore } from "../../packages/storage/index.ts";
import { evidence, screenshot } from "../storage/fixtures.ts";
import { issue, manifest } from "./fixtures.ts";

type Client = ReturnType<typeof createClient>;
type Submission = components["schemas"]["Submission"];

async function curl(url: string, token: string, status: number, ...args: string[]) {
  const command = promisify(execFile)("curl", [
    "-q", "--silent", "--show-error", "--noproxy", "*", "--max-time", "10",
    "--write-out", "\n%{http_code}", "-H", "@-", ...args, url,
  ]);
  command.child.stdin!.end(`Authorization: Bearer ${token}\n`);
  const { stdout } = await command;
  assert.equal(Number(stdout.slice(-3)), status, `${new URL(url).pathname} ${stdout.slice(0, 250)}`);
  return stdout.length > 4 ? JSON.parse(stdout.slice(0, -4)) : null;
}

async function counts(pool: Pool, id: string) {
  const { rows } = await pool.query(`
    SELECT (SELECT count(*)::int FROM runs WHERE id = $1) AS runs,
      (SELECT count(*)::int FROM run_receipts WHERE run_id = $1) AS receipts,
      (SELECT count(*)::int FROM run_jobs WHERE run_id = $1) AS jobs,
      (SELECT count(*)::int FROM artifact_refs WHERE run_id = $1) AS refs`, [id]);
  return rows[0];
}

async function interruptSeal(pool: Pool, url: string, token: string) {
  await pool.query(`
    CREATE FUNCTION fail_seal() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'injected completion failure'; END; $$;
    CREATE TRIGGER interrupt_completion AFTER INSERT ON run_jobs FOR EACH ROW EXECUTE FUNCTION fail_seal()`);
  try {
    const problem = await curl(url, token, 500, "-X", "POST");
    assert.equal(problem.code, "INTERNAL_ERROR");
    assert.ok(!JSON.stringify(problem).includes("injected"));
  } finally {
    await pool.query("DROP TRIGGER interrupt_completion ON run_jobs; DROP FUNCTION fail_seal()");
  }
}

export async function verifyIngest(pool: Pool, origin: string, admin: Client, viewer: Client,
  project: string, other: string, root: string) {
  const work = await mkdtemp(join(tmpdir(), "wren-upload-"));
  const transcript: string[] = [];
  function record(message: string) {
    transcript.push(message);
    console.log(message);
  }
  try {
    const { secret } = await issue(admin, project, "Neutral");
    const second = await issue(admin, project, "Independent");
    const api = `${origin}/api/v1`;
    const url = `${api}/projects/${project}/runs`;
    const first = screenshot(12);
    const last = screenshot(13);
    const digest = evidence(first).sha256;
    const otherDigest = evidence(last).sha256;
    const body = manifest([first, last], ["Button", "Dialog"], "feature/upload");
    const file = join(work, "run.json");
    await writeFile(file, JSON.stringify(body));
    const key = `Idempotency-Key: ${randomUUID()}`;
    const post = ["-H", key, "--json", `@${file}`];
    const invalid = await curl(url, secret, 422, "-H", key, "--json", "@fixtures/neutral/duplicate-key.json");
    assert.equal(invalid.code, "DUPLICATE_KEY");
    const created: Submission = await curl(url, secret, 201, ...post);
    const r = created.id;
    assert.equal(created.reviewUrl, `/runs/${r}`);
    assert.deepEqual([...created.missingDigests].sort(), [digest, otherDigest].sort());
    const run = `${api}/runs/${r}`;
    const png = `${run}/artifacts/${digest}`;
    const complete = `${run}/complete`;
    const put = ["-X", "PUT", "-H", "Content-Type: image/png", "--data-binary"];
    const imagePath = join(work, "capture.png");
    const ci = createClient(origin, secret);
    assert.equal((await ci.GET("/api/v1/runs/{r}", { params: { path: { r } } })).data?.state, "uploading");
    await curl(`${api}/projects/${other}/runs`, secret, 404, ...post);
    await curl(run, second.secret, 404);
    await curl(complete, second.secret, 404, "-X", "POST");
    assert.equal((await fetch(png)).status, 401);
    for (const resource of [png, url, `${run}/cases`]) {
      const response = await fetch(resource, { headers: { authorization: `Bearer ${secret}` } });
      assert.ok([401, 403, 404].includes(response.status));
    }
    const conflict = await curl(url, secret, 409, "-H", key, "--json", JSON.stringify({ ...body, suite: "Other" }));
    assert.equal(conflict.code, "IDEMPOTENCY_CONFLICT");
    const quota = manifest(Array(17).fill(first), Array.from({ length: 17 }, (_, i) => `item-${i}`));
    for (const [i, c] of quota.cases.entries()) {
      assert.ok(c.status === "captured");
      c.image.bytes = 33_554_432;
      c.image.sha256 = i.toString(16).padStart(64, "0");
    }
    const large = await curl(url, secret, 413, "-H", `Idempotency-Key: ${randomUUID()}`, "--json", JSON.stringify(quota));
    assert.equal(large.code, "UPLOAD_QUOTA");
    record("curl submitted two cases. Conflicting replay, quota overflow, foreign project and second CI token rejected.");

    await writeFile(imagePath, first.subarray(0, 65536));
    await assert.rejects(curl(png, secret, 204, "--max-time", "1", "-H", `Content-Length: ${first.length}`,
      ...put, `@${imagePath}`), { code: 28 });
    assert.deepEqual(await counts(pool, r), { runs: 1, receipts: 0, jobs: 0, refs: 0 });
    const wrong = Buffer.from(first);
    wrong[wrong.length - 1] ^= 1;
    await writeFile(imagePath, wrong);
    await curl(png, secret, 422, ...put, `@${imagePath}`);
    await writeFile(imagePath, first);
    await curl(`${run}/artifacts/${"b".repeat(64)}`, secret, 404, ...put, `@${imagePath}`);
    await curl(png, secret, 204, ...put, `@${imagePath}`);
    await curl(png, secret, 204, ...put, `@${imagePath}`);
    const resumed = await curl(url, secret, 200, ...post);
    assert.deepEqual(resumed, { id: r, reviewUrl: created.reviewUrl, missingDigests: [otherDigest] });
    const missing = await Promise.all([1, 2].map(() => curl(complete, secret, 409, "-X", "POST")));
    for (const error of missing) assert.deepEqual(error.missingDigests, [otherDigest]);
    assert.deepEqual(await counts(pool, r), { runs: 1, receipts: 1, jobs: 0, refs: 0 });
    record("curl disconnected after 64 KiB. Replay returned the same run with one missing PNG. Both premature completions returned 409.");

    const disk = diskStore(root);
    const interrupted = createServer(pool, {
      ...disk, async putVerified(...args) {
        await disk.putVerified(...args);
        throw new Error("interrupted before receipt");
      },
    });
    await writeFile(imagePath, last);
    try {
      const base = await interrupted.listen({ host: "127.0.0.1", port: 0 });
      await curl(`${base}/api/v1/runs/${r}/artifacts/${otherDigest}`, secret, 500, ...put, `@${imagePath}`);
    } finally {
      await interrupted.close();
    }
    assert.ok((await readFile(join(root, project, otherDigest))).equals(last));
    assert.deepEqual((await curl(url, secret, 200, ...post)).missingDigests, [otherDigest]);
    const read = () => viewer.GET("/api/v1/runs/{r}/artifacts/{digest}", {
      params: { path: { r, digest } }, parseAs: "arrayBuffer",
    });
    assert.equal((await read()).response.status, 404);
    await curl(`${run}/artifacts/${otherDigest}`, secret, 204, ...put, `@${imagePath}`);
    await interruptSeal(pool, complete, secret);
    assert.deepEqual(await counts(pool, r), { runs: 1, receipts: 2, jobs: 0, refs: 0 });
    assert.equal((await curl(run, secret, 200)).state, "uploading");
    const sealed = await Promise.all([1, 2].map(() => curl(complete, secret, 202, "-X", "POST")));
    assert.deepEqual(sealed[0], sealed[1]);
    assert.equal(sealed[0].state, "queued");
    assert.deepEqual(await counts(pool, r), { runs: 1, receipts: 2, jobs: 2, refs: 2 });
    assert.deepEqual((await curl(url, secret, 200, ...post)).missingDigests, []);
    record("Retry adopted verified orphan. Failed seal rolled back. Two concurrent completions returned 202. SQL found one run, two references and two jobs.");

    const response = await read();
    assert.equal(response.response.status, 200);
    assert.match(response.response.headers.get("cache-control") ?? "", /no-store/);
    assert.ok(response.data && Buffer.from(response.data).equals(first));
    const status = await ci.GET("/api/v1/runs/{r}", { params: { path: { r } } });
    const etag = status.response.headers.get("etag");
    assert.ok(etag && status.response.headers.get("retry-after"));
    await curl(run, secret, 304, "-H", `If-None-Match: ${etag}`);
    record("Personal token retrieved byte-identical no-store PNG. Conditional CI poll returned 304.");
    const examplePath = "fixtures/neutral/success";
    const neutral: Submission = await curl(url, secret, 201, "-H", `Idempotency-Key: ${randomUUID()}`,
      "--json", `@${examplePath}.json`);
    const neutralUrl = `${api}/runs/${neutral.id}`;
    const tiny = example.cases[0].image.sha256;
    await curl(`${neutralUrl}/artifacts/${tiny}`, secret, 413, "-H", "Transfer-Encoding: chunked",
      ...put, `@${file}`);
    assert.deepEqual(await counts(pool, neutral.id), { runs: 1, receipts: 0, jobs: 0, refs: 0 });
    await curl(`${neutralUrl}/artifacts/${tiny}`, secret, 204, ...put, `@${examplePath}.png`);
    await curl(`${neutralUrl}/complete`, secret, 202, "-X", "POST");
    const current = await viewer.GET("/api/v1/runs/{r}", { params: { path: { r: neutral.id } } });
    assert.deepEqual(current.data, await curl(neutralUrl, secret, 200));
    const history = await viewer.GET("/api/v1/projects/{p}/runs", {
      params: { path: { p: project.toUpperCase() } },
    });
    assert.equal(history.response.status, 200);
    assert.equal(history.data?.runs[0].id, neutral.id);
    const foreign = await viewer.GET("/api/v1/runs/{r}/artifacts/{digest}", {
      params: { path: { r: neutral.id, digest } }, parseAs: "arrayBuffer",
    });
    assert.equal(foreign.response.status, 404);
    await curl(`${neutralUrl}/artifacts/${tiny}`, secret, 401);
    await curl(`${neutralUrl}/cases`, secret, 401);
    await curl(`${neutralUrl}/artifacts/${tiny}`, second.secret, 404, ...put, `@${examplePath}.png`);
    const revoked = await admin.DELETE("/api/v1/projects/{p}/tokens/{id}", {
      params: { path: { p: project, id: second.token.id } },
    });
    assert.equal(revoked.response.status, 204);
    await curl(run, second.secret, 401);
    record("Neutral fixture published with curl. SDK and curl matched, and a PNG from a different run returned 404.");
    return async () => {
      assert.equal((await read()).response.status, 404);
      assert.equal((await viewer.GET("/api/v1/runs/{r}", { params: { path: { r } } })).response.status, 404);
      record("Removing the team grant denied the saved run and PNG on the same personal token.");
      await writeFile("evidence/ingest.json", JSON.stringify({ commit: process.env.COMMIT, transcript }, null, 2));
    };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
