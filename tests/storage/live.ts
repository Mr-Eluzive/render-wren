import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { diskStore, recoverStaging } from "../../packages/storage/index.ts";
import { evidence, screenshot } from "./fixtures.ts";

const project = "3486004d-ee12-47e1-a017-d9e87c3be622";
const image = screenshot(1);
const expected = evidence(image);
const digest = expected.sha256;
const partial = 65536;

async function* pauseAfterWrite() {
  yield image.subarray(0, partial);
  process.send!("staged");
  await once(process, "message");
}

async function interrupt(root: string) {
  const child = fork(import.meta.filename, ["pause"], { cwd: root, timeout: 15000 });
  const exit = once(child, "exit");
  try {
    const [state] = await Promise.race([once(child, "message"), exit]);
    assert.equal(state, "staged");
    const dir = join(root, project);
    const entries = await readdir(dir);
    assert.equal(entries.length, 1);
    assert.match(entries[0], /^\.stage-/);
    assert.equal((await stat(join(dir, entries[0]))).size, partial);
    await assert.rejects(buffer(diskStore(root).open(project, digest)), { code: "NOT_FOUND" });
  } finally {
    child.kill("SIGKILL");
    await exit;
  }
  assert.deepEqual(await exit, [null, "SIGKILL"]);
  console.log("Killed writer after 65536 staged bytes. Published key returned NOT_FOUND.");
}

async function run(root: string) {
  await interrupt(root);
  const store = diskStore(root);
  await assert.rejects(buffer(store.open(project, digest)), { code: "NOT_FOUND" });
  const retry = fork(import.meta.filename, ["retry"], { cwd: root, timeout: 15000 });
  assert.deepEqual(await once(retry, "exit"), [0, null]);
  const dir = join(root, project);
  assert.deepEqual(await readdir(dir), [digest]);
  const recovered = await buffer(store.open(project, digest));
  assert.ok(recovered.equals(image));
  assert.deepEqual(evidence(await readFile(join(dir, digest))), expected);
  console.log("Restart removed one stale file. Retry matched source bytes and SHA-256.", digest);

  const damaged = Buffer.from(image);
  damaged[0] ^= 1;
  await writeFile(join(dir, digest), damaged);
  await assert.rejects(store.putVerified(project, expected, Readable.from([image])), { code: "CORRUPT" });
  assert.ok((await readFile(join(dir, digest))).equals(damaged));
  assert.deepEqual(await readdir(dir), [digest]);
  console.log("Negative control: adoption rejected modified bytes with CORRUPT and preserved the file.");
  await mkdir("evidence", { recursive: true });
  await writeFile("evidence/storage.json", JSON.stringify({
    commit: process.env.COMMIT, node: process.version, command: "node tests/storage/live.ts",
    killedAfterBytes: partial, beforeAndAfterKill: "NOT_FOUND", recoveredStages: 1,
    retrieved: evidence(recovered), modifiedReplay: "CORRUPT",
  }, null, 2));
}

if (process.send) {
  assert.match(basename(process.cwd()), /^wren-restart-[a-zA-Z0-9]{6}$/);
  const store = diskStore(".");
  if (process.argv[2] === "pause") {
    await store.putVerified(project, expected, pauseAfterWrite());
  } else {
    assert.equal(process.argv[2], "retry");
    assert.equal(await recoverStaging("."), 1);
    assert.equal(await recoverStaging("."), 0);
    await store.putVerified(project, expected, Readable.from([image]));
  }
} else {
  const root = await mkdtemp(join(tmpdir(), "wren-restart-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
