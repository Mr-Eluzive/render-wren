import { hash } from "node:crypto";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ManifestV1 } from "../sdk/index.ts";
import schema from "./manifest.schema.json" with { type: "json" };

export const manifestByteLimit = 8 * 1024 * 1024;
const matchesSchema = new Ajv2020({ strict: true, ownProperties: true }).compile<ManifestV1>(schema);

export function checkSubmission(value: unknown) {
  if (!matchesSchema(value)) {
    const error = matchesSchema.errors?.[0];
    if (error?.instancePath === "/version") return "UNSUPPORTED_VERSION";
    if (error?.keyword === "uniqueItems") return "DUPLICATE_KEY";
    return "INVALID_MANIFEST";
  }
  if (Buffer.byteLength(JSON.stringify(value)) > manifestByteLimit) return "MANIFEST_TOO_LARGE";

  const { environment, inventory, cases } = value;
  const profile = JSON.stringify(environment, Object.keys(environment).sort());
  if (hash("sha256", profile) !== value.profileHash) return "PROFILE_HASH_MISMATCH";

  const expected = new Set(inventory.expected);
  const seen = new Set<string>();
  const sizes = new Map<string, number>();
  for (const outcome of cases) {
    const key = JSON.stringify([outcome.id, outcome.mode, outcome.viewport]);
    if (!expected.has(key)) return "UNEXPECTED_CASE";
    if (seen.has(key)) return "DUPLICATE_KEY";
    seen.add(key);
    if (outcome.status === "captured") {
      const { sha256, bytes } = outcome.image;
      if (sizes.has(sha256) && sizes.get(sha256) !== bytes) return "INCONSISTENT_EVIDENCE";
      sizes.set(sha256, bytes);
    }
  }
  if (seen.size !== expected.size) return "MISSING_CASE";
  return { missingDigests: [...sizes.keys()] };
}

export function validateManifest(value: unknown) {
  const result = checkSubmission(value);
  return typeof result === "string" ? result : null;
}
