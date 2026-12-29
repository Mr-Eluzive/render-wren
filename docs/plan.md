# Execution plan

Deliver a private review URL from a single Storybook command. Prove the same workflow with a second producer and a clean restore before declaring v1 ready.

Read the [requirements](requirements.md), [Chromatic comparison](chromatic.md) and [architecture and ADRs](architecture.md). PR identifiers below are planned work units.

**Landing order** — 01 → 02 and 03 in parallel → 04 → 05 and 06 in parallel → 07 → 08 → 09. Branch each unit from updated main after its prerequisites land. Independent units own separate paths. Coordinate shared contract or lockfile changes through the earlier unit. Require maintainer interaction review for 02, 04, 06, 07 and 08 before merge.

## Verification checkpoints

Each PR owns its new and updated Codex skills under `.agents/skills/` and their executable checks. Follow the [verification matrix](verification.md) for the first live proof and later extensions. R14 applies throughout. PR 01 also needs interaction review for the reference app.

## Shared evidence rules

For each PR attach the unit result, an actual live transcript or screen recording, and a performance report. Start with trunk on the same host, then run the candidate against the same seed. Record hardware, image versions, dataset, warmup and five repetitions. Compare median run values. Fail above the listed provisional budget or a regression over 20% on an existing comparable path. For a new path report the missing baseline and establish it on first merge. These are engineering targets, not measured capacity. Calibrate them in 01 and document changes.

Use a provisional 4 vCPU, 8 GiB Linux server with SSD and a separate runner on a private LAN. Seed 100 projects, 10,000 runs and 100 distinct 1280×720 PNGs of about 1 MiB each per test upload. Collect p95 from at least 200 requests for HTTP latency. Keep secrets and customer images out of evidence.

### 01 · Contract and offline skeleton · R1, R7, R11, R12

- [x] From main. Own root workspace, packages/contracts, packages/sdk, deploy, fixtures/neutral, apps/reference and tests/perf.
- [x] Confirm licensing, pin toolchain, generate SDK, define manifest and API examples, build a local contract server and mirror dependencies.
- [x] Build the [React reference app and stable stories](chromatic.md#reference-app-and-comparison-protocol). Prove [verify-storybook](../.agents/skills/verify-storybook/SKILL.md) and [verify-contracts](../.agents/skills/verify-contracts/SKILL.md).
- [x] Unit — validate success, duplicate key, failed scan, wrong version and missing case fixtures.
- [x] Live — disable egress, start the contract server and retrieve a fixture run through the generated SDK and curl. Compare JSON.
- [x] Perf — time schema validation on 1,000 cases in the fixture harness. Fail above 500 ms per manifest.
- [x] Maintainer interaction review of the reference app before merge.

### 02 · Accounts and grants · R2, R3

- [x] After 01. Own packages/db/identity, packages/domain/access, apps/api/identity and apps/web/access.
- [x] Add bootstrap, sessions, teams, assignments, token rotation, audit and project picker.
- [x] Create [verify-db](../.agents/skills/verify-db/SKILL.md), [verify-api](../.agents/skills/verify-api/SKILL.md) and [verify-web](../.agents/skills/verify-web/SKILL.md) against the live identity stack.
- [x] Unit — test all direct and inherited role combinations and last-maintainer protection.
- [x] Live — perform Ada's R2 scenario in two active browser sessions. Verify revoked API reads and hidden projects.
- [x] Perf — load the project picker with 20 clients. Fail above 250 ms p95.
- [x] Maintainer interaction review of project access before merge.

### 03 · Artifact provider · R8, R9

- [x] After 01. Own packages/storage and tests/storage.
- [x] Implement local durable storage and a second in-memory contract double. Expose one provider interface.
- [x] Create [verify-storage](../.agents/skills/verify-storage/SKILL.md) and run it against the real filesystem.
- [x] Unit — run identical provider tests for digest mismatch, traversal, missing objects, cancellation and repeated writes.
- [x] Live — interrupt a disk write, restart, retry and retrieve byte-identical PNGs. No partial object is visible.
- [x] Perf — stream the fixture set with four writers. Fail above 128 MiB additional peak RSS in the storage harness.

### 04 · First end-to-end upload · R3, R7, R8

- [x] After 02 and 03. Own apps/api/runs, packages/db/runs, apps/web/runs and tests/ingest.
- [x] Seal uploads transactionally, queue jobs and expose branch history with progress and protected images.
- [x] Create [verify-ingest](../.agents/skills/verify-ingest/SKILL.md) and the [bounded completion model](../.agents/skills/verify-formal/SKILL.md). Extend contracts, DB, API, web and storage checks.
- [x] Unit — test conflicts, replay, quota rejection and cross-project references.
- [x] Live — use curl without Storybook. Disconnect and retry, double-submit completion, then reload a filtered branch URL. Verify one run and one job per case. Revoke access and retry image reads.
- [x] Perf — sustain four concurrent fixture uploads with 20 readers. Fail above 300 ms p95 run-list latency or 256 MiB API RSS growth.
- [ ] Maintainer interaction review of branch history and run details before merge.

### 05 · Comparison engine · R5, R6, R8, R10

- [ ] After 04. Own packages/compare, packages/domain/baselines, apps/worker and packages/db/jobs.
- [ ] Resolve references, compare pixels and findings, publish deltas and recover leased jobs.
- [ ] Create verify-worker. Persist masks, regions, thumbnails and totals with the [Node engine](adr/001-runtime.md#comparison-worker-and-later-rewrite). Record the rewrite baseline and extend lease checks.
- [ ] Unit — cover merge ties, shallow history, resize, one-pixel edits, threshold escalation, removal and incomplete scans.
- [ ] Live — kill a worker mid-job. Restart and verify one result per case with expected counts and no false resolutions.
- [ ] Perf — time 100 paired fixture comparisons from queue to persisted results. Fail above 60 seconds.

### 06 · Storybook capture · R4, R6, R7, R12

- [ ] After 04. Own packages/capture, packages/storybook, apps/cli/capture and the apps/reference integration tests.
- [ ] Implement discovery, pinned rendering, axe capture and resumable publication using the SDK.
- [ ] Create verify-cli and extend verify-storybook against the PR 01 app using both source and prebuilt inputs.
- [ ] Unit — test index filtering, detached Git, duplicate IDs, play failures and secret redaction.
- [ ] Live — run the [quickstart experiment](chromatic.md) locally and in CI. Require identical decoded pixels over three unchanged runs, expected rule IDs and a working run link without story edits.
- [ ] Perf — time a warm prebuilt 20-story fixture through capture on a matching runner. Fail above 60 seconds. Report cold install separately.

### 07 · Review and promotion · R3, R5, R6, R10

- [ ] After 05 and 06. Own apps/web/review, apps/api/reviews, packages/domain/verdict and packages/db/reviews.
- [ ] Implement accessible comparison views, issue history, decisions, explicit baseline selection and promotion.
- [ ] Create verify-review. Extend web, API, worker, DB and formal checks. Assert the list loads no full-resolution PNGs and toggling a loaded overlay issues no new image request.
- [ ] Unit — check the ADR 005 truth table and race two PostgreSQL promotions against an existing and a missing head.
- [ ] Live — approve an initial clean suite. Introduce a pixel change and a missing label. Approve only the visual change. Verify the serious issue still blocks. Fix it and promote the passing run. Confirm a delayed reviewer receives 409.
- [ ] Perf — use Playwright traces to time case selection to decoded before/after images. Fail above 2 seconds on the reference LAN.

### 08 · CI and alternate clients · R4, R7, R10, R13

- [ ] After 07. Own apps/cli/status, apps/cli command wiring, examples, tools/comparison, .github/workflows/compare-chromatic.yml and tests/e2e.
- [ ] Connect the one-command workflow, JSON polling, documented exits, separated CI jobs and a standalone fixture producer.
- [ ] Add the [optional Chromatic comparison](chromatic.md#optional-external-benchmark-in-pr-08) and verify-chromatic. Extend CLI, review, SDK and API checks. Record cloud evidence or an explicit skip.
- [ ] Unit — cover blocked, passing, network timeout, expired credential and malformed responses.
- [ ] Live — run the same suite from CLI and an independent HTTP client. Check visual-only, accessibility-only and combined failures, then recheck an approved run without uploading again.
- [ ] Perf — load status reads with 20 pollers during uploads. Fail above 300 ms p95.

### 09 · Recovery and release · R1, R8, R9, R11

- [ ] After 08. Own deploy, operator documentation, tests/recovery and release workflows.
- [ ] Package offline installation, migrations, backup, restore, retention, health, queue age and storage alarms. Ship notices and dependency inventory.
- [ ] Create verify-restore. Rehearse disk exhaustion and run the skill maintenance pass before release.
- [ ] Unit — test reachability rules for pinned artifacts, pending writes and abandoned uploads.
- [ ] Live — install with egress denied, exercise R1–R14 offline, marking the external benchmark separately, exhaust disk space, restore on a fresh host and compare every digest, grant and review. Verify no payment or license service is contacted.
- [ ] Perf — repeat the mixed workload for 15 minutes. Fail above 300 ms p95 reads or if outstanding jobs fail to drain within 5 minutes after load stops.

## After v1

Prototype the [Rust comparison engine](adr/001-runtime.md#comparison-worker-and-later-rewrite) against the PR 05 corpus. Publish equivalence and performance results before changing the default.

Run the provider suite against S3-compatible storage, then migrate a copy and verify rollback. Build a Playwright producer without Storybook imports. Evaluate multiple browsers, PR merge-base review, Git provider checks, SSO and selective capture against actual operator demand. All remain subject to the same open-source and no-paywall policy.
