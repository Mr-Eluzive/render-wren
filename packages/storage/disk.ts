import { randomUUID } from "node:crypto";
import { lstatSync } from "node:fs";
import { constants, link, lstat, mkdir, open, opendir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type ArtifactStore, type Evidence, StorageError, checkKey, projectId, verified, verifyExisting } from "./store.ts";

function storageRoot(root: string) {
  const path = resolve(root);
  if (!lstatSync(path).isDirectory()) throw new StorageError("INVALID_KEY");
  return path;
}

function isCode(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}

async function syncDirectory(path: string) {
  await using directory = await open(path, constants.O_DIRECTORY | constants.O_NOFOLLOW);
  await directory.sync();
}

async function checkDirectory(path: string) {
  if (!(await lstat(path)).isDirectory()) throw new StorageError("INVALID_KEY");
}

async function checkFile(path: string) {
  if (!(await lstat(path)).isFile()) throw new StorageError("INVALID_KEY");
}

async function openFile(path: string) {
  await checkFile(path);
  return open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
}

async function publish(stage: string, path: string, expected: Evidence, signal?: AbortSignal) {
  signal?.throwIfAborted();
  try {
    await link(stage, path);
  } catch (error) {
    if (!isCode(error, "EEXIST")) throw error;
    await using existing = await openFile(path);
    signal?.throwIfAborted();
    await verifyExisting(expected, existing.createReadStream({ autoClose: false, signal }));
    signal?.throwIfAborted();
    await existing.sync();
  }
}

export function diskStore(root: string): ArtifactStore {
  const base = storageRoot(root);

  function paths(project: string, digest: string) {
    checkKey(project, digest);
    const directory = join(base, project);
    return { directory, path: join(directory, digest) };
  }

  return {
    async putVerified(project, expected, body, signal) {
      const evidence = { ...expected };
      const { directory, path } = paths(project, evidence.sha256);
      signal?.throwIfAborted();
      try {
        await mkdir(directory, 0o700);
      } catch (error) {
        if (!isCode(error, "EEXIST")) throw error;
        await checkDirectory(directory);
      }

      const stage = join(directory, `.stage-${randomUUID()}`);
      const file = await open(stage, "wx", 0o600);
      try {
        try {
          await file.writeFile(verified(evidence, body, signal), { signal });
          await file.sync();
        } finally {
          await file.close();
        }
        await publish(stage, path, evidence, signal);
      } finally {
        await unlink(stage);
      }
      await syncDirectory(directory);
      await syncDirectory(base);
    },

    async *open(project, digest) {
      const { directory, path } = paths(project, digest);
      try {
        await checkDirectory(directory);
        await using file = await openFile(path);
        yield* file.createReadStream({ autoClose: false });
      } catch (error) {
        if (isCode(error, "ENOENT")) throw new StorageError("NOT_FOUND");
        throw error;
      }
    },

    async remove(project, digest) {
      const { directory, path } = paths(project, digest);
      try {
        await checkDirectory(directory);
        await checkFile(path);
        await unlink(path);
      } catch (error) {
        if (isCode(error, "ENOENT")) return;
        throw error;
      }
      await syncDirectory(directory);
    },
  };
}

const stageName = /^\.stage-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export async function recoverStaging(root: string): Promise<number> {
  const base = storageRoot(root);
  let removed = 0;
  for await (const project of await opendir(base)) {
    if (!project.isDirectory() || !projectId.test(project.name)) continue;
    const directory = join(base, project.name);
    const before = removed;
    for await (const entry of await opendir(directory)) {
      if (!entry.isFile() || !stageName.test(entry.name)) continue;
      await unlink(join(directory, entry.name));
      removed++;
    }
    if (removed > before) await syncDirectory(directory);
  }
  return removed;
}
