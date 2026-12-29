---
name: verify-db
description: Verify RenderWren PostgreSQL migrations, effective grants, transaction rollback and last-maintainer protection after identity changes.
---

# Verify the identity database

## Launch and doctor

Use Docker, Bash, OpenSSL, Node 24.22.2 and pnpm 11.25.0. Follow [offline setup](../../../deploy/README.md) to build the mirror and pull PostgreSQL. Run `docker run --rm --network none renderwren-postgres:02 postgres --version`. Expect 18.4. Use only disposable databases created by the launcher.

## Drive

Run `bash deploy/offline.sh` from the repository root for committed HEAD. For local edits, install with `pnpm install --frozen-lockfile`, install Chromium with `pnpm exec playwright install --only-shell chromium`, then run `pnpm verify:identity`. Both run `node --test packages/db/identity/db.test.ts` on a fresh `renderwren_test`. The first successful insert after migration proves readiness.

## Evidence and cleanup

The launcher also runs `node --test packages/db/runs/*.test.ts`. Verify cross-project foreign keys, duplicate completion, rollback and cursor ordering. See [completion schedules](../verify-formal/SKILL.md).

Read `evidence/offline-<commit>/transcript.log`. Check the [feature map](features/README.md) against the test names. A foreign key violation must yield SQLSTATE 23503. Both competing removals succeeding is a failure. The launcher removes its PostgreSQL container on exit. Keep the transcript and run only one writer per evidence directory.
