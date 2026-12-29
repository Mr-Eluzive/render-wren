import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { rmSync } from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Pool } from "pg"
import { createServer } from "../../apps/api/identity/server.ts"
import { migrateRuns } from "../../packages/db/runs/index.ts"
import { diskStore } from "../../packages/storage/index.ts"
import { createClient, type components } from "../../packages/sdk/index.ts"
import { seedHistory } from "../ingest/fixtures.ts"
import { verifyIngest } from "../ingest/live.ts"
import { measurePicker } from "../perf/projects.ts"
import { verifyBrowser, startWeb } from "./web.ts"

type Login = components["schemas"]["Login"]
const demo = process.argv[2] === "demo"
const url = new URL(process.env.DATABASE_URL ?? "about:blank")
assert.ok(url.protocol === "postgres:" && url.hostname === "127.0.0.1" &&
  url.pathname === "/renderwren_test" && !url.search, "Disposable local test database required")
url.pathname = "/renderwren_http_test"
const pool = new Pool({ connectionString: url.href })
async function scratch(prefix: string) {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  // Vite can call process.exit() on SIGTERM before async cleanup finishes.
  if (demo) process.once("exit", () => rmSync(directory, { recursive: true, force: true }))
  return directory
}

const root = await scratch("wren-artifacts-")
const store = diskStore(root)
const server = createServer(pool, store)
const operator = { email: "operator@example.test", password: randomBytes(18).toString("base64url") }
const ada = { email: "ada@example.test", password: randomBytes(18).toString("base64url") }
const results: string[] = []
function record(step: string) {
  console.log(step)
  results.push(step)
}

function expect<T>(result: { data?: T, response: Response }, status: number): T {
  assert.equal(result.response.status, status, new URL(result.response.url).pathname)
  assert.ok(result.data)
  return result.data
}

async function login(origin: string, credentials: Login) {
  const response = await createClient(origin).POST("/api/v1/session", { body: credentials })
  const session = expect(response, 200)
  const header = response.response.headers.get("set-cookie")
  assert.ok(header)
  for (const flag of ["httponly", "secure", "samesite=strict", "path=/"]) {
    assert.ok(header.toLowerCase().includes(flag), `missing ${flag}`)
  }
  const cookie = header.split(";")[0]
  const sdk = createClient(origin, { csrf: session.csrf })
  sdk.use({ onRequest({ request }) { request.headers.set("cookie", cookie) } })
  return { sdk, cookie, user: session.user }
}

async function verifyPendingWrite(origin: string) {
  const { sdk } = await login(origin, operator)
  const delayed = createServer(pool, store)
  delayed.addHook("preHandler", async () => {
    assert.equal((await sdk.DELETE("/api/v1/session")).response.status, 204)
  })
  try {
    const url = await delayed.listen({ host: "127.0.0.1", port: 0 })
    const pending = await sdk.POST("/api/v1/tokens", { baseUrl: url, body: { name: "Pending" } })
    assert.equal(pending.response.status, 401, "A session revoked after authentication must not create a token")
    assert.equal((await pool.query("SELECT FROM credentials WHERE name = 'Pending'")).rowCount, 0)
    record("Logout between authentication and the write rejected the pending token request")
  } finally {
    await delayed.close()
  }
}

async function exercise(origin: string) {
  const anonymous = createClient(origin)
  const admin = await login(origin, operator)
  const client = admin.sdk
  const foreign = await fetch(`${origin}/api/v1/session`, {
    method: "POST", headers: { origin: "https://other.example.test", "Content-Type": "application/json" },
    body: JSON.stringify(operator),
  })
  assert.equal(foreign.status, 403)
  const wrongPassword = await anonymous.POST("/api/v1/session", { body: { ...operator, password: ada.password } })
  assert.equal(wrongPassword.response.status, 401)
  assert.ok(!wrongPassword.response.headers.has("set-cookie"))
  const noCsrf = await fetch(`${origin}/api/v1/teams`, {
    method: "POST", headers: { cookie: admin.cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Unexpected" }),
  })
  assert.equal(noCsrf.status, 403)
  assert.equal((await anonymous.GET("/api/v1/projects")).response.status, 401)
  const invite = expect(await client.POST("/api/v1/invitations", { body: { email: ada.email } }), 201)
  const accept = () => anonymous.POST("/api/v1/invitations/accept", { body: { secret: invite.secret, password: ada.password } })
  assert.equal((await accept()).response.status, 204)
  const replay = await accept()
  assert.equal(replay.response.status, 400)
  assert.equal(replay.error?.code, "INVALID_INVITATION")
  const person = await login(origin, ada)
  const reader = person.sdk
  assert.equal((await reader.GET("/api/v1/directory")).response.status, 403)
  assert.equal((await reader.POST("/api/v1/teams", { body: { name: "Forbidden" } })).response.status, 403)
  const { rows } = await pool.query("select password_hash from users")
  assert.equal(rows.length, 2)
  assert.ok(rows.every(row => row.password_hash.includes("argon2id")))
  record("Login, single-use invitation, Argon2id, anonymous, non-operator and CSRF checks passed")

  const team = expect(await client.POST("/api/v1/teams", { body: { name: "Design" } }), 201)
  const project = async (name: string, maintainerId = admin.user.id) =>
    expect(await client.POST("/api/v1/projects", { body: { name, maintainerId } }), 201).id
  const buttons = await project("Buttons")
  const cards = await project("Cards")
  const user = { kind: "user", id: person.user.id } as const
  const group = { kind: "team", id: team.id } as const
  async function grant(p: string, target: typeof user | typeof group, role: components["schemas"]["Role"]) {
    const result = await client.PUT("/api/v1/projects/{p}/grants/{kind}/{id}", {
      params: { path: { p, ...target } }, body: { role },
    })
    assert.equal(result.response.status, 204)
  }
  await grant(buttons, user, "viewer")
  for (const id of [buttons, cards]) await grant(id, group, "reviewer")
  const params = { path: { t: team.id, u: person.user.id } }
  async function membership(join: boolean) {
    const path = "/api/v1/teams/{t}/members/{u}"
    const result = join ? await client.PUT(path, { params }) : await client.DELETE(path, { params })
    assert.equal(result.response.status, 204)
  }
  if (demo) {
    await membership(true)
    await project("Wren Field Guide")
    await project("Checkout")
    await seedHistory(origin, client, cards)
    await seedHistory(origin, client, buttons)
    return
  }

  const visible = async () => expect(await reader.GET("/api/v1/projects"), 200).projects
    .map(p => `${p.name}:${p.role}`).sort()
  const view = (p: string) => ({ params: { path: { p } } })
  const review = async (p: string) => (await reader.GET("/api/v1/projects/{p}/review-access", view(p))).response.status
  const before = ["Buttons:viewer"]
  const joined = ["Buttons:reviewer", "Cards:reviewer"]
  assert.deepEqual(await visible(), before)
  assert.equal(await review(buttons), 403)
  assert.equal(await review(cards), 404)
  const personal = expect(await reader.POST("/api/v1/tokens", { body: { name: "Client" } }), 201)
  const personalClient = createClient(origin, personal.secret)
  const viaToken = async () => (await personalClient.GET("/api/v1/projects/{p}", view(cards))).response.status
  await membership(true)
  assert.deepEqual(await visible(), joined)
  assert.equal(await review(buttons), 204)
  assert.equal(await review(cards), 204)
  assert.equal(await viaToken(), 200)
  const detail = expect(await reader.GET("/api/v1/projects/{p}", view(buttons)), 200)
  assert.deepEqual(detail.sources.map(source => source.kind).sort(), ["team", "user"])
  assert.equal((await reader.GET("/api/v1/projects/{p}/settings", view(buttons))).response.status, 403)
  const checkRevocation = await verifyIngest(pool, origin, client, personalClient, cards, buttons, root)
  await membership(false)
  await checkRevocation()
  assert.deepEqual(await visible(), before)
  assert.equal(await viaToken(), 404)
  assert.equal(await review(buttons), 403)
  assert.equal(await review(cards), 404)
  assert.equal((await reader.DELETE("/api/v1/tokens/{id}", { params: { path: { id: personal.token.id } } })).response.status, 204)
  assert.equal((await personalClient.GET("/api/v1/projects")).response.status, 401)
  record("Ada: Buttons viewer -> Buttons and Cards reviewer -> Buttons viewer. Old session and personal token rechecked.")

  const removeLast = await client.DELETE("/api/v1/projects/{p}/grants/{kind}/{id}", {
    params: { path: { p: buttons, kind: "user", id: admin.user.id } },
  })
  assert.equal(removeLast.response.status, 409)
  assert.equal(removeLast.error?.code, "LAST_MAINTAINER")
  const tokenPath = "/api/v1/projects/{p}/tokens"
  const issued = expect(await client.POST(tokenPath, { ...view(buttons), body: { name: "CI" } }), 201)
  const ci = createClient(origin, issued.secret)
  assert.equal(expect(await ci.GET("/api/v1/credential"), 200).projectId, buttons)
  assert.equal((await ci.GET("/api/v1/projects")).response.status, 401)
  const rotate = (p: string) => client.POST("/api/v1/projects/{p}/tokens/{id}/rotate", { params: { path: { p, id: issued.token.id } } })
  assert.equal((await rotate(cards)).response.status, 404)
  const attempts = await Promise.all([rotate(buttons), rotate(buttons)])
  assert.deepEqual(attempts.map(result => result.response.status).sort(), [201, 404])
  const rotated = expect(attempts.find(result => result.response.status === 201)!, 201)
  assert.ok(rotated.secret !== issued.secret)
  assert.equal((await ci.GET("/api/v1/credential")).response.status, 401)
  const replacement = createClient(origin, rotated.secret)
  assert.equal(expect(await replacement.GET("/api/v1/credential"), 200).tokenId, rotated.token.id)
  const settings = expect(await client.GET("/api/v1/projects/{p}/settings", view(buttons)), 200)
  assert.equal(settings.tokens.length, 1)
  const rotation = settings.audit.find(event => event.action === "token.rotated")
  assert.ok(rotation?.target.includes(issued.token.id) && rotation.target.includes(rotated.token.id))
  assert.ok(settings.audit.some(event => event.target.includes(`team ${team.id}`)))
  assert.ok(settings.audit.some(event => event.target.includes(`user ${person.user.id}`)))
  const stored = await pool.query("select secret_hash from credentials")
  for (const secret of [invite.secret, issued.secret, rotated.secret, personal.secret]) {
    assert.ok(!JSON.stringify([settings, stored.rows, expect(await client.GET("/api/v1/audit"), 200)]).includes(secret))
  }
  assert.equal((await client.DELETE("/api/v1/projects/{p}/tokens/{id}", {
    params: { path: { p: buttons, id: rotated.token.id } },
  })).response.status, 204)
  assert.equal((await replacement.GET("/api/v1/credential")).response.status, 401)
  const expired = expect(await client.POST(tokenPath, { ...view(buttons), body: { name: "Expiry" } }), 201)
  await pool.query("update credentials set expires_at = now() - interval '1 minute' where id=$1", [expired.token.id])
  assert.equal((await createClient(origin, expired.secret).GET("/api/v1/credential")).response.status, 401)
  record("Last-maintainer, token isolation, rotation, expiry, revocation and audit checks passed")

  const run = await seedHistory(origin, client, cards)
  await verifyBrowser(origin, operator, ada, cards, () => membership(true), run)
  assert.deepEqual(await visible(), before)
  record("Operator removed Ada from Design in Chromium. Both sessions lost Cards and retained Buttons.")
  const hidden = await project("Operator cannot read", person.user.id)
  assert.equal((await client.GET("/api/v1/projects/{p}", view(hidden))).response.status, 404)
  const disable = () => client.PATCH("/api/v1/users/{u}", { params: { path: { u: person.user.id } }, body: { active: false } })
  assert.equal((await disable()).response.status, 409)
  const second = await login(origin, ada)
  assert.equal((await reader.DELETE("/api/v1/session")).response.status, 204)
  assert.equal((await reader.GET("/api/v1/projects")).response.status, 401)
  assert.equal((await second.sdk.GET("/api/v1/projects")).response.status, 200)
  assert.equal((await second.sdk.PUT("/api/v1/projects/{p}/grants/{kind}/{id}", {
    params: { path: { p: hidden, kind: "user", id: admin.user.id } }, body: { role: "maintainer" },
  })).response.status, 204)
  assert.equal((await disable()).response.status, 204)
  assert.equal((await second.sdk.GET("/api/v1/projects")).response.status, 401)
  record("Operator isolation, last-maintainer protection, per-session logout and account disablement passed")
  await measurePicker(pool, origin, admin.user.id, admin.cookie, client)
}

try {
  const bootstrap = (email: string) => spawnSync(process.execPath, ["apps/api/identity/bootstrap.ts", email], {
    input: operator.password + "\n", env: { ...process.env, DATABASE_URL: url.href }, timeout: 15_000,
  })
  assert.equal(bootstrap(operator.email).status, 0, "CLI bootstrap failed")
  const replay = bootstrap("second@example.test")
  assert.equal(replay.status, 1, "operator bootstrap must only run once")
  assert.ok(replay.stderr.toString().includes("ALREADY_BOOTSTRAPPED"))
  record("Bootstrap succeeded once and rejected replay")
  await migrateRuns(pool)
  const origin = await server.listen({ host: "127.0.0.1", port: 0 })
  await mkdir("evidence", { recursive: true })
  if (!demo) await verifyPendingWrite(origin)
  await exercise(origin)
  if (demo) {
    const web = await startWeb(origin, true)
    const dir = await scratch("renderwren-")
    try {
      const file = join(dir, "accounts.txt")
      await writeFile(file, [operator, ada].map(user => `${user.email} ${user.password}\n`).join(""), { mode: 0o600 })
      console.log("Temporary local review at", web.resolvedUrls!.local[0])
      console.log("Temporary credentials in", file)
      console.log("Ctrl+C stops the review and removes its temporary database.")
      await new Promise<void>(resolve => {
        process.once("SIGINT", () => resolve())
        process.once("SIGTERM", () => resolve())
      })
    } finally {
      await web.close()
      await rm(dir, { recursive: true })
    }
  } else {
    await writeFile("evidence/identity.json", JSON.stringify(results, null, 2))
  }
} finally {
  await server.close()
  await pool.end()
  await rm(root, { recursive: true, force: true })
}
