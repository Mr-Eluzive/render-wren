# What to borrow from Chromatic

The links below point to first-party documentation. The middle column describes Chromatic. The last column proposes RenderWren behavior. These are workflow comparisons based on documentation, without a live Chromatic account test.

| Workflow | Documented behavior | RenderWren scope |
| --- | --- | --- |
| [Storybook quickstart](https://www.chromatic.com/docs/storybook/) | The CLI builds and uploads Storybook for hosted testing. | Keep one command and automatic discovery. Separate capture location from the review API. |
| [CLI](https://www.chromatic.com/docs/cli/) and [CI](https://www.chromatic.com/docs/ci/) | Project tokens, configuration, CI runs and distinct exit codes support automation. | Scoped secret, Git metadata, stable URL, JSON result and documented exit codes in v1. Native provider checks later. |
| [Collaborators](https://www.chromatic.com/docs/collaborators/) | Account and project roles differ. Collaborators can sync from repositories. | Local accounts with optional teams and explicit grants. No Git host required. Defer repository sync and SSO. |
| [Branches and baselines](https://www.chromatic.com/docs/branching-and-baselines/) | Ancestor builds inform individual snapshot baselines across branches. | Use a single approved run for a comparable suite in v1. Show its SHA and selection reason. Defer merging individual baselines. |
| [UI Review](https://www.chromatic.com/docs/review/) | Reviewers can inspect the cumulative change from a pull request's merge base. | Start with run review. A later PR view needs a target branch and a separate merge-base comparison. |
| [Accessibility](https://www.chromatic.com/docs/accessibility/) | Automated axe checks track new and resolved violations against a baseline. Accepting a snapshot can baseline violations. | Keep visual acceptance separate from accessibility decisions. Show outstanding findings even after acknowledgement. Automated checks cannot certify compliance. |
| [Browsers](https://www.chromatic.com/docs/browsers/) | Multiple browsers can capture the same UI. | Start with pinned Chromium. Keep viewport, engine and mode in the comparison identity from day one. |
| [Playwright](https://www.chromatic.com/docs/playwright/) | Tests create archives for later rendering. Authors can use Playwright without installing Storybook themselves. | Prove a neutral input format with fixtures. Ship a Playwright adapter after Storybook. |
| [TurboSnap](https://www.chromatic.com/docs/turbosnap/) | Git changes inform which stories need testing. | Capture the full suite first. Reuse identical bytes. Defer selective execution until skipped cases have explicit provenance. |

## How to evaluate integration effort

Use a clean Storybook example with two components, a play function, a web font and an intentional missing label. Start with a project URL and secret. Record commands, changed story files, browser setup, wall time and failures on a cold CI runner. Repeat with a prebuilt site and a shallow Git clone. Target one invocation after installing prerequisites, zero story edits, actionable errors and a link a teammate can open. Report cold setup separately from warm runs.

Preserve the story index, expected IDs, Git graph, PNGs, axe JSON and CLI output as test inputs. Change one pixel and repair the label independently. A reviewer should locate both changes and explain which commit each comparison used. This is the parity test for v1.

## Reference app and comparison protocol

In PR 01 create `apps/reference`, a small standalone Vite React app with its own Storybook. The app and stories import the same components. Keep this consumer independent of the RenderWren dashboard and server internals. Include a button, labelled input, dialog with keyboard interaction, async status panel with local data and responsive card. Supply at least 20 stable stories, local fonts, fixed timestamps, deterministic data and a play function that opens the dialog. Give the app routes for the same states so a later Playwright producer can reuse them without Storybook.

Maintain a clean baseline and reproducible patches applied one at a time in disposable checkouts. Preserve story IDs except for the inventory test. Keep intentionally broken variants out of the default gallery.

| Variant | Expected observation |
| --- | --- |
| Unmodified rerun | No pixel or finding changes |
| Move a solid element by one CSS pixel | Visual change, unchanged accessibility |
| Remove the accessible name of an icon-only button | Same pixels, new button-name violation |
| Apply both edits | Both gates block independently |
| Revert both | Clean against the original baseline. A direct scan comparison with the broken state shows the fix. |
| Add one story and remove another | One addition and one removal |
| Make a play function throw | Capture failure, never a clean comparison |

### Optional external benchmark in PR 08

Provide a manual, protected workflow under `.github/workflows/compare-chromatic.yml` and comparison scripts under `tools/comparison`. Use a dedicated Chromatic project for synthetic reference data only. Keep the pinned Chromatic CLI outside production images and normal offline commands. Never trigger on fork PRs or require a Chromatic account to run RenderWren.

1. Build the baseline and each variant on separate commits descended from that baseline. For each commit build Storybook once without secrets. Record the static artifact digest and verify the allowlisted output contains no credentials, customer assets, private source maps or unrelated files.
2. Run RenderWren against that prebuilt directory in 06 and 08. For an explicitly authorized comparison, pass a separate copy to the [Chromatic CLI](https://www.chromatic.com/docs/cli/) with `pnpm exec chromatic --storybook-build-dir=storybook-static` from the comparison workspace. Scope CHROMATIC_PROJECT_TOKEN to the trusted publishing step. The cloud service receives the built Storybook and associated metadata. Uploading may consume quota.
3. Approve the clean baseline in each tool first. Compare each variant against that same commit. Record actual baseline, story IDs, browser, viewport, fonts, axe settings, CLI versions and unavailable controls. Match settings where possible. Record unavailable accessibility checks as unsupported for that run.
4. Save both run links, detections by story, missed changes, unexpected changes, capture failures, retries, elapsed time to verdict, setup steps and transferred bytes in a redacted report. Separate cold and warm runs. Treat the seeded mutations as ground truth. Investigate discrepancies before changing thresholds. Different rendering environments can produce different pixels.
5. Without credentials, run only the offline report tests and mark the external comparison skipped. Keep vendor failures and comparison findings separate from RenderWren CI status.
