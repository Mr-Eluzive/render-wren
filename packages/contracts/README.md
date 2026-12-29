# Live API and local contract server

The [OpenAPI document](openapi.json) describes the [live API](../../README.md#try-project-access) with PostgreSQL and a private artifact directory. `pnpm contract` still runs the stateless examples below.

For the same-origin browser app, sign in with `createClient("").POST("/api/v1/session", { body: { email, password } })`. Use `createClient("", { csrf: data.csrf })` for authenticated writes after a successful login. `GET /api/v1/session` restores the session after reload. `DELETE /api/v1/session` signs out that session.

Pass a personal bearer token to `createClient(origin, token)` to read accessible projects, runs, cases and images. Each request uses current grants. A project token can inspect its own identity at `/api/v1/credential`, submit runs and poll those submissions. Rotation revokes the old token. Save its replacement in a secret store. Listings omit secrets.

## Upload the neutral fixture

Start the live API. In **Project settings → Tokens**, create a project token. Set `RENDERWREN_TOKEN` privately and set `PROJECT` to the project UUID from the project URL. From the repository root, run these Bash commands with curl 7.82 or newer. Keep `KEY` for retries. Generate a fresh key for a new run.

```bash
set -euo pipefail
API=http://127.0.0.1:3001/api/v1
KEY=$(node -p 'crypto.randomUUID()')
send() {
  printf 'Authorization: Bearer %s\n' "$RENDERWREN_TOKEN" |
    curl -q --fail-with-body --silent --show-error -H @- "$@"
}
submission=$(send -H "Idempotency-Key: $KEY" --json @fixtures/neutral/success.json "$API/projects/$PROJECT/runs")
run=$(node -p 'JSON.parse(process.argv[1]).id' "$submission")
digest=$(node -p 'require("./fixtures/neutral/success.json").cases[0].image.sha256')
send -H 'Content-Type: image/png' -T fixtures/neutral/success.png "$API/runs/$run/artifacts/$digest"
send -X POST "$API/runs/$run/complete"
send "$API/runs/$run"
```

The first POST returns 201 with `id`, `reviewUrl` and `missingDigests`. Repeat it with the same project token, key and manifest to resume with 200. A changed payload returns 409. If the original token expires or rotates before completion, start a new run with a new key. A manifest can declare up to 512 MiB of distinct images. Send each missing image as raw PNG bytes. A successful PUT returns 204. Repeating a PUT verifies the content again. Each API process accepts four simultaneous transfers per project with a 30-second deadline per image. Honor `Retry-After` on overload.

Completion returns 409 with `missingDigests` until all verified receipts exist. Success and replay return 202. Open `reviewUrl` on the web origin as an authorized user. This phase ends at `queued`. Comparison counts remain provisional until a worker processes the jobs.

The TypeScript client accepts a `Blob` for a PUT with `headers: { "Content-Type": "image/png" }`. Use `parseAs: "blob"` or `"arrayBuffer"` for image reads. List history at `GET /api/v1/projects/{p}/runs?branch=feature%2Fcards`. Pass the same filters and the returned `nextCursor` as `cursor` for the next page.

## Run the fixture server

Run these commands at the workspace root with Node 24 and the workspace dependencies installed.

```sh
pnpm generate
pnpm test
RENDERWREN_TOKEN=local-example pnpm contract
```

The server listens on `127.0.0.1`. `PORT` defaults to `3000`. Every route requires a bearer token, including `/api/v1/openapi.json` and `/api/v1/manifest.schema.json`.

```sh
curl -H 'Authorization: Bearer local-example' http://127.0.0.1:3000/api/v1/runs/fixture
curl -H 'Authorization: Bearer local-example' -H 'Idempotency-Key: demo-1' \
	--json @fixtures/neutral/success.json http://127.0.0.1:3000/api/v1/projects/demo/runs
```

`createClient(origin, token)` in `@renderwren/sdk` takes the origin without `/api/v1`. `pnpm generate` regenerates its types from [OpenAPI](openapi.json) and the [manifest schema](manifest.schema.json).

## Manifest rules

`validateManifest(value)` returns `null` for valid input or a stable problem code. A failed scan is valid evidence. Successful scans report definite `issues` and uncertain `incomplete` checks separately.

- Set `producer` to `name@version`, such as `neutral@1.0.0`.
- Set `profileHash` to the lowercase hexadecimal SHA-256 of the UTF-8 bytes of `JSON.stringify(environment, Object.keys(environment).sort())`. Use no trailing newline. The only keys are `browser`, `fonts`, `locale`, `motion`, `scale`, and `timeZone`. All values are strings. The producer and `rulesetHash` are separate from the rendering profile.
- Use `JSON.stringify([id, mode, viewport])` for each inventory key. Supply exactly one outcome per key, even when `inventory.complete` is false.

## Stub limits

The stub accepts up to 8 MiB of JSON, 1 to 5,000 cases, and 32 MiB per declared PNG. Each scan allows up to 1,000 issues and 1,000 incomplete checks. `Idempotency-Key` requires 1 to 128 visible ASCII characters.

Valid submissions return 201 with the distinct image digests. Invalid manifests return 422 with `code` and `requestId`. Oversized requests return 413. The stub stores no keys, runs, or images. Every accepted request returns `fixture` and a placeholder review URL. GET always returns the same example run.
