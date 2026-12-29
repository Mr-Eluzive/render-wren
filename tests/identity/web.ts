import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import type { createAgent } from "@ui-sdk/react/agent"
import type axe from "axe-core"
import { chromium, type Page } from "playwright"
import { preview } from "vite"
import type { components } from "../../packages/sdk/index.ts"
import { inspectHistory, type SavedRun } from "../ingest/web.ts"

declare global {
  interface Window {
    axe: typeof axe
    agent: ReturnType<typeof createAgent>
  }
}

export function startWeb(origin: string, demo = false) {
  return preview({
    configFile: false, build: { outDir: resolve("apps/web/dist") },
    preview: {
      host: "127.0.0.1", port: demo ? 5174 : 0, strictPort: true,
      proxy: { "/api": { target: origin, changeOrigin: false } }, cors: false,
    },
  })
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `evidence/access/${name}.png`, fullPage: true })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve("axe-core") })
  const violations = await page.evaluate(async () =>
    (await window.axe.run()).violations.map(v => [v.id, v.nodes.map(n => n.target)]))
  assert.deepEqual(violations, [], name)
}

const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true })

async function signIn(page: Page, url: string, account: components["schemas"]["Login"]) {
  await page.goto(url)
  const email = page.getByLabel("Email", { exact: true })
  await email.waitFor()
  if (account.email === "operator@example.test") await capture(page, "sign-in")
  const ok = await page.evaluate(async value =>
    (await window.agent.act({ steps: [{ ref: "Email", action: "setValue", args: [value] }] })).ok,
  account.email)
  assert.ok(ok)
  assert.equal(await email.inputValue(), account.email)
  const password = page.getByLabel("Password", { exact: true })
  await password.fill(account.password)
  assert.ok(await page.evaluate(() =>
    window.agent.snapshot().some(c => c.label === "Password" && c.value === "[redacted]")))
  const signedIn = page.waitForResponse(r => r.url() === `${url}api/v1/session` && r.request().method() === "POST")
  await password.press("Enter")
  const response = await signedIn
  assert.equal(response.status(), 200, "Browser login failed")
  assert.ok((await page.context().cookies()).some(c => c.name === "__Host-renderwren"), "Expected secure session cookie")
  await heading(page, "My projects").waitFor()
}

async function navigateWorkspace(page: Page) {
  const header = await page.getByRole("banner").elementHandle()
  assert.ok(header)
  const search = page.getByLabel("Search projects")
  await search.fill("Buttons")
  const refreshed = page.waitForResponse("**/api/v1/projects")
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await refreshed
  assert.equal(await search.inputValue(), "Buttons")
  const gate = Promise.withResolvers<void>()
  const directory = "**/api/v1/directory"
  await page.route(directory, async route => {
    await gate.promise
    await route.continue()
  }, { times: 1 })
  try {
    const requested = page.waitForRequest(directory)
    await link(page, "Administration").click()
    await requested
    assert.ok(await heading(page, "My projects").isVisible(), "The previous view should stay visible during navigation")
    assert.ok(await header.isVisible(), "Navigation should keep the masthead mounted")
  } finally {
    gate.resolve()
  }
  await heading(page, "Accounts").waitFor()
  await link(page, "Teams").click()
  await heading(page, "Teams").waitFor()
  await page.goBack()
  await heading(page, "Accounts").waitFor()
  await page.goForward()
  await heading(page, "Teams").waitFor()
  assert.ok(await header.evaluate(node => node === document.querySelector("header")))
  assert.ok(await heading(page, "Administration").evaluate(node => node === document.activeElement))
  console.log("Slow navigation, Back and Forward preserved the document and masthead")
}

async function maintainProject(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await link(page, "Projects").click()
  await page.getByLabel("Project name").fill("Navigation")
  await button("Create project").click()
  await heading(page, "Navigation").waitFor()
  await link(page, "Project settings").click()
  await button("Add grant").click()
  await page.getByRole("combobox", { name: "Person or team" }).click()
  await page.getByRole("option", { name: "Design (team)" }).click()
  await button("Grant access").click()
  await button("Edit Design").waitFor()
  await capture(page, "grants")
  await button("Remove grant for operator@example.test").click()
  await button("Confirm remove").click()
  await page.getByRole("alert").getByText(/without an active maintainer/).waitFor()
  await button("Cancel").click()
  await link(page, "Tokens").click()
  await button("New token").click()
  await page.getByLabel("Token name").fill("Build")
  await button("Create token").click()
  const secret = page.getByRole("dialog").locator("code")
  const original = await secret.innerText()
  assert.ok(original.length > 30)
  await button("Done").click()
  await button("Rotate Build").click()
  await button("Confirm rotate").click()
  const replacement = await secret.innerText()
  assert.ok(replacement.length > 30 && replacement !== original)
  assert.ok(await secret.evaluate(code => !JSON.stringify(window.agent.snapshot()).includes(code.textContent!)))
  await button("Done").click()
  await button("Revoke Build").click()
  await button("Confirm revoke").click()
  await page.getByText("No project tokens yet.").waitFor()
  await link(page, "Audit log").click()
  await page.getByText("token rotated", { exact: true }).waitFor()
  assert.equal(await page.getByRole("listitem").filter({ hasText: "Build" }).count(), 3)
  await capture(page, "project-audit")
  await button("Sign out").click()
  await heading(page, "Sign in").waitFor()
  console.log("Created a project, added a team grant, protected its last maintainer and rotated and revoked a token in Chromium")
}

export async function verifyBrowser(origin: string, operator: components["schemas"]["Login"],
  ada: components["schemas"]["Login"], cards: string, joinTeam: () => Promise<void>, run: SavedRun) {
  const web = await startWeb(origin)
  const url = web.resolvedUrls!.local[0]
  const failures: string[] = []
  try {
    await mkdir("evidence/access", { recursive: true })
    const browser = await chromium.launch()
    try {
      const pages = await Promise.all([1280, 390].map(async width => {
        const page = await browser.newPage({ viewport: { width, height: 800 } })
        page.setDefaultTimeout(10_000)
        page.on("pageerror", e => failures.push(e.name))
        await page.route("**/*", route => {
          if (route.request().url().startsWith(url)) return route.continue()
          failures.push("external request")
          return route.abort()
        })
        await signIn(page, url, ada)
        await link(page, "Buttons").waitFor()
        assert.equal(await link(page, "Cards").count(), 0)
        assert.match(await page.locator("main").innerText(), /viewer/i)
        await capture(page, `direct-${width}`)
        return page
      }))
      const cookies = await Promise.all(pages.map(async page =>
        (await page.context().cookies()).find(c => c.name === "__Host-renderwren")?.value))
      assert.ok(cookies.every(Boolean) && cookies[0] !== cookies[1])
      await joinTeam()
      for (const page of pages) {
        await page.reload()
        await link(page, "Cards").waitFor()
        const content = await page.locator("main").innerText()
        assert.match(content, /Design/)
        assert.match(content, /reviewer/i)
        await capture(page, `joined-${page.viewportSize()!.width}`)
        await link(page, "Cards").press("Enter")
        await heading(page, "Cards").waitFor()
        assert.equal(new URL(page.url()).pathname, `/projects/${cards}`)
        assert.equal((await page.request.get(`${url}api/v1/projects/${cards}/review-access`)).status(), 204)
        await inspectHistory(page, run, capture)
      }
      const admin = await browser.newPage()
      admin.setDefaultTimeout(10_000)
      await signIn(admin, url, operator)
      await navigateWorkspace(admin)
      const remove = admin.getByRole("button", { name: `Remove ${ada.email} from Design` })
      await remove.waitFor()
      await capture(admin, "team")
      await remove.click()
      const dialog = admin.getByRole("alertdialog")
      await dialog.getByRole("button", { name: "Cancel" }).click()
      assert.ok(await remove.evaluate(button => document.activeElement === button))
      const active = pages[0]
      await active.locator(`a[href="/runs/${run.id}"]`).click()
      await heading(active, "Illustrated card").waitFor()
      const resume = Promise.withResolvers<void>()
      const rechecking = active.waitForRequest("**/api/v1/session")
      await active.route("**/api/v1/session", async route => {
        await resume.promise
        await route.continue()
      }, { times: 1 })
      await remove.press("Enter")
      const removed = admin.waitForResponse(r => r.request().method() === "DELETE" && r.url().includes("/members/"))
      await dialog.getByRole("button", { name: "Confirm remove" }).click()
      assert.equal((await removed).status(), 204)
      await remove.waitFor({ state: "hidden" })
      try {
        await rechecking
        await active.getByRole("link", { name: /Compact card/ }).click()
        await heading(active, "Compact card").waitFor()
      } finally {
        resume.resolve()
      }
      await heading(active, "Run unavailable").waitFor()
      assert.doesNotMatch(await active.locator("main").innerText(), /Compact card|Field guide/)
      console.log("Changing cases during a revoked run refresh discarded the previous evidence")
      await active.goBack()
      await heading(active, "Run unavailable").waitFor()
      await active.goBack()
      await heading(active, "Project unavailable").waitFor()
      for (const page of pages) {
        const detail = `${url}api/v1/projects/${cards}`
        assert.equal((await page.request.get(detail)).status(), 404)
        assert.equal((await page.request.get(`${url}api/v1/runs/${run.id}/artifacts/${run.digest}`)).status(), 404)
        const response = page.waitForResponse(detail)
        await page.evaluate(() => window.dispatchEvent(new Event("focus")))
        assert.equal((await response).status(), 404)
        await heading(page, "Project unavailable").waitFor()
        assert.doesNotMatch(await page.locator("body").innerText(), /Cards/)
        await page.reload()
        await heading(page, "Project unavailable").waitFor()
        await capture(page, `revoked-${page.viewportSize()!.width}`)
        await page.goto(url)
        await link(page, "Buttons").waitFor()
        assert.equal(await link(page, "Cards").count(), 0)
        const content = await page.locator("main").innerText()
        assert.match(content, /viewer/i)
        assert.doesNotMatch(content, /Design|reviewer/i)
      }
      await maintainProject(admin)
      assert.deepEqual(failures, [])
      console.log("Chromium", browser.version(), "two active Ada sessions lost Cards and retained Buttons viewer access")
    } finally {
      await browser.close()
    }
  } finally {
    await web.close()
  }
}
