import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { Pool } from "pg";
import { AccessError, migrate } from "../../../packages/db/identity/index.ts";
import { migrateRuns } from "../../../packages/db/runs/index.ts";
import { diskStore, type ArtifactStore, StorageError } from "../../../packages/storage/index.ts";
import { runRoutes } from "../runs/routes.ts";
import { problem } from "./problem.ts";
import { routes } from "./routes.ts";

function headers(reply: FastifyReply) {
  reply.header("Cache-Control", "no-store");
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  reply.header("Cross-Origin-Resource-Policy", "same-origin");
  reply.header("Referrer-Policy", "no-referrer");
}

function checkRequest(request: FastifyRequest) {
  const { origin, "sec-fetch-site": site, "content-type": contentType } = request.headers;
  const protocol = request.headers["x-forwarded-proto"] === "https" ? "https" : request.protocol;
  if ((site !== undefined && site !== "same-origin" && site !== "none") ||
      (origin !== undefined && origin !== `${protocol}://${request.host}`)) {
    throw new AccessError(403, "FORBIDDEN");
  }
  const { config, schema } = request.routeOptions;
  if (request.url.includes("?") && !schema?.querystring) throw new AccessError(400, "BAD_REQUEST");
  if (config.ciWrite === "manifest" || config.ciWrite === "png") return;
  if (schema?.body) {
    if (!/^application\/json\s*(?:;|$)/i.test(contentType ?? "")) {
      throw new AccessError(415, "UNSUPPORTED_MEDIA_TYPE");
    }
  } else if (request.headers["transfer-encoding"] || Number(request.headers["content-length"]) > 0) {
    throw new AccessError(400, "BAD_REQUEST");
  }
}

export function createServer(pool: Pool, store: ArtifactStore) {
  const server = Fastify({
    logger: false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: 8192,
    requestTimeout: 30_000,
    exposeHeadRoutes: false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false } },
    frameworkErrors(_error, _request, reply) {
      headers(reply);
      return problem(reply, 400, "BAD_REQUEST");
    },
  });
  server.addHook("onRequest", async (request, reply) => {
    headers(reply);
    checkRequest(request);
  });
  server.setNotFoundHandler((_request, reply) => problem(reply, 404, "NOT_FOUND"));
  server.setErrorHandler((error, request, reply) => {
    if (error instanceof AccessError) return problem(reply, error.status, error.code);
    if (error instanceof StorageError && error.code === "NOT_FOUND") return problem(reply, 404, "NOT_FOUND");
    const status = error instanceof Error && "statusCode" in error ? error.statusCode : undefined;
    if (status === 400) return problem(reply, 400, "BAD_REQUEST");
    if (status === 413) return problem(reply, 413, request.routeOptions.config.ciWrite === "manifest"
      ? "MANIFEST_TOO_LARGE" : "PAYLOAD_TOO_LARGE");
    if (status === 415) return problem(reply, 415, "UNSUPPORTED_MEDIA_TYPE");
    if (status === 429) return problem(reply, 429, "RATE_LIMITED");
    return problem(reply, 500, "INTERNAL_ERROR");
  });
  server.register(cookie);
  server.register(rateLimit, { global: false });
  server.register(async api => routes(api, pool), { prefix: "/api/v1" });
  server.register(async api => runRoutes(api, pool, store), { prefix: "/api/v1" });
  return server;
}

if (import.meta.main) {
  const connectionString = process.env.DATABASE_URL;
  const root = process.env.ARTIFACT_ROOT;
  const port = Number(process.env.PORT ?? 3001);
  if (!connectionString || !root || !Number.isInteger(port) || port < 0 || port > 65535) {
    process.stderr.write("Set DATABASE_URL, ARTIFACT_ROOT and a valid PORT.\n");
    process.exitCode = 1;
  } else {
    const pool = new Pool({ connectionString });
    pool.on("error", () => process.stderr.write("Database connection lost.\n"));
    try {
      const store = diskStore(root);
      await migrate(pool);
      await migrateRuns(pool);
      const server = createServer(pool, store);
      server.addHook("onClose", async () => pool.end());
      const origin = await server.listen({ host: "127.0.0.1", port });
      process.stdout.write(`${origin}/api/v1\n`);
    } catch {
      process.stderr.write("Could not start the API.\n");
      process.exitCode = 1;
      await pool.end();
    }
  }
}
