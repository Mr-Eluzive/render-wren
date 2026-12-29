import assert from "node:assert/strict";
import type { Page } from "playwright";
import { branch, suite } from "./fixtures.ts";

export type SavedRun = { id: string; digest: string };

export async function inspectHistory(page: Page, run: SavedRun, capture: (page: Page, name: string) => Promise<void>) {
  const width = page.viewportSize()!.width;
  const input = page.getByLabel("Branch", { exact: true });
  await input.waitFor();
  const link = page.locator(`a[href="/runs/${run.id}"]`);
  await link.waitFor();
  await capture(page, `history-${width}`);
  const header = await page.locator("header").elementHandle();
  const ok = await page.evaluate(async value =>
    (await window.agent.act({ steps: [{ ref: "Branch", action: "setValue", args: [value] }] })).ok, branch);
  assert.ok(ok);
  assert.equal(await input.inputValue(), branch);
  const sha = page.getByLabel("Commit SHA", { exact: true });
  await sha.fill("0123456789AB");
  const status = page.getByRole("combobox", { name: "Status" });
  await status.click();
  await page.getByRole("option", { name: "Queued", exact: true }).click();
  const filtered = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname.endsWith("/runs") && url.searchParams.get("branch") === branch;
  });
  await page.getByRole("button", { name: "Apply filters" }).click();
  assert.equal((await filtered).status(), 200);
  await page.getByText("fix/spacing", { exact: true }).waitFor({ state: "hidden" });
  assert.ok(await header?.isVisible());
  assert.equal(new URL(page.url()).searchParams.get("branch"), branch);
  await page.reload();
  await link.waitFor();
  assert.equal(await input.inputValue(), branch);
  assert.equal(await sha.inputValue(), "0123456789ab");
  assert.equal(new URL(page.url()).searchParams.get("status"), "queued");
  assert.match(await status.innerText(), /Queued/);
  assert.doesNotMatch(await page.locator("main").innerText(), /fix\/spacing/);
  assert.equal(await page.locator('a[href^="/runs/"]').count(), 1);
  const imagePath = `/api/v1/runs/${run.id}/artifacts/${run.digest}`;
  const image = page.waitForResponse(r => new URL(r.url()).pathname === imagePath);
  await link.press("Enter");
  await page.getByRole("heading", { name: suite, exact: true }).waitFor();
  const response = await image;
  assert.equal(response.status(), 200);
  assert.match(response.headers()["cache-control"], /no-store/);
  await page.locator("main img").first().evaluate(async el => (el as HTMLImageElement).decode());
  await capture(page, `run-${width}`);
  const masthead = await page.locator("header").elementHandle();
  await page.getByRole("link", { name: /Compact card/ }).click();
  await page.getByText("color-contrast", { exact: true }).waitFor();
  assert.ok(await masthead?.isVisible());
  assert.equal(new URL(page.url()).searchParams.get("case"), "Compact card");
  await page.reload();
  await page.getByText("color-contrast", { exact: true }).waitFor();
  await page.goBack();
  await page.getByRole("heading", { name: "Illustrated card", exact: true }).waitFor();
  await page.goBack();
  await link.waitFor();
  assert.equal(await input.inputValue(), branch);
  console.log(`Chromium ${width}px preserved ${branch} on reload and Back. The run loaded a protected screenshot.`);
}
