import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { promisify } from "node:util"
import { createServer } from "../../packages/contracts/server.ts"
import { createClient } from "../../packages/sdk/index.ts"

const token = randomUUID()
const server = createServer(token)
const origin = await server.listen({ host: "127.0.0.1", port: 0 })
try {
  const sdk = createClient(origin, token)
  const path = "/api/v1/runs/fixture"
  const unauthenticated = await fetch(origin + path)
  assert.equal(unauthenticated.status, 401)
  const run = await sdk.GET("/api/v1/runs/{r}", { params: { path: { r: "fixture" } } })
  assert.equal(run.response.status, 200)
  const curl = promisify(execFile)("curl", [
    "-q", "--fail", "--silent", "--show-error", "--noproxy", "*", "--max-time", "5",
    "-H", "@-", origin + path,
  ])
  curl.child.stdin!.end(`Authorization: Bearer ${token}\n`)
  const { stdout } = await curl
  assert.deepEqual(run.data, JSON.parse(stdout))
  assert.equal(run.data?.id, "fixture")
  console.log("GET fixture: unauthenticated 401; SDK and curl 200 with identical JSON")

  const results = []
  for (const [fixture, expected] of [
    ["success", 201], ["failed-scan", 201], ["duplicate-key", 422],
    ["wrong-version", 422], ["missing-case", 422],
  ] as const) {
    const body = JSON.parse(await readFile(`fixtures/neutral/${fixture}.json`, "utf8"))
    const { response, error } = await sdk.POST("/api/v1/projects/{p}/runs", {
      params: { path: { p: "fixture" }, header: { "Idempotency-Key": randomUUID() } },
      body,
    })
    assert.equal(response.status, expected, fixture)
    if (expected === 422) {
      assert.ok(error?.code && error.requestId, `${fixture} needs a structured problem`)
    }
    results.push({ fixture, expected, actual: response.status, code: error?.code })
    console.log("POST", fixture, response.status, error?.code ?? "accepted")
  }
  await mkdir("evidence", { recursive: true })
  await writeFile("evidence/contracts.json", JSON.stringify({
    run: run.data, curl: JSON.parse(stdout), results,
  }, null, 2))
} finally {
  await server.close()
}
