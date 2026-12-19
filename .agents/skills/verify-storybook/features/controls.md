# Regression controls

## Sub-features

Separate a one-pixel shift from a missing accessible name. Detect a changed inventory and a failed interaction.

## How to get to it (user POV)

Use the icon-only button as the baseline. The [patches](../../../../apps/reference/tests/patches) apply only in disposable copies.

## Driving it with Chromium

Run `pnpm verify:storybook`. The `pixel` patch changes only the PNG. The `label` patch changes only the axe result. Together they change both. The inventory patch trades `button--secondary` for `button--added`. The play patch must surface an error. The final clean render matches the baseline.

## Gotchas

Storybook 11.0.6 emits `storyFinished` with `success` even when it reports `playFunctionThrewException`. Check both events. The seeded failure occurs after the dialog appears. A screenshot alone would miss the error.

A missing patch or a patch that fails to apply must fail the run. Never edit the clean gallery to make a control pass.
