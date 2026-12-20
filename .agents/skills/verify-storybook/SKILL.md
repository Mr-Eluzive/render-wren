---
name: verify-storybook
description: Build and verify the RenderWren reference app, Storybook stories, keyboard behavior, and intentional visual and accessibility changes in Chromium.
---

# Verify the reference app

## Launch and doctor

From a clean checkout use the versions in `.node-version` and `package.json`. Run `pnpm install --frozen-lockfile` and `pnpm --filter @renderwren/reference exec playwright install --only-shell chromium`. Run `pnpm typecheck`. For the mirrored browser and dependencies use [the offline runner](../../../deploy/README.md).

## Drive

Run `pnpm verify:storybook` from the root. It builds both sites and opens fresh loopback previews. Never pass a production target. Compare the built story index with the [required states](../../../apps/reference/tests/verify.ts). Check the dialog play function, focus return, and labelled field. Inspect the paired screenshots and the synthetic changes in the [feature map](features/README.md).

The missing-label patch must produce `button-name` with the same screenshot. A thrown play function must report `Seeded play failure`. A clean run exits zero only after observing both deliberate failures and the restored baseline.

## Evidence and cleanup

Keep `evidence/storybook/` and the command output. The offline runner saves the commit, versions, commands, and transcript alongside that directory. The script closes its previews and browser and removes the disposable source copies. Do not run two builds in the same checkout. Use separate checkouts for concurrent runs.
