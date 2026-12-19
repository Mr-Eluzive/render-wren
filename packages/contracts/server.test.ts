import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import api from "./openapi.json" with { type: "json" };
import success from "../../fixtures/neutral/success.json" with { type: "json" };
import { createClient, type ManifestV1 } from "../sdk/index.ts";
import { createServer } from "./server.ts";

const token = randomUUID();
const authorization = `Bearer ${token}`;
const runUrl = "/api/v1/runs/fixture";
const postUrl = "/api/v1/projects/demo/runs";
const apiUrl = "/api/v1/openapi.json";
const schemaUrl = "/api/v1/manifest.schema.json";

test("the stub requires a bearer token before parsing requests or serving documents", async (t) => {
  assert.throws(() => createServer(""));
  const server = createServer(token);
  t.after(() => server.close());
  for (const url of [runUrl, apiUrl, schemaUrl]) {
    const response = await server.inject({ url });
    assert.equal(response.statusCode, 401);
    assert.equal(response.headers["www-authenticate"], "Bearer");
    assert.equal(response.json().code, "UNAUTHORIZED");
  }
  const response = await server.inject({
    method: "POST", url: postUrl, payload: "{",
    headers: { authorization: "Bearer wrong", "content-type": "application/json" },
  });
  assert.equal(response.statusCode, 401);
});

test("routing errors authenticate first and do not echo the path", async (t) => {
  const server = createServer(token);
  t.after(() => server.close());
  for (const id of ["x".repeat(101), "%zz"]) {
    const url = `/api/v1/runs/${id}`;
    assert.equal((await server.inject({ url })).statusCode, 401);
    const result = await server.inject({ url, headers: { authorization } });
    assert.equal(result.statusCode, 400);
    assert.equal(result.json().code, "BAD_REQUEST");
    assert.ok(result.json().requestId);
    assert.ok(!result.body.includes(id));
  }
});

test("the served OpenAPI example and its relative JSON Schema reference work offline", async (t) => {
  const server = createServer(token);
  t.after(() => server.close());
  const headers = { authorization };
  const api = (await server.inject({ url: apiUrl, headers })).json();
  assert.equal(api.openapi, "3.1.0");
  const ref = new URL(api.components.schemas.ManifestV1.$ref, `http://127.0.0.1${apiUrl}`);
  assert.equal(ref.origin, "http://127.0.0.1");
  const schema = (await server.inject({ url: ref.pathname, headers })).json();
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.$ref, ref.hash);
  const post = api.paths["/api/v1/projects/{p}/runs"].post;
  assert.deepEqual(post.requestBody.content["application/json"].example, success);
  const result = await server.inject({
    method: "POST", url: postUrl, headers: { ...headers, "idempotency-key": "demo-1" }, payload: success,
  });
  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json(), post.responses[201].content["application/json"].example);
});

test("the SDK submits a typed manifest and reads the fixed run over loopback", async (t) => {
  const server = createServer(token);
  t.after(() => server.close());
  const client = createClient(await server.listen({ host: "127.0.0.1", port: 0 }), token);
  const captured = success.cases[0];
  const body: ManifestV1 = {
    ...success, version: 1, environment: { ...success.environment, motion: "reduce" },
    cases: [{
      ...captured, status: "captured", image: { ...captured.image, mediaType: "image/png" },
      scan: { status: "failed", error: "Scanner offline" },
    }],
  };
  const params = { path: { p: "demo" }, header: { "Idempotency-Key": "example" } };
  const path = "/api/v1/projects/{p}/runs";
  const submission = await client.POST(path, { params, body });
  assert.equal(submission.response.status, 201);
  assert.deepEqual(submission.data?.missingDigests, [captured.image.sha256]);
  const invalid = await client.POST(path, { params, body: { ...body, profileHash: "0".repeat(64) } });
  assert.equal(invalid.response.status, 422);
  assert.equal(invalid.error?.code, "PROFILE_HASH_MISMATCH");
  assert.ok(invalid.error.requestId);
  const run = await client.GET("/api/v1/runs/{r}", { params: { path: { r: "fixture" } } });
  assert.equal(run.response.status, 200);
  const validate = new Ajv2020().compile(api.components.schemas.Run);
  assert.ok(validate(run.data), JSON.stringify(validate.errors));
  assert.equal(validate({ ...run.data, counts: undefined }), false);
  assert.equal(run.data?.id, "fixture");
  assert.equal(run.data.state, "complete");
  assert.equal(run.data.verdict, "blocked");
  const unknown = await client.GET("/api/v1/runs/{r}", { params: { path: { r: "other" } } });
  assert.equal(unknown.response.status, 404);
  assert.equal(unknown.error?.code, "NOT_FOUND");
});

test("invalid requests return problem details without echoing input", async (t) => {
  const server = createServer(token);
  t.after(() => server.close());
  for (const [key, media, payload, status, code] of [
    [undefined, "application/json", "{}", 400, "INVALID_IDEMPOTENCY_KEY"],
    ["k", "application/json", `{"${token}"`, 400, "BAD_REQUEST"],
    ["k", "text/plain", "{}", 415, "UNSUPPORTED_MEDIA_TYPE"],
    ["k", "application/json", " ".repeat(8 * 1024 * 1024) + "{}", 413, "MANIFEST_TOO_LARGE"],
  ] as const) {
    const headers = { authorization, "content-type": media, ...(key && { "idempotency-key": key }) };
    const result = await server.inject({ method: "POST", url: postUrl, headers, payload });
    assert.equal(result.statusCode, status);
    assert.match(result.headers["content-type"] ?? "", /^application\/problem\+json/);
    assert.equal(result.json().code, code);
    assert.ok(result.json().requestId);
    assert.ok(!result.body.includes(token));
  }
});
