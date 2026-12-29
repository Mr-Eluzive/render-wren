---
name: verify-storage
description: Verify RenderWren artifact providers, interrupted disk writes, replay integrity and four-writer memory use after storage changes.
---

# Verify artifact storage

## Launch and doctor

From the repository root run `node -v` and `pnpm -v`. Expect `v24.22.2` and `11.25.0`. Install with `pnpm install --frozen-lockfile`. Use a local POSIX filesystem with hard links, directory sync and at least 300 MiB of temporary space. Use only the temporary roots allocated by these scripts. Never point them at production data.

## Drive

Run `pnpm verify:storage`. Both providers must pass the same contract before the live test kills a writer. Check the [feature map](features/README.md) against the test names, filesystem observations and negative control. For committed HEAD, use [offline setup](../../../deploy/README.md) and `bash deploy/offline.sh`.

## Evidence and cleanup

Run [verify-ingest](../verify-ingest/SKILL.md) for a failure between file publication and receipt creation. The next upload must verify and adopt the orphan before sealing.

Read `evidence/storage.json` and `evidence/storage-perf.json`. The offline run places both beside `transcript.log` under `evidence/offline-<commit>/`. A visible partial object, acceptance of modified bytes or a measured run above 128 MiB additional peak RSS must fail. Run one check at a time per evidence directory. Each script removes its own temporary trees. Keep the reports and transcript.
