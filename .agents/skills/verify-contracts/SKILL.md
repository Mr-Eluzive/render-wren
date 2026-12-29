---
name: verify-contracts
description: Verify RenderWren's neutral manifest, generated SDK, and loopback contract server after schema, API, or fixture changes.
---

# Verify the RenderWren contracts

## Launch and doctor

Use Node from `.node-version`, the root `packageManager`, and curl. From a clean checkout run `pnpm install --frozen-lockfile`. Run `pnpm generate` and `git diff --exit-code -- packages/sdk/generated.ts` to detect SDK drift. Run `pnpm test` to check the fixtures and validate the run response against OpenAPI. The negative control removes `counts` and must fail validation.

## Drive

Run `pnpm verify:contracts`. It launches a new Fastify instance on an ephemeral loopback port with a random disposable token. Never substitute a production URL or token. The unauthenticated GET must return 401. The authenticated SDK and curl reads of `fixture` must return the same JSON. A successful scan and a failed scan both constitute valid evidence. Duplicate, missing, and wrong-version inputs must return 422 with a problem code and request ID.

Run `pnpm perf` for the 1,000-case check. For offline proof follow [the Docker procedure](../../../deploy/README.md). See the [feature map](features/README.md).

## Evidence and cleanup

For live API compatibility, run [verify-ingest](../verify-ingest/SKILL.md). It uploads `fixtures/neutral/success.json` and its matching PNG with curl, compares the live SDK and curl run responses and sends browser captures as binary SDK requests.

Keep the terminal transcript, `evidence/contracts.json`, and `evidence/perf.json`. Docker records the commit, tool versions, and commands in its own evidence directory. The script closes only its own server on success or failure. Discard its token. Never record authorization headers.
