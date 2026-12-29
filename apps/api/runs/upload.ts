import type { IncomingMessage, ServerResponse } from "node:http";
import { AccessError } from "../../../packages/db/identity/index.ts";
import { type ArtifactStore, type Evidence, StorageError } from "../../../packages/storage/index.ts";

async function* boundedBody(request: IncomingMessage, limit: number) {
  let bytes = 0;
  // Keep the socket open for the problem response when verification stops early.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) throw new AccessError(413, "PAYLOAD_TOO_LARGE");
    yield chunk;
  }
}

export function uploads(store: ArtifactStore) {
  const active = new Map<string, number>();

  return async function upload(project: string, image: Evidence, request: IncomingMessage, response: ServerResponse) {
    const length = Number(request.headers["content-length"]);
    if (length > image.bytes) throw new AccessError(413, "PAYLOAD_TOO_LARGE");
    if (length < image.bytes) throw new AccessError(422, "SIZE_MISMATCH");

    const count = active.get(project) ?? 0;
    if (count >= 4) throw new AccessError(429, "RATE_LIMITED");
    active.set(project, count + 1);
    const controller = new AbortController();
    const disconnect = () => controller.abort();
    const timer = setTimeout(() => controller.abort(new AccessError(408, "REQUEST_TIMEOUT")), 30_000);
    response.once("close", disconnect);
    try {
      if (response.destroyed) disconnect();
      const body = boundedBody(request, image.bytes);
      await store.putVerified(project, image, body, controller.signal);
      controller.signal.throwIfAborted();
    } catch (error) {
      controller.signal.throwIfAborted();
      if (error instanceof StorageError &&
          (error.code === "INVALID_IMAGE" || error.code === "SIZE_MISMATCH" || error.code === "DIGEST_MISMATCH")) {
        throw new AccessError(422, error.code);
      }
      throw error;
    } finally {
      response.off("close", disconnect);
      clearTimeout(timer);
      const remaining = active.get(project)! - 1;
      if (remaining === 0) active.delete(project);
      else active.set(project, remaining);
    }
  };
}
