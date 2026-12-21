import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { describe, test, type TestContext } from "node:test";
import { type ArtifactStore, diskStore, memoryStore } from "../../packages/storage/index.ts";
import { chunk, evidence, png } from "./fixtures.ts";

const project = "4712f1e2-0011-4aae-a100-018f47bc917f";
const image = png(1, 1, Buffer.from([0, 1, 2, 3]));
const expected = evidence(image);
const digest = expected.sha256;
const missing = { code: "NOT_FOUND" };

async function* body(bytes = image) { yield bytes; }

function contract(name: string, create: (t: TestContext) => ArtifactStore) {
  describe(name, () => {
    test("isolates projects, copies bytes and tolerates repeated removal", async t => {
      const store = create(t);
      const other = randomUUID();
      await assert.rejects(buffer(store.open(project, digest)), missing);
      const source = Buffer.from(image);
      await store.putVerified(project, expected, body(source));
      source.fill(0);
      await assert.rejects(buffer(store.open(other, digest)), missing);
      for await (const part of store.open(project, digest)) {
        assert.equal(part.buffer.byteLength, part.byteLength);
        part.fill(0);
        break;
      }
      assert.deepEqual(await buffer(store.open(project, digest)), image);
      await store.putVerified(other, expected, body());
      await store.remove(project, digest);
      await store.remove(project, digest);
      await assert.rejects(buffer(store.open(project, digest)), missing);
      assert.deepEqual(await buffer(store.open(other, digest)), image);
    });

    test("rejects traversal on write, read and removal", async t => {
      const store = create(t);
      for (const [id, key] of [[`../${project}`, digest], [project, `../${digest}`],
        [project.toUpperCase(), digest], [project, digest + "\0"]]) {
        const invalid = { code: "INVALID_KEY" };
        await assert.rejects(store.putVerified(id, { ...expected, sha256: key }, body()), invalid);
        await assert.rejects(buffer(store.open(id, key)), invalid);
        await assert.rejects(store.remove(id, key), invalid);
      }
    });

    test("checks declared bytes and digest before publication", async t => {
      const store = create(t);
      for (const bytes of [0, NaN, 33_554_433]) {
        await assert.rejects(store.putVerified(project, { ...expected, bytes }, body()), { code: "INVALID_EVIDENCE" });
      }
      for (const bytes of [image.length - 1, image.length + 1]) {
        await assert.rejects(store.putVerified(project, { ...expected, bytes }, body()), { code: "SIZE_MISMATCH" });
      }
      const wrong = { ...expected, sha256: "a".repeat(64) };
      await assert.rejects(store.putVerified(project, wrong, body()), { code: "DIGEST_MISMATCH" });
      await assert.rejects(buffer(store.open(project, wrong.sha256)), missing);
      await assert.rejects(buffer(store.open(project, digest)), missing);
    });

    test("rejects malformed or oversized PNGs even with matching digests", async t => {
      const store = create(t);
      const badCrc = Buffer.from(image);
      badCrc[image.length - 1] ^= 1;
      for (const bytes of [Buffer.from("not PNG"), badCrc, image.subarray(0, -1), Buffer.concat([image, image]),
        png(20000, 1, Buffer.alloc(60001)), png(1, 1, Buffer.alloc(128000)), png(1, 1, Buffer.alloc(1)),
        png(1, 1, Buffer.from([5, 0, 0, 0]))]) {
        const invalid = evidence(bytes);
        await assert.rejects(store.putVerified(project, invalid, body(bytes)), { code: "INVALID_IMAGE" });
        await assert.rejects(buffer(store.open(project, invalid.sha256)), missing);
      }
    });

    test("checks optional color chunks and accepts a suggested truecolor palette", async t => {
      const store = create(t);
      function withChunk(type: string, bytes: number) {
        return Buffer.concat([image.subarray(0, 33), chunk(type, Buffer.alloc(bytes)), image.subarray(33)]);
      }
      for (const invalid of [withChunk("gAMA", 0), withChunk("tRNS", 2), withChunk("PLTE", 4)]) {
        await assert.rejects(store.putVerified(project, evidence(invalid), body(invalid)), { code: "INVALID_IMAGE" });
      }
      const valid = withChunk("PLTE", 3);
      await store.putVerified(project, evidence(valid), body(valid));
      assert.deepEqual(await buffer(store.open(project, evidence(valid).sha256)), valid);
    });

    test("aborting closes a stalled Node source", { timeout: 5000 }, async t => {
      const store = create(t);
      const controller = new AbortController();
      const started = Promise.withResolvers<void>();
      const source = new Readable({ read() { started.resolve(); } });
      const writing = store.putVerified(project, expected, source, controller.signal);
      await started.promise;
      controller.abort();
      await assert.rejects(writing, { name: "AbortError" });
      assert.equal(source.destroyed, true);
    });

    test("cancels a stalled stream without making a partial object visible", { timeout: 5000 }, async t => {
      const store = create(t);
      const controller = new AbortController();
      const started = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      async function* stalled() {
        yield image.subarray(0, 50);
        started.resolve();
        await resume.promise;
        yield image.subarray(50);
      }
      const writing = store.putVerified(project, expected, stalled(), controller.signal);
      try {
        await started.promise;
        await assert.rejects(buffer(store.open(project, digest)), missing);
        controller.abort();
        await assert.rejects(writing, { name: "AbortError" });
        await assert.rejects(buffer(store.open(project, digest)), missing);
      } finally {
        resume.resolve();
      }
      await store.putVerified(project, expected, body());
      assert.deepEqual(await buffer(store.open(project, digest)), image);
    });

    test("validates every retry, including concurrent and one-byte writes", async t => {
      const store = create(t);
      async function* split() {
        for (const byte of image) yield Uint8Array.of(byte);
      }
      await Promise.all([body(), body(), split()].map(input => store.putVerified(project, expected, input)));
      const wrong = { ...expected, bytes: expected.bytes + 1 };
      await assert.rejects(store.putVerified(project, wrong, body()), { code: "SIZE_MISMATCH" });
      assert.deepEqual(await buffer(store.open(project, digest)), image);
    });
  });
}

contract("memory", memoryStore);

contract("disk", t => {
  const root = mkdtempSync(join(tmpdir(), "wren-contract-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return diskStore(root);
});
