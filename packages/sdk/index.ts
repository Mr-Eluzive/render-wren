import openapiFetch from "openapi-fetch";
import type { components, paths } from "./generated.ts";

export type { components, paths } from "./generated.ts";
export type ManifestV1 = components["schemas"]["ManifestV1"];

export function createClient(baseUrl: string, auth: string | { csrf?: string } = {}) {
  return openapiFetch<paths>({
    baseUrl,
    headers: typeof auth === "string"
      ? { Authorization: `Bearer ${auth}` }
      : auth.csrf ? { "X-CSRF-Token": auth.csrf } : {},
  });
}
