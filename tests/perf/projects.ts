import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { availableParallelism, cpus, loadavg, release } from "node:os"
import { performance } from "node:perf_hooks"
import type { Pool } from "pg"
import { access } from "../../packages/db/identity/index.ts"
import { createClient } from "../../packages/sdk/index.ts"

export async function measurePicker(pool: Pool, origin: string, actor: string, cookie: string,
  admin: ReturnType<typeof createClient>) {
  const db = access(pool)
  const existing = await db.listProjects(actor)
  for (let i = existing.length; i < 100; i++) {
    const created = await admin.POST("/api/v1/projects", { body: { name: `Seed ${i}`, maintainerId: actor } })
    assert.equal(created.response.status, 201)
  }
  const ids = new Set((await db.listProjects(actor)).map(p => p.id))
  assert.equal(ids.size, 100)
  const clients = Array.from({ length: 20 }, () => {
    const sdk = createClient(origin)
    sdk.use({ onRequest({ request }) { request.headers.set("cookie", cookie) } })
    return sdk
  })

  async function run(rounds: number) {
    const elapsed: number[] = []
    await Promise.all(clients.map(async sdk => {
      for (let i = 0; i < rounds; i++) {
        const start = performance.now()
        const { response, data } = await sdk.GET("/api/v1/projects")
        elapsed.push(performance.now() - start)
        assert.equal(response.status, 200)
        assert.ok(data)
        assert.equal(data.projects.length, ids.size)
        assert.deepEqual(new Set(data.projects.map(p => p.id)), ids)
        assert.ok(data.projects.every(p => p.role === "maintainer" && p.sources.length))
      }
    }))
    assert.equal(elapsed.length, clients.length * rounds)
    return elapsed.sort((a, b) => a - b)[Math.ceil(elapsed.length * 0.95) - 1]
  }

  const load = loadavg()
  await run(2)
  const loop = performance.eventLoopUtilization()
  const start = performance.now()
  const cpu = process.cpuUsage()
  const p95Ms = []
  for (let i = 0; i < 5; i++) p95Ms.push(await run(10))
  const { user, system } = process.cpuUsage(cpu)
  const elapsedMs = performance.now() - start
  const eventLoopUtilization = performance.eventLoopUtilization(loop).utilization
  const medianMs = [...p95Ms].sort((a, b) => a - b)[2]
  const report = {
    commit: process.env.COMMIT, image: process.env.MIRROR, node: process.version,
    os: `${process.platform} ${release()} ${process.arch}`, cpu: cpus()[0].model,
    parallelism: availableParallelism(), memoryLimit: process.constrainedMemory(), load,
    postgres: (await pool.query("show server_version")).rows[0].server_version,
    scope: "Loopback GET /projects through SDK including JSON decode. One signed-in account.",
    elapsedMs, combinedNodeCpuMs: (user + system) / 1000, eventLoopUtilization,
    clients: clients.length, visibleProjects: ids.size, warmupRequests: 40,
    requestsPerRun: 200, failures: 0, p95Ms, medianMs, budgetMs: 250,
  }
  await writeFile("evidence/projects.json", JSON.stringify(report, null, 2))
  console.log("Project picker", report)
  assert.ok(medianMs <= report.budgetMs, "median p95 exceeded 250 ms")
}
