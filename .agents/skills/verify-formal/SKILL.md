---
name: verify-formal
description: Check the bounded RenderWren completion model and replay receipt, rollback and duplicate job schedules against PostgreSQL after run transaction changes.
---

# Check upload completion

## Launch and doctor

Use Node 24.22.2 and pnpm 11.25.0. Run `pnpm install --frozen-lockfile` and `node -v`. For live replay also follow [verify-ingest](../verify-ingest/SKILL.md). No model checker download is needed. The finite state explorer runs in Node inside offline CI.

## Drive

Run `pnpm verify:formal`. The [model](../../../tests/ingest/model.ts) enumerates a single run with two distinct required receipts, two cases, two completion calls, at most one transaction crash and one retry. A queued run must have both receipts and one job per case. A premature seal could expose missing evidence. A duplicate job could publish two results for one case.

The two negative controls must find a counterexample each. Skipping verification permits a seal with zero receipts. Repeating the scheduling step after the first commit duplicates the jobs. The guarded model must have no counterexample. These variants remove the corresponding invariant entirely. The real database also has foreign keys and uniqueness constraints.

## Coverage and limits

The SQL implementation checked at `82d1331` is [runs().complete](../../../packages/db/runs/index.ts) and its [migration](../../../packages/db/runs/001.sql). `FOR UPDATE` admits one owner. Receipts commit independently. Checking for missing digests takes one statement snapshot. References, jobs and state commit together or roll back. The two receipt identities are interchangeable for this count check. The model omits authorization, storage failures, liveness and worker execution. Recheck these assumptions and update the recorded commit after changing the implementation.

## Evidence and cleanup

Read `evidence/completion.json` for bounds and shortest failing traces. Run `pnpm verify:ingest` for [PostgreSQL replay](../../../packages/db/runs/db.test.ts) and [concurrent curl requests](../../../tests/ingest/live.ts). Confirm the failed job insert leaves no committed references and the retry seals once. The model creates only the report. The live launcher removes its temporary database and files.
