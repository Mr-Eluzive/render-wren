# Fixture retrieval

## Sub-features

Authenticate a read and compare the SDK response with raw JSON.

## How to get to it (user POV)

Read `GET /api/v1/runs/fixture` on the local server.

## Driving it with curl

Run `pnpm verify:contracts`. Look for the unauthenticated 401 and the two authenticated 200 responses. Compare `run` and `curl` in `evidence/contracts.json`.

## Gotchas

The token expires with the process. Use `bash deploy/offline.sh` to prove the same behavior without egress.
