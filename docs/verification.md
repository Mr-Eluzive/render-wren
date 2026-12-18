# Verification skills by implementation milestone

Create each skill in the PR that first makes its subject runnable. A skill is a repeatable procedure for exercising real behavior. Keep the executable checks in the normal test suite so contributors and CI can run them without Codex.

Use pstack's `$create-verification-skill` with the Codex destination `.agents/skills/verify-<name>/SKILL.md`. Include prerequisites, a clean launch, deterministic seed, action, independent observation, failure example, evidence location and cleanup. Link the feature map to the corresponding requirement and executable check. Use disposable databases, buckets and credentials. Refuse production targets.

| PR | Create | First live proof | Extend when |
| --- | --- | --- | --- |
| 01 | verify-contracts | Replay good and malformed manifests through the generated client and contract server. Compare with a raw HTTP response. | 04 replaces the stub with a real server. Check schema compatibility in 08. |
| 01 | verify-storybook | Build the React app and Storybook. Open matching states in Chromium, exercise a play function, inspect the index and verify the [control cases](chromatic.md#reference-app-and-comparison-protocol). | 06 adds the capture adapter. Recheck on story or browser changes. |
| 02 | verify-db | Migrate empty and previously seeded PostgreSQL databases. Verify uniqueness, foreign keys, rollback and effective grants by SQL from a second connection. | 04 checks seal atomicity, 05 lease races, 07 concurrent promotions and 09 restored references. |
| 02 | verify-api | Start Fastify with PostgreSQL. Exercise login, direct and inherited access, revocation and forbidden calls using real HTTP and separate sessions. | 04 adds streaming, replay and image isolation. 07 adds decision conflicts. 08 checks SDK parity. |
| 02 | verify-web | Use two Playwright contexts to observe membership changes. Reopen a protected link after revocation. | 04 adds filters and deep links. 07 adds keyboard review, accessible names, focus and image request counts. |
| 03 | verify-storage | Interrupt a real disk stream and replay it. Compare bytes by SHA-256, inspect staging and reject traversal. | 04 checks orphan recovery, 09 checks collection. Run the same suite against each real provider before adoption. |
| 04 | verify-ingest | Race duplicate completion requests after a dropped upload. Inspect receipts, committed jobs and returned run IDs. | 05 adds result visibility. 09 adds full-disk recovery. |
| 05 | verify-worker | Feed known PNG and axe pairs through the real queue. Decode the stored mask independently. Kill a worker after lease acquisition, reclaim the job and reject the late result. | 07 checks persisted totals against review responses. Reuse the corpus for the rewrite. |
| 06 | verify-cli | Spawn the installed CLI in a clean consumer directory. Check story discovery, play completion, missing scan, resume and secret redaction. | 08 checks JSON, exit codes, detached Git and the neutral producer. |
| 07 | verify-review | Drive baseline approval, a changed story and a serious issue through the browser. Confirm visual approval leaves CI blocked. Race reviewers and verify the winning head in SQL. | 08 adds status rechecks from CI. |
| 08 | verify-chromatic | Exercise the offline comparison report with saved synthetic inputs, then separately record an authorized paired cloud run when available. | Recheck when either CLI or a comparison setting changes. Track cloud evidence separately. |
| 09 | verify-restore | Restore database and blobs to a clean isolated deployment. Deny egress and replay a review with old image links and revoked users. | Repeat on migration, backup or provider changes. |

## Completion rule

Before closing a milestone, run each new or changed procedure from a clean checkout. Demonstrate a known failure as well as a pass. Save the commit, tool versions, reproduction command, expected and actual output, and a redacted artifact in CI. A skipped external comparison stays unverified and does not block the offline product. Never mark cloud parity from a mock.

Update the affected skill and feature map alongside changes to its surface. Use `$maintain-verification-skill` before release to exercise every mapped feature and identify stale instructions. A new endpoint generally extends verify-api. Create a separate skill when the environment, driver or evidence changes substantially.

## Concurrency checks

At 04 use `$create-formal-verification-skill` for a bounded model of two concurrent completion requests, one crash and one retry. Check that sealed runs have every receipt and exactly one job per expected operation. Extend in 05 for two competing lease generations and in 07 for two promotions at the same revision. Only a current lease may publish and at most one promotion may advance that revision. Record bounds, a failing counterexample with the guard removed and the passing result with it restored. Replay those schedules against PostgreSQL. The model alone cannot establish database behavior.
