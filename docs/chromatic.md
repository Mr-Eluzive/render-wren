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
