import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import type axe from "axe-core"
import { chromium, type Page } from "playwright"
import { preview } from "vite"
import { withVariant } from "./variants.ts"

declare global {
  interface Window {
    axe: typeof axe
    __STORYBOOK_ADDONS_CHANNEL__?: {
      last(event: "storyFinished"): [{ storyId: string, status: string }] | undefined
      last(event: "playFunctionThrewException"): [Error] | undefined
    }
  }
}

const evidence = resolve("../../evidence/storybook")
const axeScript = createRequire(import.meta.url).resolve("axe-core")
const control = "button--icon-only"
const expected = [
  "button--primary", "button--secondary", "button--disabled", control,
  "card--illustrated", "card--compact", "card--long-name", "card--missing-illustration",
  "dialog--closed", "dialog--open", "dialog--incomplete", "dialog--populated",
  "input--empty", "input--filled", "input--invalid", "input--read-only",
  "status--loading", "status--ready", "status--empty", "status--error",
].sort()

async function serve(directory: string, drive: (origin: string) => Promise<void>) {
  const server = await preview({
    configFile: false, build: { outDir: resolve(directory) },
    preview: { host: "127.0.0.1", port: 0 },
  })
  try {
    await drive(server.resolvedUrls!.local[0])
  } finally {
    await server.close()
  }
}

async function inventory(origin: string) {
  const index = await (await fetch(`${origin}index.json`)).json()
  const entries: { type: string, id: string }[] = Object.values(index.entries)
  return entries.filter(entry => entry.type === "story").map(entry => entry.id).sort()
}

async function scan(page: Page) {
  await page.addScriptTag({ path: axeScript })
  return page.evaluate(async () => {
    const { violations } = await window.axe.run()
    return violations.map(v => v.id).sort()
  })
}

const story = (origin: string, id: string) => `${origin}iframe.html?viewMode=story&id=${id}`

async function waitForStory(page: Page, id: string) {
  const result = await page.waitForFunction(storyId => {
    const channel = window.__STORYBOOK_ADDONS_CHANNEL__
    const finished = channel?.last("storyFinished")?.[0]
    if (finished?.storyId !== storyId) return false
    return {
      status: finished.status,
      error: channel?.last("playFunctionThrewException")?.[0].message,
    }
  }, id)
  const finished = await result.jsonValue()
  assert.ok(finished)
  const { status, error } = finished
  if (error !== undefined) throw new Error(`Play failed for ${id}: ${error}`)
  assert.equal(status, "success", id)
}

async function capture(page: Page, url: string, id: string, name: string) {
  await page.goto(url)
  if (new URL(url).pathname === "/iframe.html") await waitForStory(page, id)
  await page.locator(`[data-case="${id}"]`).waitFor({ state: "attached" })
  if (id === "dialog--open") await page.getByRole("dialog").waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(image => image.decode()))
  })
  const png = await page.screenshot({ path: `${evidence}/${name}.png`, caret: "hide" })
  const left = id === control ? await page.getByRole("button").evaluate(el => el.getBoundingClientRect().left) : null
  const rules = await scan(page)
  return { png, rules, left }
}

async function interactions(page: Page, app: string) {
  const card = page.getByRole("article")
  const wide = await card.evaluate(el => el.clientWidth)
  await page.getByRole("radio", { name: "Narrow" }).click()
  assert.ok(await card.evaluate(el => el.clientWidth) < wide)
  await page.getByRole("link", { name: "Long name" }).click()
  await page.locator('[data-case="card--long-name"]').waitFor()
  assert.equal(await page.getByRole("link", { name: "Open standalone" }).getAttribute("href"), "/case/card--long-name")
  await page.goto(`${app}case/dialog--closed`)
  const trigger = page.getByRole("button", { name: "Record sighting" })
  await trigger.press("Enter")
  const dialog = page.getByRole("dialog")
  await dialog.waitFor()
  for (const key of ["Tab", "Shift+Tab", "Escape"]) {
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)))
    await page.keyboard.press(key)
  }
  await dialog.waitFor({ state: "hidden" })
  assert.ok(await trigger.evaluate(el => el === document.activeElement))
  const save = dialog.getByRole("button", { name: "Save sighting" })
  await trigger.click()
  await save.click()
  assert.equal(await dialog.locator("input:invalid").count(), 2)
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(await page.getByRole("status").count(), 0)
  await trigger.click()
  await dialog.getByRole("textbox", { name: "Species" }).fill("Wren")
  await dialog.getByRole("textbox", { name: "Location" }).fill("Asheville")
  await save.click()
  await page.getByText("Sighting recorded.").waitFor()
  await page.goto(`${app}case/input--empty`)
  const input = page.getByRole("textbox", { name: "Species" })
  await input.waitFor()
  const result = await page.evaluate(async () => {
    const { agent } = window
    const labels = agent.snapshot().filter(c => !c.offPage).map(c => c.label)
    const action = await agent.act({ steps: [{ ref: "Species", action: "setValue", args: ["Wren"] }] })
    return { labels, ok: action.ok }
  })
  assert.ok(result.labels.includes("Species") && result.labels.every(Boolean) && result.ok)
  assert.equal(await input.inputValue(), "Wren")
  console.log("Card reflow, dialog focus, Escape, cancel, save and agent input passed")
}

await mkdir(evidence, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1,
    locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce",
  })
  page.setDefaultTimeout(10_000)
  const external: string[] = []
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  page.on("console", event => {
    if (event.type() === "error") errors.push(event.text().split("\n")[0])
  })
  await page.route("**/*", route => {
    const url = new URL(route.request().url())
    if (url.hostname === "127.0.0.1") return route.continue()
    external.push(url.origin)
    return route.abort()
  })
  console.log("Chromium", browser.version())
  await serve("dist", async app => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 720 })
      await page.goto(app)
      await page.locator("main").waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: `${evidence}/gallery-${width}.png`, fullPage: true })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      assert.deepEqual(await scan(page), [], `gallery ${width}`)
    }
    await interactions(page, app)
    await serve("storybook-static", async base => {
      const ids = await inventory(base)
      assert.deepEqual(ids, expected)
      await writeFile(`${evidence}/ids.json`, JSON.stringify(ids, null, 2))
      const snapshots = new Map<string, Buffer>()
      for (const id of ids) {
        const a = await capture(page, `${app}case/${id}`, id, `app-${id}`)
        const b = await capture(page, story(base, id), id, `story-${id}`)
        assert.deepEqual(a.rules, [], `app ${id}`)
        assert.deepEqual(b.rules, [], `story ${id}`)
        assert.ok(a.png.equals(b.png), `app and Storybook pixels differ for ${id}`)
        snapshots.set(id, b.png)
        console.log(id, "identical PNGs, no axe violations")
      }
      for (const id of ids) {
        const repeat = await capture(page, story(base, id), id, `repeat-${id}`)
        assert.deepEqual(repeat.rules, [], `rerun ${id}`)
        assert.ok(repeat.png.equals(snapshots.get(id)!), `unstable story ${id}`)
      }
      console.log("Unmodified Storybook rerun matches every case")

      const before = await capture(page, story(base, control), control, "baseline")
      let shifted: Buffer | undefined
      for (const patches of [["pixel"], ["label"], ["pixel", "label"], ["inventory"], ["play"]]) {
        await withVariant(patches, build => serve(build, async origin => {
          const current = await inventory(origin)
          if (patches.includes("inventory")) {
            assert.deepEqual(current.filter(id => !ids.includes(id)), ["button--added"])
            assert.deepEqual(ids.filter(id => !current.includes(id)), ["button--secondary"])
          } else {
            assert.deepEqual(current, ids)
            if (patches.includes("play")) {
              const id = "dialog--open"
              await assert.rejects(capture(page, story(origin, id), id, "play"), /Play failed for dialog--open: Seeded play failure/)
              assert.equal(errors.pop(), "Error: Seeded play failure")
              assert.ok(await page.getByRole("dialog").isVisible())
              console.log("Capture rejected Seeded play failure after the dialog opened")
            } else {
              const after = await capture(page, story(origin, control), control, patches.join("-"))
              assert.equal(!after.png.equals(before.png), patches.includes("pixel"))
              assert.equal(after.left! - before.left!, patches.includes("pixel") ? 1 : 0)
              assert.deepEqual(after.rules, patches.includes("label") ? ["button-name"] : [])
              if (patches.length === 2) assert.ok(shifted?.equals(after.png), "label changed pixels")
              else if (patches.includes("pixel")) shifted = after.png
            }
          }
          console.log("Observed expected change:", patches.join(" + "))
        }))
      }
      const restored = await capture(page, story(base, control), control, "restored")
      assert.deepEqual(restored.rules, [])
      assert.ok(restored.png.equals(before.png))
      console.log("Restored baseline matches, button-name cleared")
    })
  })
  assert.deepEqual(external, [], "unexpected external requests")
  assert.deepEqual(errors, [], "unexpected browser errors")
} finally {
  await browser.close()
}
