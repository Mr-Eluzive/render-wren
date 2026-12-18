# RenderWren

RenderWren is a planned open-source, on-premises visual regression and accessibility review tool. All features will be available without a paywall. This repository contains the design and development tools. There is no runnable application yet.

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
