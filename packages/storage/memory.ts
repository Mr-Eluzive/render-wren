import { checkKey, StorageError, verified, type ArtifactStore } from "./store.ts";

export function memoryStore(): ArtifactStore {
  const objects = new Map<string, Uint8Array>();
  return {
    async putVerified(project, expected, body, signal) {
      const image = { ...expected };
      checkKey(project, image.sha256);
      let bytes: Uint8Array | undefined;
      let offset = 0;
      for await (const chunk of verified(image, body, signal)) {
        bytes ??= new Uint8Array(image.bytes);
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      signal?.throwIfAborted();
      const key = `${project}/${image.sha256}`;
      if (bytes && !objects.has(key)) objects.set(key, bytes);
    },
    async *open(project, digest) {
      checkKey(project, digest);
      const object = objects.get(`${project}/${digest}`);
      if (!object) throw new StorageError("NOT_FOUND");
      yield object.slice();
    },
    async remove(project, digest) {
      checkKey(project, digest);
      objects.delete(`${project}/${digest}`);
    },
  };
}
