import { STATUS_CODES } from "node:http";
import Fastify, { type FastifyReply } from "fastify";
import type { components } from "../sdk/index.ts";
import { checkSubmission, manifestByteLimit } from "./manifest.ts";
import schema from "./manifest.schema.json" with { type: "json" };
import api from "./openapi.json" with { type: "json" };

type Problem = components["schemas"]["Problem"];

function problem(reply: FastifyReply, status: number, code: Problem["code"]) {
  return reply.code(status).type("application/problem+json").send({
    status,
    title: STATUS_CODES[status] ?? code,
    code,
    requestId: reply.request.id,
  } satisfies Problem);
}

export function createServer(token: string) {
  if (!token || /\s/.test(token)) throw new Error("Set RENDERWREN_TOKEN to a nonempty bearer token");

  function authorize(reply: FastifyReply) {
    reply.header("Cache-Control", "no-store");
    if (reply.request.headers.authorization !== `Bearer ${token}`) {
      reply.header("WWW-Authenticate", "Bearer");
      return problem(reply, 401, "UNAUTHORIZED");
    }
  }
  const server = Fastify({
    bodyLimit: manifestByteLimit,
    requestIdHeader: false,
    routerOptions: { maxParamLength: 100 },
    frameworkErrors(_error, _request, reply) {
      return authorize(reply) ?? problem(reply, 400, "BAD_REQUEST");
    },
  });
  server.addHook("onRequest", async (_request, reply) => authorize(reply));
  server.setNotFoundHandler((_request, reply) => problem(reply, 404, "NOT_FOUND"));
  server.setErrorHandler((error, _request, reply) => {
    const status = error instanceof Error && "statusCode" in error ? error.statusCode : undefined;
    if (status === 413) return problem(reply, 413, "MANIFEST_TOO_LARGE");
    if (status === 415) return problem(reply, 415, "UNSUPPORTED_MEDIA_TYPE");
    if (status === 400) return problem(reply, 400, "BAD_REQUEST");
    return problem(reply, 500, "INTERNAL_ERROR");
  });

  server.get("/api/v1/openapi.json", async () => api);
  server.get("/api/v1/manifest.schema.json", async () => schema);
  const fixture = api.paths["/api/v1/runs/{r}"].get.responses[200].content["application/json"].example;
  server.get<{ Params: { r: string } }>("/api/v1/runs/:r", async (request, reply) => {
    if (request.params.r !== fixture.id) return problem(reply, 404, "NOT_FOUND");
    return fixture;
  });

  server.post("/api/v1/projects/:p/runs", async (request, reply) => {
    const key = request.headers["idempotency-key"];
    if (typeof key !== "string" || !/^[!-~]{1,128}$/.test(key)) {
      return problem(reply, 400, "INVALID_IDEMPOTENCY_KEY");
    }
    if (!/^application\/json\s*(?:;|$)/i.test(request.headers["content-type"] ?? "")) {
      return problem(reply, 415, "UNSUPPORTED_MEDIA_TYPE");
    }
    const result = checkSubmission(request.body);
    if (typeof result === "string") {
      return problem(reply, result === "MANIFEST_TOO_LARGE" ? 413 : 422, result);
    }
    return reply.code(201).send({
      id: fixture.id, reviewUrl: `/runs/${fixture.id}`, ...result,
    } satisfies components["schemas"]["Submission"]);
  });
  return server;
}

if (import.meta.main) {
  const server = createServer(process.env.RENDERWREN_TOKEN ?? "");
  const port = Number(process.env.PORT ?? 3000);
  const origin = await server.listen({ host: "127.0.0.1", port });
  process.stdout.write(`${origin}/api/v1/openapi.json\n`);
}
