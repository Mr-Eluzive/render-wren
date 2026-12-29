import { isUtf8 } from "node:buffer";
import { hash } from "node:crypto";
import { Readable } from "node:stream";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { checkSubmission, manifestByteLimit } from "../../../packages/contracts/manifest.ts";
import openapi from "../../../packages/contracts/openapi.json" with { type: "json" };
import { AccessError } from "../../../packages/db/identity/index.ts";
import { runs, type CI } from "../../../packages/db/runs/index.ts";
import type { ManifestV1 } from "../../../packages/sdk/index.ts";
import type { ArtifactStore } from "../../../packages/storage/index.ts";
import { bearerActor, ciCredential } from "../identity/credentials.ts";
import { problem } from "../identity/problem.ts";
import { authenticate } from "../identity/routes.ts";
import { uploads } from "./upload.ts";

declare module "fastify" {
  interface FastifyContextConfig {
    ciWrite?: "manifest" | "png" | "complete";
  }
}

const read = { allowPersonalToken: true };
const querystring = {
  type: "object", additionalProperties: false,
  properties: {
    branch: { type: "string", minLength: 1, maxLength: 256, pattern: "^[^\\u0000\\ud800-\\udfff]+$" },
    sha: { type: "string", pattern: "^[0-9a-f]{1,64}$" },
    status: openapi.components.schemas.Run.properties.state,
    cursor: { type: "string", minLength: 1, maxLength: 128 },
  },
};

type Filters = { [K in keyof typeof querystring.properties]?: string };
type Project = { Params: { p: string } };
type Run = { Params: { r: string } };
type Artifact = { Params: { r: string; digest: string } };

function uuid(value: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new AccessError(400, "BAD_REQUEST");
  return value.toLowerCase();
}

function artifact({ r, digest }: Artifact["Params"]) {
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new AccessError(400, "BAD_REQUEST");
  return { run: uuid(r), digest };
}

function manifest(value: unknown): asserts value is ManifestV1 {
  const result = checkSubmission(value);
  if (typeof result === "string") {
    throw new AccessError(result === "MANIFEST_TOO_LARGE" ? 413 : 422, result);
  }
}

function ci(request: FastifyRequest) {
  return request.getDecorator<CI>("ci");
}

export function runRoutes(api: FastifyInstance, pool: Pool, store: ArtifactStore) {
  const db = runs(pool);
  const upload = uploads(store);
  api.decorateRequest("ci", null);
  api.addHook("onRequest", async request => {
    const { ciWrite } = request.routeOptions.config;
    if (!ciWrite) return;
    request.setDecorator("ci", await ciCredential(pool, request.headers.authorization));
    if ((ciWrite === "manifest" && request.mediaType !== "application/json") ||
        (ciWrite === "png" && request.mediaType !== "image/png")) {
      throw new AccessError(415, "UNSUPPORTED_MEDIA_TYPE");
    }
  });
  api.addContentTypeParser("image/png", (_request, payload, done) => done(null, payload));
  const parse = api.getDefaultJsonParser("error", "error");
  api.removeContentTypeParser("application/json");
  api.addContentTypeParser<Buffer>("application/json", { parseAs: "buffer" }, (request, body, done) => {
    if (!isUtf8(body)) return done(new AccessError(400, "BAD_REQUEST"));
    parse(request, body.toString("utf8"), done);
  });

  api.post<Project & { Headers: { "idempotency-key": string } }>("/projects/:p/runs", {
    config: { ciWrite: "manifest" },
    bodyLimit: manifestByteLimit,
    async onRequest(request) {
      if (uuid(request.params.p) !== ci(request).projectId) throw new AccessError(404, "NOT_FOUND");
      const key = request.headers["idempotency-key"];
      if (typeof key !== "string" || !/^[!-~]{1,128}$/.test(key)) throw new AccessError(400, "INVALID_IDEMPOTENCY_KEY");
    },
  }, async (request, reply) => {
    manifest(request.body);
    const result = await db.submit(ci(request), request.params.p.toLowerCase(), request.headers["idempotency-key"], request.body);
    return reply.code(result.created ? 201 : 200).send(result.submission);
  });

  api.put<Artifact>("/runs/:r/artifacts/:digest", { config: { ciWrite: "png" } }, async (request, reply) => {
    const auth = ci(request);
    const { run, digest } = artifact(request.params);
    const image = await db.reservation(auth, run, digest);
    await upload(auth.projectId, image, request.raw, reply.raw);
    await db.receipt(auth, run, digest);
    return reply.code(204).send();
  });

  api.post<Run>("/runs/:r/complete", { config: { ciWrite: "complete" } }, async (request, reply) => {
    const result = await db.complete(ci(request), uuid(request.params.r));
    if ("missingDigests" in result) return problem(reply, 409, "MISSING_ARTIFACTS", result.missingDigests);
    return reply.code(202).send(result.run);
  });

  api.get<Project & { Querystring: Filters }>("/projects/:p/runs", { config: read, schema: { querystring } }, async request => {
    return db.list(await authenticate(pool, request), uuid(request.params.p), request.query);
  });
  api.get<Run>("/runs/:r", { config: read }, async (request, reply) => {
    const reader = request.headers.authorization === undefined
      ? { userId: await authenticate(pool, request) }
      : await bearerActor(pool, request.headers.authorization);
    const run = await db.get(reader, uuid(request.params.r));
    const tag = `"${hash("sha256", JSON.stringify(run))}"`;
    reply.header("ETag", tag).header("Retry-After", "2");
    const match = request.headers["if-none-match"];
    if (match === "*" || match?.split(",").some(item => item.trim().replace(/^W\//, "") === tag)) {
      return reply.code(304).send();
    }
    return run;
  });
  api.get<Run>("/runs/:r/cases", { config: read }, async request => {
    return db.cases(await authenticate(pool, request), uuid(request.params.r));
  });
  api.get<Artifact>("/runs/:r/artifacts/:digest", { config: read }, async (request, reply) => {
    const user = await authenticate(pool, request);
    const { run, digest } = artifact(request.params);
    const { projectId, bytes } = await db.artifact(user, run, digest);
    const stream = Readable.from(store.open(projectId, digest), { objectMode: false });
    return reply.type("image/png").header("Content-Length", bytes).send(stream);
  });
}
