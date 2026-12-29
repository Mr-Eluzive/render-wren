import type { components } from "@renderwren/sdk";

export type Run = components["schemas"]["Run"];
export type Case = components["schemas"]["Case"];

export const states = {
  uploading: "Uploading",
  queued: "Queued",
  comparing: "Comparing",
  complete: "Complete",
  failed: "Failed",
} satisfies Record<Run["state"], string>;

export function historyQuery(search: string) {
  const params = new URLSearchParams(search);
  const status = params.get("status");
  const sha = params.get("sha");
  if (status && !Object.hasOwn(states, status)) return null;
  if (sha && !/^[0-9a-f]{1,64}$/i.test(sha)) return null;
  return {
    branch: params.get("branch") || undefined,
    sha: sha?.toLowerCase() || undefined,
    status: (status || undefined) as Run["state"] | undefined,
    cursor: params.get("cursor") || undefined,
  };
}

export function runSnapshot(run: Run, response: Response) {
  const seconds = Number(response.headers.get("Retry-After")) || 5;
  return { run, etag: response.headers.get("ETag"), delay: Math.max(1, seconds) * 1000 };
}
