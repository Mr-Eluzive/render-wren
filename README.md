# RenderWren

RenderWren is an open-source project for on-premises visual regression and accessibility review. You can manage local accounts and project access, explore the reference app and test the fixture API. The [artifact provider](packages/storage/README.md) can store and recover screenshots on local disk. Uploads through the API, comparisons and run review are planned.

## Try project access

Use Node 24.22.2, pnpm 11.25.0, Docker and OpenSSL. Run from the repository root.

```sh
pnpm install --frozen-lockfile
bash deploy/postgres.sh pull
pnpm demo
```

Open [My projects](http://127.0.0.1:5174/) in Chromium. The terminal prints the path to a private file with two temporary logins. Use separate browser profiles for Ada and the operator. Ada has a direct viewer grant on Buttons. Design gives her reviewer access to Buttons and Cards.

1. As Ada, open Cards and save the URL.
2. As the operator, open Administration and remove Ada from Design.
3. Reopen the saved URL as Ada. Cards is unavailable. Buttons remains visible with viewer access.

Press Ctrl+C to stop the demo and discard its database and login file. Use synthetic data only. The demo builds the web app and proxies `/api` to a loopback Fastify server. The separate [fixture server](packages/contracts/README.md) still owns the run examples.

For local development with your own empty PostgreSQL database, set `DATABASE_URL` in the environment. Pipe the initial operator password on stdin to `pnpm bootstrap operator@example.test` once. Use a password manager and keep credentials out of shell history. Run `pnpm api` and `pnpm web` in separate terminals. The API defaults to `127.0.0.1:3001`. Use HTTPS for any non-loopback origin. The session cookie requires a secure context.

## Try the reference app

Use Node 24.22.2 and pnpm 11.25.0. With Corepack enabled, run:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Wren Field Guide](http://127.0.0.1:5173/). Switch the species card to **Narrow**. Select **Dialog**, open **Record sighting**, and press Escape to return focus. **Open standalone** shows the current case without the gallery.

In another terminal, run `pnpm storybook`. Compare [the open dialog](http://127.0.0.1:5173/case/dialog--open) with [its Storybook play function](http://127.0.0.1:6006/?path=/story/dialog--open). All 20 stories share components with the app.

## Verify the workspace

For a clean, network-isolated run, follow [the Docker instructions](deploy/README.md). To check local edits, run:

```sh
pnpm --filter @renderwren/reference exec playwright install --only-shell chromium
pnpm generate
pnpm typecheck
pnpm test
pnpm verify:contracts
bash deploy/postgres.sh pull
pnpm verify:identity
pnpm verify:storage
pnpm perf
pnpm verify:storybook
```

The [identity checks](tests/identity/live.ts) launch disposable PostgreSQL databases, exercise the API, verify two browser sessions and time the project picker. The [contract server](packages/contracts/README.md) validates neutral manifests and serves a fixed run. The [reference checks](apps/reference/tests/verify.ts) compare screenshots and axe results, then build intentional regressions in temporary copies. See `evidence/` for results, timings and screenshots. Automated scans cannot establish accessibility compliance.

Original RenderWren work uses the [MIT license](LICENSE). Third-party licenses still apply.

## Project plan

- [Requirements and acceptance scenarios](docs/requirements.md)
- [Chromatic feature comparison and sources](docs/chromatic.md)
- [Architecture and six decision records](docs/architecture.md)
- [Execution plan and release checks](docs/plan.md)
- [Verification skills by milestone](docs/verification.md)
- [React reference app and optional Chromatic comparison](docs/chromatic.md#reference-app-and-comparison-protocol)

## Using pstack with Codex

Open the repository in a fresh Codex session and select `$poteto-mode` from the skills menu. Try this prompt first.

> $poteto-mode Plan a test for comparing two identical screenshots. Do not edit files.

The [pstack skills](.agents/skills/pstack/skills) are a project-local copy from [cursor/plugins](https://github.com/cursor/plugins/tree/6ddd43568b1b1629fa4a51a7e834324e8fae88eb/pstack) under the [MIT license](.agents/skills/pstack/LICENSE). No global plugin installation is required. This is an unofficial Codex integration. Cursor model selection, custom agents and companion plugins are unavailable here.
