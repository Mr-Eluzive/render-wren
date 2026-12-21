import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, loadavg, release, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { diskStore, type Evidence } from "../../packages/storage/index.ts";
import { evidence, screenshot } from "./fixtures.ts";

const project = "3486004d-ee12-47e1-a017-d9e87c3be622";
const writers = 4;
const budgetKiB = 128 * 1024;
const count = 100;

async function writeBatch() {
  assert.match(basename(process.cwd()), /^wren-perf-[a-zA-Z0-9]{6}$/);
  const images: Evidence[] = JSON.parse(await readFile("images.json", "utf8"));
  const store = diskStore("output");
  const startKiB = process.memoryUsage.rss() / 1024;
  const cpu = process.cpuUsage();
  const start = performance.now();
  await Promise.all(Array.from({ length: writers }, async (_, lane) => {
    for (let i = lane; i < images.length; i += writers) {
      await store.putVerified(project, images[i], createReadStream(`input/${i}.png`));
    }
  }));
  const elapsedMs = performance.now() - start;
  const { user, system } = process.cpuUsage(cpu);
  const { maxRSS, fsRead, fsWrite } = process.resourceUsage();
  return { startKiB, peakKiB: maxRSS, growthKiB: maxRSS - startKiB, elapsedMs, cpuMs: (user + system) / 1000,
    fsRead, fsWrite, ...process.memoryUsage() };
}

async function exercise(root: string) {
  const input = join(root, "input");
  const output = join(root, "output");
  await mkdir(input);
  const images: Evidence[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = screenshot(i + 1);
    images.push(evidence(bytes));
    await writeFile(join(input, `${i}.png`), bytes);
  }
  assert.equal(new Set(images.map(image => image.sha256)).size, count);
  await writeFile(join(root, "images.json"), JSON.stringify(images));

  async function run() {
    await mkdir(output);
    const { stdout } = await promisify(execFile)(process.execPath, [import.meta.filename, "write"], { cwd: root });
    const sample: Awaited<ReturnType<typeof writeBatch>> = JSON.parse(stdout);
    const dir = join(output, project);
    assert.equal((await readdir(dir)).length, count);
    for (const image of images) {
      assert.deepEqual(evidence(await readFile(join(dir, image.sha256))), image);
    }
    await rm(output, { recursive: true });
    return sample;
  }

  const load = loadavg();
  const warmup = await run();
  const samples = [];
  for (let i = 0; i < 5; i++) samples.push(await run());
  const growth = samples.map(sample => sample.growthKiB).sort((a, b) => a - b);
  const report = {
    commit: process.env.COMMIT, image: process.env.MIRROR, node: process.version,
    os: `${process.platform} ${release()} ${process.arch}`, cpu: cpus()[0].model,
    parallelism: availableParallelism(), memoryLimit: process.constrainedMemory(), load,
    scope: "Fresh Node process per batch. Peak RSS less initial RSS. Input reads and durable PNG writes included.",
    writers, count, dimensions: "1280x720", bytesPerBatch: images.reduce((sum, item) => sum + item.bytes, 0),
    failures: 0, warmup, samples, medianKiB: growth[2], rangeKiB: [growth[0], growth[4]], budgetKiB,
  };
  await mkdir("evidence", { recursive: true });
  await writeFile("evidence/storage-perf.json", JSON.stringify(report, null, 2));
  console.log("Verified all 100 files per batch. Additional peak RSS in KiB", { growth, median: growth[2], budgetKiB });
  assert.ok(growth[4] <= budgetKiB, "storage exceeded 128 MiB additional peak RSS");
}

if (process.argv[2] === "write") {
  console.log(JSON.stringify(await writeBatch()));
} else {
  const root = await mkdtemp(join(tmpdir(), "wren-perf-"));
  try {
    await exercise(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
