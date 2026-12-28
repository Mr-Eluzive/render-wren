import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { test, type TestContext } from "node:test";
import { diskStore, recoverStaging } from "../../packages/storage/index.ts";
import { evidence, png } from "./fixtures.ts";

const image = png(1, 1, Buffer.alloc(4));
const expected = evidence(image);
const digest = expected.sha256;

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "wren-disk-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = diskStore(root);
  const project = randomUUID();
  const dir = join(root, project);
  const publish = () => store.putVerified(project, expected, Readable.from([image]));
  return { root, store, project, dir, file: join(dir, digest), publish };
}

test("replays preserve the published inode and refuse to adopt corrupt bytes", async t => {
  const { dir, file, publish } = await setup(t);
  await publish();
  const original = await stat(file);
  assert.equal(original.mode & 0o777, 0o600);
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  await publish();
  assert.equal((await stat(file)).ino, original.ino);
  const corrupt = Buffer.alloc(image.length);
  await writeFile(file, corrupt);
  await assert.rejects(publish(), { code: "CORRUPT" });
  assert.deepEqual(await readFile(file), corrupt);
  assert.deepEqual(await readdir(dir), [digest]);
});

test("a failed producer leaves no staging file", async t => {
  const { dir, project, store } = await setup(t);
  async function* interrupted() {
    yield image;
    throw new Error("disconnected");
  }
  await assert.rejects(store.putVerified(project, expected, interrupted()), /disconnected/);
  assert.deepEqual(await readdir(dir), []);
});

test("recovery removes a second staging link and preserves unrelated files", async t => {
  const { root, dir, file, publish } = await setup(t);
  await publish();
  await link(file, join(dir, `.stage-${randomUUID()}`));
  await writeFile(join(dir, ".stage-unrelated"), "keep");
  assert.equal(await recoverStaging(root), 1);
  assert.equal(await recoverStaging(root), 0);
  assert.deepEqual((await readdir(dir)).sort(), [".stage-unrelated", digest]);
  assert.deepEqual(await readFile(file), image);
});

test("project and object symlinks cannot redirect reads, writes, deletion or cleanup", async t => {
  for (const kind of ["project", "object"]) {
    const { root, dir, file, project, publish, store } = await setup(t);
    const target = join(root, "unrelated");
    await mkdir(target);
    await writeFile(join(target, digest), image);
    const stage = join(target, `.stage-${randomUUID()}`);
    await writeFile(stage, "keep");
    if (kind === "project") await symlink(target, dir);
    else {
      await mkdir(dir);
      await symlink(join(target, digest), file);
      await symlink(stage, join(dir, `.stage-${randomUUID()}`));
    }
    const invalid = { code: "INVALID_KEY" };
    await assert.rejects(publish(), invalid);
    await assert.rejects(buffer(store.open(project, digest)), invalid);
    await assert.rejects(store.remove(project, digest), invalid);
    assert.equal(await recoverStaging(root), 0);
    assert.deepEqual(await readFile(join(target, digest)), image);
    assert.equal(await readFile(stage, "utf8"), "keep");
  }
});
