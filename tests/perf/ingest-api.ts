import assert from "node:assert/strict";
import { basename } from "node:path";
import { performance } from "node:perf_hooks";
import { Pool } from "pg";
import { createServer } from "../../apps/api/identity/server.ts";
import { diskStore } from "../../packages/storage/index.ts";

assert.ok(process.send && process.env.DATABASE_URL);
assert.match(basename(process.cwd()), /^wren-ingest-[a-zA-Z0-9]{6}$/);
const orphaned = () => process.exit(1);
process.once("disconnect", orphaned);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const server = createServer(pool, diskStore(process.cwd()));
const origin = await server.listen({ host: "127.0.0.1", port: 0 });
const startKiB = process.memoryUsage.rss() / 1024;
const initial = process.resourceUsage();
const loop = performance.eventLoopUtilization();
const start = performance.now();

function counters() {
  const usage = process.resourceUsage();
  return {
    startKiB, initialPeakKiB: initial.maxRSS, peakKiB: usage.maxRSS, growthKiB: usage.maxRSS - startKiB,
    elapsedMs: performance.now() - start,
    userMs: (usage.userCPUTime - initial.userCPUTime) / 1000,
    systemMs: (usage.systemCPUTime - initial.systemCPUTime) / 1000,
    eventLoopUtilization: performance.eventLoopUtilization(loop).utilization,
    fsRead: usage.fsRead - initial.fsRead, fsWrite: usage.fsWrite - initial.fsWrite,
    voluntaryContextSwitches: usage.voluntaryContextSwitches - initial.voluntaryContextSwitches,
    involuntaryContextSwitches: usage.involuntaryContextSwitches - initial.involuntaryContextSwitches,
  };
}
export type ApiCounters = ReturnType<typeof counters>;

process.once("message", async () => {
  const measured = counters();
  await server.close();
  await pool.end();
  process.off("disconnect", orphaned);
  process.send!(measured, () => process.disconnect());
});
process.send(origin);
