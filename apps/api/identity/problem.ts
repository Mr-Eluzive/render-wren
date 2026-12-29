import { STATUS_CODES } from "node:http";
import type { FastifyReply } from "fastify";

export function problem(reply: FastifyReply, status: number, code: string, missingDigests?: string[]) {
  const { request } = reply;
  const { allowPersonalToken, ciWrite } = request.routeOptions.config ?? {};
  if (status === 401 && (allowPersonalToken || ciWrite || request.url === "/api/v1/credential")) {
    reply.header("WWW-Authenticate", "Bearer");
  }
  if (ciWrite && !request.raw.complete) reply.header("Connection", "close");
  if (status === 429 && ciWrite) reply.header("Retry-After", "1");
  return reply.code(status).type("application/problem+json").send({
    status, code, title: STATUS_CODES[status], requestId: request.id, missingDigests,
  });
}
