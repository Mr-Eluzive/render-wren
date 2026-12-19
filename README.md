# RenderWren

RenderWren is an open-source project for on-premises visual regression and accessibility review. Phase 01 provides a standalone React reference app, Storybook, and a local fixture API. Upload storage, comparisons, accounts, and review pages are planned.

## Try the reference app

Use Node 24.22.2 and pnpm 11.25.0. With Corepack enabled, run:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Wren Field Guide](http://127.0.0.1:5173/). Switch the species card to **Narrow**. Select **Dialog**, open **Record sighting**, and press Escape to return focus. **Open standalone** shows the current case without the gallery.

In another terminal, run `pnpm storybook`. Compare [the open dialog](http://127.0.0.1:5173/case/dialog--open) with [its Storybook play function](http://127.0.0.1:6006/?path=/story/dialog--open). All 20 stories share components with the app.

## Verify Phase 01

For a clean, network-isolated run, follow [the Docker instructions](deploy/README.md). To check local edits, run:

```sh
pnpm --filter @renderwren/reference exec playwright install --only-shell chromium
pnpm generate
pnpm typecheck
pnpm test
pnpm verify:contracts
pnpm perf
pnpm verify:storybook
```

The [contract server](packages/contracts/README.md) validates neutral manifests and serves a fixed run. The [browser checks](apps/reference/tests/verify.ts) compare screenshots and axe results, then build intentional regressions in temporary copies. See `evidence/` for the HTTP responses, timings, and screenshots. Automated scans cannot establish accessibility compliance.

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
