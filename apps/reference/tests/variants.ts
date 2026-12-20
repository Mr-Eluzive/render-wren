import { execFile } from "node:child_process"
import { cp, mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { promisify } from "node:util"

const exec = promisify(execFile)

export async function withVariant(patches: string[], check: (build: string) => Promise<void>) {
  const cwd = await mkdtemp(join(tmpdir(), "wren-"))
  try {
    for (const file of ["package.json", "tsconfig.json", "vite.config.ts", ".storybook", "public", "src"]) {
      await cp(file, join(cwd, file), { recursive: true })
    }
    await symlink(resolve("node_modules"), join(cwd, "node_modules"), "dir")
    for (const patch of patches) {
      await exec("git", ["apply", "--no-index", "-p3", resolve(`tests/patches/${patch}.patch`)], { cwd })
    }
    await exec(resolve("node_modules/.bin/storybook"), ["build", "--quiet", "--disable-telemetry"], {
      cwd, timeout: 120_000,
    })
    await check(join(cwd, "storybook-static"))
  } finally {
    await rm(cwd, { force: true, recursive: true })
  }
}
