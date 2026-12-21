import { checkKey, StorageError, verified, type ArtifactStore } from "./store.ts";

export function memoryStore(): ArtifactStore {
  const objects = new Map<string, Buffer>();
  return {
    async putVerified(project, expected, body, signal) {
      const image = { ...expected };
      checkKey(project, image.sha256);
      const chunks = [];
      for await (const chunk of verified(image, body, signal)) chunks.push(chunk);
      signal?.throwIfAborted();
      const key = `${project}/${image.sha256}`;
      if (!objects.has(key)) objects.set(key, Buffer.concat(chunks));
    },
    async *open(project, digest) {
      checkKey(project, digest);
      const object = objects.get(`${project}/${digest}`);
      if (!object) throw new StorageError("NOT_FOUND");
      yield Buffer.from(object);
    },
    async remove(project, digest) {
      checkKey(project, digest);
      objects.delete(`${project}/${digest}`);
    },
  };
}
