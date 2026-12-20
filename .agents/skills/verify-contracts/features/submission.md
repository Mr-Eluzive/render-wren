# Manifest submission

## Sub-features

Accept neutral capture outcomes and reject inconsistent inventories.

## How to get to it (user POV)

Submit a JSON manifest to `POST /api/v1/projects/{p}/runs` with a bearer token and `Idempotency-Key`.

## Driving it with the SDK

Run `pnpm verify:contracts`. Check the fixture rows in `evidence/contracts.json`. Expect 201 for `success` and `failed-scan`. Expect 422 for `duplicate-key`, `wrong-version`, and `missing-case`.

## Gotchas

A failed scan records uncertainty. Acceptance of that manifest does not mean the scan passed. The fixture server does not store submissions.
