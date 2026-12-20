import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { availableParallelism, cpus, loadavg, release, totalmem } from "node:os"
import seed from "../../fixtures/neutral/success.json" with { type: "json" }
import { validateManifest } from "../../packages/contracts/manifest.ts"

const cases = Array.from({ length: 1_000 }, (_, i) => ({
  ...seed.cases[0], id: `case-${i}`,
}))
const expected = cases.map(({ id, mode, viewport }) => JSON.stringify([id, mode, viewport]))
const manifest = { ...seed, inventory: { complete: true, expected }, cases }
const invalid = structuredClone(manifest)
invalid.cases.at(-1)!.id = cases[0].id
assert.ok(validateManifest(invalid), "validator missed the final duplicate case")

const budgetMs = 500
const warmup = 5
const samples = []
for (let i = -warmup; i < 5; i++) {
  const input = structuredClone(manifest)
  const cpu = process.cpuUsage()
  const start = performance.now()
  const result = validateManifest(input)
  const elapsedMs = performance.now() - start
  const { user, system } = process.cpuUsage(cpu)
  assert.equal(result, null)
  if (i >= 0) samples.push({ elapsedMs, cpuMs: (user + system) / 1000 })
}
const times = samples.map(s => s.elapsedMs).sort((a, b) => a - b)
const report = {
  commit: process.env.COMMIT, image: process.env.MIRROR, node: process.version,
  os: `${process.platform} ${release()} ${process.arch}`, cpu: cpus()[0].model,
  parallelism: availableParallelism(), memory: totalmem(), memoryLimit: process.constrainedMemory(), load: loadavg(),
  dataset: "neutral/success.json, first case with distinct IDs",
  cases: cases.length, bytes: Buffer.byteLength(JSON.stringify(manifest)),
  scope: "validateManifest on parsed input, including inventory and profile checks",
  warmup, samples, medianMs: times[2], rangeMs: [times[0], times.at(-1)],
  budgetMs, failures: 0,
}
await mkdir("evidence", { recursive: true })
await writeFile("evidence/perf.json", JSON.stringify(report, null, 2))
console.log(report)
assert.ok(report.medianMs <= budgetMs, `median exceeded ${budgetMs} ms`)
