import openapiFetch from "openapi-fetch";
import type { components, paths } from "./generated.ts";

export type { components, paths } from "./generated.ts";
export type ManifestV1 = components["schemas"]["ManifestV1"];

export function createClient(baseUrl: string, token: string) {
  return openapiFetch<paths>({
    baseUrl,
    headers: { Authorization: `Bearer ${token}` },
  });
}
