import { createHash } from "node:crypto";
import { addAbortListener } from "node:events";
import { Readable } from "node:stream";
import type { components } from "../sdk/generated.ts";
import { PngValidator } from "./png.ts";

export type Evidence = components["schemas"]["Evidence"];

export interface ArtifactStore {
  putVerified(project: string, expected: Evidence, body: AsyncIterable<Uint8Array>, signal?: AbortSignal): Promise<void>;
  open(project: string, digest: string): AsyncIterable<Uint8Array>;
  remove(project: string, digest: string): Promise<void>;
}

type Code = "INVALID_KEY" | "NOT_FOUND" | "CORRUPT" | "INVALID_IMAGE" | "SIZE_MISMATCH"
  | "DIGEST_MISMATCH" | "INVALID_EVIDENCE";

export class StorageError extends Error {
  readonly code: Code;
  constructor(code: Code) {
    super(code);
    this.code = code;
  }
}

export const projectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function checkKey(project: string, digest: string) {
  if (typeof project !== "string" || !projectId.test(project)
    || typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)) {
    throw new StorageError("INVALID_KEY");
  }
}

async function next(iterator: AsyncIterator<Uint8Array>, signal: AbortSignal) {
  signal.throwIfAborted();
  const aborted = Promise.withResolvers<never>();
  const listener = addAbortListener(signal, () => aborted.reject(signal.reason));
  try {
    return await Promise.race([iterator.next(), aborted.promise]);
  } finally {
    listener[Symbol.dispose]();
  }
}

export async function* verified(expected: Evidence, body: AsyncIterable<Uint8Array>, signal?: AbortSignal) {
  if (expected.mediaType !== "image/png" || !Number.isSafeInteger(expected.bytes)
    || expected.bytes < 1 || expected.bytes > 32 * 1024 * 1024) {
    throw new StorageError("INVALID_EVIDENCE");
  }
  signal?.throwIfAborted();
  const iterator = body[Symbol.asyncIterator]();
  const hash = createHash("sha256");
  const png = new PngValidator();
  let bytes = 0;
  let done = false;
  try {
    while (true) {
      const step = await (signal ? next(iterator, signal) : iterator.next());
      if (step.done) {
        done = true;
        break;
      }
      bytes += step.value.byteLength;
      if (bytes > expected.bytes) throw new StorageError("SIZE_MISMATCH");
      for (let i = 0; i < step.value.byteLength; i += 65536) {
        signal?.throwIfAborted();
        const chunk = Buffer.from(step.value.subarray(i, i + 65536));
        hash.update(chunk);
        await png.write(chunk);
        yield chunk;
      }
    }
    if (bytes !== expected.bytes) throw new StorageError("SIZE_MISMATCH");
    if (hash.digest("hex") !== expected.sha256) throw new StorageError("DIGEST_MISMATCH");
    await png.finish();
  } finally {
    png.close();
    if (!done) {
      if (body instanceof Readable) body.destroy();
      void iterator.return?.().catch(() => {});
    }
  }
}

export async function verifyExisting(expected: Evidence, body: AsyncIterable<Uint8Array>) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of body) {
    bytes += chunk.byteLength;
    if (bytes > expected.bytes) throw new StorageError("CORRUPT");
    hash.update(chunk);
  }
  if (bytes !== expected.bytes || hash.digest("hex") !== expected.sha256) throw new StorageError("CORRUPT");
}
