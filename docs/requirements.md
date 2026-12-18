# RenderWren product brief

A developer runs one command. A teammate opens a private link, sees exactly what changed on that branch, and decides whether to approve the new appearance. The team can still find every outstanding accessibility issue after approving the pixels.

## Commitments

- Run the full product on the operator's infrastructure with an open-source license. Every feature, including teams, automation and the API, ships without payments, license checks or vendor services. Operator storage limits protect capacity. No usage tiers.
- Accounts can work alone or through team membership. Projects accept both direct and team assignments. A project contains runs identified by branch.
- Show visual differences and accessibility issues inside each run. Make Storybook the first integration and support other capture sources through the same protocol.
- Store structured data in a database and screenshots through a replaceable storage interface. Serve CLI uploads, web traffic and independent frontends through a documented API.

## Proposed acceptance scenarios

These details are design proposals. IDs connect each scenario to the [execution plan](plan.md).

| ID | Action | Observable result |
| --- | --- | --- |
| R1 | Install on a private network from mirrored images and packages. Disable outbound network access. | Bootstrap the first operator, create users and run the sample through review. No external login, asset CDN, analytics or entitlement request. |
| R2 | Give Ada direct viewer access to Buttons. Add her to Design, a reviewer on Buttons and Cards. Remove her from Design. | Before joining she sees only Buttons. While a member she can review both. After removal she retains only Buttons read access, even through an old session or saved image URL. |
| R3 | Open Buttons, filter by a branch containing a slash, then reload the URL. | Filter persists. Newest runs appear first with branch, short SHA, time, source, status, visual counts and accessibility counts. Identical SHAs on two branches stay distinguishable. |
| R4 | Run a Storybook project twice on the same commit, then change one story. | Separate invocations create separate runs. Network retries reuse one run. Stable captures match. The edited story links to before, after and diff images. |
| R5 | Review a new, changed, removed or failed case. | A keyboard user can filter, navigate, zoom, switch side by side or overlay, read dimensions and changed area, and accept or request changes. No meaning relies on color alone. Failed cases show errors and cannot be accepted. |
| R6 | Remove a form label, approve its appearance, then restore the label. | The issue shows rule, impact, target, help and affected case. Visual approval leaves the issue visible. The next comparable scan shows the fix. A failed scan never counts as a fix. |
| R7 | Submit the same declared cases from a fixture client with no Storybook packages. | The public API returns the same comparison and review resources. A second frontend needs no database or filesystem access. |
| R8 | Interrupt a transfer, replay completion and restart a worker. | Resume missing files, produce one logical comparison per case and retain a consistent run history. Users can read other runs during upload. |
| R9 | Restore a backup on a clean host and swap the test storage adapter. | Authorized users can retrieve the same images by digest and inspect the same decisions. Unauthorized clients cannot enumerate artifacts. |

## Screens and permissions

Start at **My projects**. Include the source of each grant and an empty state explaining how to get access. **Project → Runs** supports branch, SHA and status filters with cursor pagination. **Run → Changes / Accessibility / Errors** shows progress, comparison origin and a link to each case. Keep filters and case selection in the URL. A missing baseline explains how to start review. Separate a clean run, no stories, pending uploads and unavailable evidence.

**Administration** manages accounts, team membership and projects. **Project settings** manages direct grants, team grants, tokens and audit history. Support multiple teams per user. Viewers read, reviewers also decide, maintainers also administer the project. Effective access is the highest current grant. No matching grant means deny. Instance operators manage installation and account lifecycle. Require an audited project grant to view project data. Prevent removing the last active maintainer.

## Decisions for maintainers

The requested licensing direction is maximum reuse. See [ADR 006](adr/006-license.md). Confirm the first supported Storybook versions against real consumer projects and size the reference deployment from expected stories, parallel pipelines and retention needs. These choices do not change the no-paywall commitment.

## Confirmed release policy

- R10. A local or CI CLI captures screenshots and accessibility findings. By default, pending visual changes and new serious or critical violations block CI. Either condition independently blocks. Execution errors cannot pass.
- R11. Allow anyone to use, modify, fork and redistribute RenderWren, including commercially. Keep every feature available on premises.

## Developer integration requirements

- R12. Ship a separate React reference app in the monorepo. Its [Storybook controls](chromatic.md#reference-app-and-comparison-protocol) must reproduce visual-only, accessibility-only and combined failures in isolation.
- R13. Provide a manual comparison against Chromatic using only the synthetic reference build. The product and its release checks work with no Chromatic credentials or network access.
- R14. Create and exercise [verification skills](verification.md) as each component becomes runnable. Verify persisted worker results without recomputing differences in the browser.
