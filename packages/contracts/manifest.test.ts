import assert from "node:assert/strict";
import { test } from "node:test";
import success from "../../fixtures/neutral/success.json" with { type: "json" };
import duplicate from "../../fixtures/neutral/duplicate-key.json" with { type: "json" };
import failedScan from "../../fixtures/neutral/failed-scan.json" with { type: "json" };
import wrongVersion from "../../fixtures/neutral/wrong-version.json" with { type: "json" };
import missing from "../../fixtures/neutral/missing-case.json" with { type: "json" };
import { validateManifest } from "./manifest.ts";

test("neutral fixtures distinguish capture evidence from malformed submissions", () => {
  assert.equal(validateManifest(success), null);
  assert.equal(validateManifest(failedScan), null);
  assert.equal(validateManifest(duplicate), "DUPLICATE_KEY");
  assert.equal(validateManifest(wrongVersion), "UNSUPPORTED_VERSION");
  assert.equal(validateManifest(missing), "MISSING_CASE");
});

const captured = success.cases[0];
const failed = { id: "save", mode: "light", viewport: "1280x720", status: "failed", error: "Timeout" };

test("each outcome has exactly the fields for its case and scan status", () => {
  const issue = { rule: "label", target: ["#email"], impact: "serious", help: "Add a label" };
  const scan = { status: "ok", issues: [issue], incomplete: [{ ...issue, impact: null }] };
  assert.equal(validateManifest({ ...success, cases: [{ ...captured, scan }] }), null);
  assert.equal(validateManifest({ ...success, cases: [failed] }), null);
  for (const outcome of [
    { ...captured, scan: undefined },
    { ...captured, scan: { status: "ok", issues: [] } },
    { ...captured, scan: { ...scan, incomplete: [{ ...issue, impact: "unknown" }] } },
    { ...captured, scan: { ...scan, status: "failed", error: "Timeout" } },
    { ...failed, image: captured.image },
    { ...failed, error: " " },
  ]) {
    assert.equal(validateManifest({ ...success, cases: [outcome] }), "INVALID_MANIFEST");
  }
});

test("the profile binds only the allowlisted rendering inputs, independent of key order", () => {
  const environment = Object.fromEntries(Object.entries(success.environment).reverse());
  assert.equal(validateManifest({ ...success, environment, producer: "other@2.0.0" }), null);
  assert.equal(validateManifest({ ...success, producer: "other" }), "INVALID_MANIFEST");
  assert.equal(validateManifest({ ...success, environment: { ...environment, TOKEN: "secret" } }), "INVALID_MANIFEST");
  assert.equal(validateManifest({ ...success, environment: { ...environment, locale: "fr" } }), "PROFILE_HASH_MISMATCH");
});

test("inventory requires the exact canonical set even when discovery was incomplete", () => {
  const expected = success.inventory.expected;
  const other = { ...failed, id: 'save,"as"', viewport: "375x812" };
  const key = '["save,\\"as\\"","light","375x812"]';
  const cases = [captured, other];
  const inventory = { complete: false, expected: [key, ...expected] };
  assert.equal(validateManifest({ ...success, inventory, cases }), null);
  assert.equal(validateManifest({ ...success, inventory }), "MISSING_CASE");
  assert.equal(validateManifest({ ...success, cases }), "UNEXPECTED_CASE");
  assert.equal(validateManifest({ ...success, inventory: { ...inventory, expected: [...expected, ...expected] } }), "DUPLICATE_KEY");
  assert.equal(validateManifest({ ...success, inventory: { ...inventory, expected: [] }, cases: [] }), "INVALID_MANIFEST");
});

test("PNG metadata must be bounded and consistent for each digest", () => {
  for (const change of [{ bytes: 0 }, { bytes: 33554433 }, { mediaType: "image/jpeg" }, { sha256: "abc" }, { path: "file" }]) {
    const image = { ...captured.image, ...change };
    assert.equal(validateManifest({ ...success, cases: [{ ...captured, image }] }), "INVALID_MANIFEST");
  }
  const dark = { ...captured, mode: "dark", image: { ...captured.image, bytes: 42 } };
  assert.equal(validateManifest({ ...missing, cases: [captured, dark] }), "INCONSISTENT_EVIDENCE");
});

test("case and byte limits apply to parsed manifests", () => {
  assert.equal(validateManifest({ ...success, cases: Array(5001).fill(captured) }), "INVALID_MANIFEST");
  const cases = Array.from({ length: 3000 }, (_, i) => ({ ...failed, id: `${i}`, error: "é".repeat(2048) }));
  const expected = cases.map(({ id, mode, viewport }) => JSON.stringify([id, mode, viewport]));
  const manifest = { ...success, inventory: { complete: true, expected }, cases };
  assert.equal(validateManifest(manifest), "MANIFEST_TOO_LARGE");
});
