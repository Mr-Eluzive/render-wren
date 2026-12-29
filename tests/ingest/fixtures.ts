import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";
import example from "../../fixtures/neutral/success.json" with { type: "json" };
import { createClient, type ManifestV1 } from "../../packages/sdk/index.ts";
import { evidence } from "../storage/fixtures.ts";

type Client = ReturnType<typeof createClient>;
export const branch = "feature/cards";
export const suite = "Field guide";

export async function issue(admin: Client, p: string, name: string) {
  const result = await admin.POST("/api/v1/projects/{p}/tokens", { params: { path: { p } }, body: { name } });
  assert.equal(result.response.status, 201);
  assert.ok(result.data);
  return result.data;
}

export function manifest(images: Buffer[], names: string[], gitBranch = branch): ManifestV1 {
  const cases: ManifestV1["cases"] = images.map((bytes, i) => ({
    id: names[i], mode: "light", viewport: "1280x720", status: "captured", image: evidence(bytes),
    scan: { status: "ok", issues: [], incomplete: [] },
  }));
  return {
    ...example, version: 1, environment: { ...example.environment, motion: "reduce" },
    git: { ...example.git, branch: gitBranch }, suite, cases,
    inventory: { complete: true, expected: cases.map(c => JSON.stringify([c.id, c.mode, c.viewport])) },
  };
}

async function snapshots(ids: string[]) {
  const app = await preview({
    configFile: false, build: { outDir: resolve("apps/reference/dist") },
    preview: { host: "127.0.0.1", port: 0 },
  });
  try {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const images = [];
      for (const id of ids) {
        await page.goto(`${app.resolvedUrls!.local[0]}case/${id}`);
        await page.locator(`[data-case="${id}"]`).waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map(image => image.decode()));
        });
        images.push(await page.screenshot());
      }
      return images;
    } finally {
      await browser.close();
    }
  } finally {
    await app.close();
  }
}

export async function seedHistory(origin: string, admin: Client, project: string) {
  const { secret } = await issue(admin, project, "Reference captures");
  const client = createClient(origin, secret);
  const names = ["Illustrated card", "Compact card", "Long species name"];
  const images = await snapshots(["card--illustrated", "card--compact", "card--long-name"]);
  const submissions = [];
  for (const gitBranch of ["main", "fix/spacing", branch]) {
    const body = manifest(images, names, gitBranch);
    if (gitBranch === branch) {
      const card = body.cases[1];
      assert.ok(card.status === "captured" && card.scan.status === "ok");
      card.scan.issues.push({
        rule: "color-contrast", target: [".species-name"], impact: "serious",
        help: "Example finding. Increase the contrast of the species name.",
      });
    }
    const post = await client.POST("/api/v1/projects/{p}/runs", {
      body, params: { path: { p: project }, header: { "Idempotency-Key": randomUUID() } },
    });
    assert.equal(post.response.status, 201);
    assert.ok(post.data);
    const r = post.data.id;
    submissions.push(r);
    for (const image of gitBranch === "fix/spacing" ? images.slice(0, 1) : images) {
      const upload = await client.PUT("/api/v1/runs/{r}/artifacts/{digest}", {
        params: { path: { r, digest: evidence(image).sha256 } },
        headers: { "Content-Type": "image/png" }, body: new Blob([new Uint8Array(image)]),
      });
      assert.equal(upload.response.status, 204, upload.error?.code);
    }
    if (gitBranch !== "fix/spacing") {
      const done = await client.POST("/api/v1/runs/{r}/complete", { params: { path: { r } } });
      assert.equal(done.response.status, 202);
    }
  }
  return { id: submissions[2], digest: evidence(images[0]).sha256 };
}
