# Local contract server

The [OpenAPI document](openapi.json) describes two servers. `pnpm contract` runs the stateless run examples below. `pnpm api` runs the [account and project API](../../README.md#try-project-access) with PostgreSQL.

For the same-origin browser app, sign in with `createClient("").POST("/api/v1/session", { body: { email, password } })`. Use `createClient("", { csrf: data.csrf })` for authenticated writes after a successful login. `GET /api/v1/session` restores the session after reload. `DELETE /api/v1/session` signs out that session.

Pass a personal bearer token to `createClient(origin, token)` to read accessible projects and check reviewer access. Each request uses current grants. A project token can only inspect its own identity at `/api/v1/credential` until the run service ships. Use the creation or rotation response to save a token in a secret store. Listings omit secrets.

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
