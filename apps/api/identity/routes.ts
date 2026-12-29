import type { FastifyInstance, FastifyRequest, FastifyTypeProvider } from "fastify";
import type { Pool } from "pg";
import { access, AccessError } from "../../../packages/db/identity/index.ts";
import manifest from "../../../packages/contracts/manifest.schema.json" with { type: "json" };
import openapi from "../../../packages/contracts/openapi.json" with { type: "json" };
import { accept, invite, login, logout, readSession } from "./accounts.ts";
import { changeToken, ciCredential, personalActor, personalTokens } from "./credentials.ts";
import { digest } from "./secrets.ts";

declare module "fastify" {
  interface FastifyContextConfig {
    allowPersonalToken?: boolean;
  }
}

const cookie = "__Host-renderwren";
const cookieOptions = { secure: true, httpOnly: true, sameSite: "strict", path: "/" } as const;
const publicLimit = { rateLimit: { max: 30, timeWindow: "1 minute" } };
const projectRead = { allowPersonalToken: true };

function object<const T extends Record<string, { type: "string" | "boolean" }>>(properties: T) {
  return { type: "object", properties, additionalProperties: false, required: Object.keys(properties) };
}

interface RequestTypes extends FastifyTypeProvider {
  validator: this["schema"] extends { properties: infer P } ? {
    [K in keyof P]: P[K] extends { enum: readonly (infer V)[] } ? V :
      P[K] extends { type: "boolean" } ? boolean : string
  } : unknown;
}

const uuid = { type: "string", format: "uuid", maxLength: 36 } as const;
const name = {
  type: "string", minLength: 1, maxLength: 100, pattern: "^(?=.*\\S)[^\\u0000-\\u001f\\u007f\\ud800-\\udfff]+$",
} as const;
const email = { type: "string", minLength: 3, maxLength: 320 } as const;
const password = { type: "string", minLength: 12, maxLength: 128, pattern: "^[^\\ud800-\\udfff]+$" } as const;
const project = object({ p: uuid });
const member = object({ t: uuid, u: uuid });
const grant = object({ p: uuid, kind: { type: "string", enum: ["user", "team"] }, id: uuid });
const projectToken = object({ p: uuid, id: uuid });

function actor(request: FastifyRequest) {
  return request.getDecorator<string>("actor");
}

function writer(request: FastifyRequest) {
  const secret = request.cookies[cookie];
  if (!secret) throw new AccessError(401, "UNAUTHORIZED");
  return { userId: actor(request), sessionHash: digest(secret) };
}

export async function authenticate(pool: Pool, request: FastifyRequest) {
  const { authorization } = request.headers;
  if (authorization !== undefined) {
    if (!request.routeOptions.config.allowPersonalToken) throw new AccessError(401, "UNAUTHORIZED");
    return personalActor(pool, authorization);
  }
  const session = await readSession(pool, request.cookies[cookie]);
  if (request.method !== "GET" && request.headers["x-csrf-token"] !== session.csrf) {
    throw new AccessError(403, "INVALID_CSRF");
  }
  return session.user.id;
}

export function routes(server: FastifyInstance, pool: Pool) {
  const api = server.withTypeProvider<RequestTypes>();
  const db = access(pool);
  api.post("/session", { config: publicLimit, schema: { body: object({ email, password }) } }, async (request, reply) => {
    const { secret, session } = await login(pool, request.body.email, request.body.password);
    reply.setCookie(cookie, secret, cookieOptions);
    return session;
  });
  api.post("/invitations/accept", {
    config: publicLimit,
    schema: { body: object({ secret: { type: "string", minLength: 1, maxLength: 128 }, password }) },
  }, async (request, reply) => {
    await accept(pool, request.body.secret, request.body.password);
    return reply.code(204).send();
  });
  api.get("/credential", async request => ciCredential(pool, request.headers.authorization));
  api.get("/session", async request => {
    if (request.headers.authorization !== undefined) throw new AccessError(401, "UNAUTHORIZED");
    return readSession(pool, request.cookies[cookie]);
  });

  api.register(async scope => {
    const auth = scope.withTypeProvider<RequestTypes>();
    auth.decorateRequest("actor", "");
    auth.addHook("preValidation", async request => {
      request.setDecorator("actor", await authenticate(pool, request));
    });

    auth.delete("/session", async (request, reply) => {
      await logout(pool, writer(request));
      return reply.clearCookie(cookie, cookieOptions).code(204).send();
    });
    auth.get("/openapi.json", async () => openapi);
    auth.get("/manifest.schema.json", async () => manifest);
    auth.post("/invitations", { schema: { body: object({ email }) } }, async (request, reply) => {
      return reply.code(201).send(await invite(pool, writer(request), request.body.email));
    });
    auth.get("/directory", async request => db.directory(actor(request)));
    auth.get("/audit", async request => ({ audit: await db.audit(actor(request)) }));
    auth.patch("/users/:u", {
      schema: { params: object({ u: uuid }), body: object({ active: { type: "boolean" } }) },
    }, async (request, reply) => {
      await db.setActive(writer(request), request.params.u, request.body.active);
      return reply.code(204).send();
    });
    auth.post("/teams", { schema: { body: object({ name }) } }, async (request, reply) => {
      return reply.code(201).send(await db.createTeam(writer(request), request.body.name.trim()));
    });
    auth.route({
      method: ["PUT", "DELETE"], url: "/teams/:t/members/:u", schema: { params: member },
      async handler(request, reply) {
        await db.setMember(writer(request), request.params.t, request.params.u, request.method === "PUT");
        return reply.code(204).send();
      },
    });

    auth.get("/projects", { config: projectRead }, async request => ({ projects: await db.listProjects(actor(request)) }));
    auth.post("/projects", { schema: { body: object({ name, maintainerId: uuid }) } }, async (request, reply) => {
      return reply.code(201).send(await db.createProject(writer(request), request.body.name.trim(), request.body.maintainerId));
    });
    auth.get("/projects/:p", { config: projectRead, schema: { params: project } }, async request => {
      return db.getProject(actor(request), request.params.p);
    });
    auth.get("/projects/:p/review-access", { config: projectRead, schema: { params: project } }, async (request, reply) => {
      await db.getProject(actor(request), request.params.p, "reviewer");
      return reply.code(204).send();
    });
    auth.get("/projects/:p/settings", { schema: { params: project } }, async request => {
      return db.settings(actor(request), request.params.p);
    });
    auth.put("/projects/:p/grants/:kind/:id", {
      schema: { params: grant, body: object({ role: { type: "string", enum: ["viewer", "reviewer", "maintainer"] } }) },
    }, async (request, reply) => {
      const { p, kind, id } = request.params;
      await db.setGrant(writer(request), p, kind, id, request.body.role);
      return reply.code(204).send();
    });
    auth.delete("/projects/:p/grants/:kind/:id", { schema: { params: grant } }, async (request, reply) => {
      const { p, kind, id } = request.params;
      await db.setGrant(writer(request), p, kind, id, null);
      return reply.code(204).send();
    });

    auth.get("/tokens", async request => personalTokens(pool, actor(request)));
    auth.post("/tokens", { schema: { body: object({ name }) } }, async (request, reply) => {
      return reply.code(201).send(await changeToken(pool, writer(request), {
        kind: "create", project: null, name: request.body.name,
      }));
    });
    auth.delete("/tokens/:id", { schema: { params: object({ id: uuid }) } }, async (request, reply) => {
      await changeToken(pool, writer(request), { kind: "revoke", project: null, id: request.params.id });
      return reply.code(204).send();
    });
    auth.post("/projects/:p/tokens", { schema: { params: project, body: object({ name }) } }, async (request, reply) => {
      return reply.code(201).send(await changeToken(pool, writer(request), {
        kind: "create", project: request.params.p, name: request.body.name,
      }));
    });
    auth.post("/projects/:p/tokens/:id/rotate", { schema: { params: projectToken } }, async (request, reply) => {
      return reply.code(201).send(await changeToken(pool, writer(request), {
        kind: "rotate", project: request.params.p, id: request.params.id,
      }));
    });
    auth.delete("/projects/:p/tokens/:id", { schema: { params: projectToken } }, async (request, reply) => {
      await changeToken(pool, writer(request), { kind: "revoke", project: request.params.p, id: request.params.id });
      return reply.code(204).send();
    });
  });
}
