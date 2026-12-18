# RenderWren system design

One API serves the CLI, web app and independent clients. The consuming project runs its own code. The installation processes evidence.

```mermaid
flowchart LR
  subgraph Runner[Local machine or CI]
    S[Storybook adapter] --> M[Manifest and PNGs]
    F[Future adapter] --> M
    M --> C[CLI publisher]
  end
  subgraph Site[Private deployment]
    W[React web app] --> A[HTTP API]
    A --> D[(PostgreSQL)]
    A --> B[Artifact store]
    J[Comparison worker] --> D
    J --> B
  end
  C --> A
  X[Other clients] --> A
```

## Decision index

| Record | Boundary |
| --- | --- |
| [001 Runtime](adr/001-runtime.md) | Deployment, monorepo and concurrency |
| [002 Access](adr/002-access.md) | Identity, grants and project isolation |
| [003 Capture](adr/003-capture.md) | Client-side execution and reproducibility |
| [004 Storage](adr/004-storage.md) | Upload protocol, jobs and recovery |
| [005 Baselines](adr/005-baselines.md) | Ancestry, comparison, review and CI |
| [006 Licensing](adr/006-license.md) | Distribution and third-party rights |

## Proposed workspace and ownership

| Location | Responsibility |
| --- | --- |
| apps/reference | Standalone React consumer and Storybook for [integration and optional Chromatic comparisons](chromatic.md#reference-app-and-comparison-protocol). |
| apps/web | React routes, accessible controls and presentation. Uses the public SDK only. |
| apps/cli | Git discovery, capture orchestration, submission, polling and exit status |
| apps/api | HTTP routing, authentication, rate limiting and streaming |
| apps/worker | Node.js job leases, bounded execution, persisted review summaries, thumbnails, masks and retries |
| packages/contracts, packages/sdk | OpenAPI 3.1, JSON Schema for manifests, generated client, compatibility fixtures |
| packages/domain | Grant resolution, baseline selection, review transitions and CI verdict. No framework imports. |
| packages/db | PostgreSQL migrations, repositories and transaction boundaries |
| packages/storage | Private blob interface and provider implementations |
| packages/capture, packages/storybook | Producer interface and first adapter. Only the adapter knows Storybook. |
| packages/compare | Deterministic image and accessibility comparison functions |
| deploy, fixtures, tests | Compose, restore tools, sample projects, contract, browser and load tests |

Clients never import server repositories. Only the API and worker access data stores. Validate boundaries in CI. A storage provider change must leave run IDs and API response shapes intact.

## Contract sketches

```ts
type Evidence = { sha256: string, bytes: number, mediaType: "image/png" }
type Issue = { rule: string, target: string[], impact: "minor" | "moderate" | "serious" | "critical" | null, help: string }
type Scan = { status: "ok", issues: Issue[] } | { status: "failed", error: string }
type Case = { id: string, mode: string, viewport: string } & (
  | { status: "captured", image: Evidence, scan: Scan }
  | { status: "failed", error: string }
)
type ManifestV1 = {
  version: 1, suite: string, producer: string, profileHash: string,
  environment: Record<string, string>, rulesetHash: string,
  git: { branch: string, sha: string, parents: Record<string, string[]>, shallow: boolean },
  inventory: { complete: boolean, expected: string[] }, cases: Case[]
}
interface CaptureAdapter {
  capture(output: string, signal: AbortSignal): Promise<ManifestV1>
}
interface ArtifactStore {
  putVerified(project: string, expected: Evidence, body: AsyncIterable<Uint8Array>): Promise<void>
  open(project: string, digest: string): AsyncIterable<Uint8Array>
  remove(project: string, digest: string): Promise<void>
}
```

Canonicalize the tuple (id, mode, viewport) as a JSON array string for inventory keys. Require a unique outcome for each expected key. Reject duplicates, inconsistent profile hashes and oversized manifests. The environment is an allowlist of rendering inputs, never a dump of process variables. Store local files by digest. Keep producer version as provenance. Record uncertainty such as axe incomplete checks separately from definite violations.

## Relational ownership

- Identity owns users, sessions, teams and memberships unique by team and user. Projects own user grants, team grants and credentials. Use one grant per project and principal.
- Runs own project, submission key, payload hash, branch, SHA, suite, frozen baseline ID, profile, state and timestamps. Unique (project, submission key). Index (project, branch, created time, ID) and (project, created time, ID) for cursor queries.
- Cases own capture outcomes and findings. Unique (run, inventory key). Artifacts own provider, object key, checksum and bytes. References link project, case, artifact and purpose. Use composite foreign keys to prohibit cross-project links.
- Comparisons own deltas. Jobs own attempts, expiry and lease generation. Unique (run, case key, operation). Review events are append-only. A branch head references a promoted run and revision by project, branch, suite and profile. Preserve promotion history for ancestor lookup.

## HTTP v1 walkthrough

All routes start at `/api/v1`. Serve the OpenAPI description locally. Authenticate each request. Require explicit CORS origins, validate inputs and return structured problem details with stable codes and request IDs. Use opaque IDs and keyset pagination.

1. `GET /projects`, then `GET /projects/{p}/runs?branch=feature%2Fa&cursor=…`. Administration uses users, teams, memberships, project grants and token resources. Sessions and credentials follow ADR 002.
2. `POST /projects/{p}/runs` with manifest and Idempotency-Key returns 201, run ID, review URL and missing digests. Persist the key with local output until completion. Same key and payload resumes with 200. Conflicting payload returns 409.
3. `PUT /runs/{r}/artifacts/{sha256}` streams declared content. Return 204 on matching replay, 413 for limits and 422 for a mismatch. `POST /runs/{r}/complete` returns 202 or 409 with missing digests. Duplicate completion never schedules duplicate work.
4. `GET /runs/{r}` exposes progress, baseline, counts and verdict. Poll with ETag and Retry-After. `GET /runs/{r}/cases`, `GET /runs/{r}/findings` and `GET /runs/{r}/artifacts/{digest}` require read access and run membership of the requested object. Serve private images with no-store.
5. `POST /runs/{r}/reviews` accepts selected case keys, decision, reason and revision. `POST /runs/{r}/promotions` advances the branch conditionally. A reviewer can create a fresh comparison via `POST /runs/{r}/recompare` with a reference and reason. Reuse artifacts and retain the original audit trail.

Processing moves from uploading to queued, comparing and complete. Abandoned uploads expire. Invalid evidence and exhausted work fail with diagnostics. A missing reference pauses before comparison for reviewer selection. The review verdict is independent of processing. A completed run can remain blocked.

## Proposed developer surface

With the CLI installed, configure RENDERWREN_URL, RENDERWREN_PROJECT and a masked RENDERWREN_TOKEN. Run `renderwren storybook` or pass `--dir storybook-static`. For separated trust domains use `renderwren capture storybook --out evidence` then `renderwren publish evidence` in a trusted job. Supply branch and SHA explicitly if CI has a detached checkout and no reliable metadata.

Print the review URL immediately. Wait for comparison by default. Support `renderwren status RUN_ID --json` for retries. Exit 0 for passing, 1 for policy blocks and 2 for incomplete, timed out or failed processing. Expose both blocking reasons in JSON. No token, local path or raw HTML belongs in user-visible errors.
