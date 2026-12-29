---
name: verify-ingest
description: Verify RenderWren resumable uploads, private run history, screenshot access and mixed upload and read load with real PostgreSQL, disk, curl and Chromium.
---

# Verify run ingestion

## Launch and doctor

Use Node 24.22.2, pnpm 11.25.0, Docker, Bash, OpenSSL and curl 7.82 or newer. From the repository root run `pnpm install --frozen-lockfile`, `pnpm exec playwright install --only-shell chromium` and `bash deploy/postgres.sh pull`. Check `docker run --rm --network none renderwren-postgres:02 postgres --version` reports 18.4. Use only disposable databases and temporary artifact directories created by the launcher.

## Drive

Run `pnpm verify:ingest`. For committed HEAD follow [offline setup](../../../deploy/README.md) and run `bash deploy/offline.sh`. Run one check at a time in this checkout. The first operator login and successful project token creation establish readiness. Follow the [feature map](features/README.md) and [bounded model](../verify-formal/SKILL.md).

## Evidence and cleanup

Inspect `evidence/ingest.json`, `completion.json`, `ingest-perf.json` and `access/`. Offline CI puts them under `evidence/offline-<commit>/` with `transcript.log`. Reject a successful read after revocation, premature sealing, leaked secrets or duplicate jobs. Preserve the reports. The launcher closes the services and removes the database and scratch directories.
