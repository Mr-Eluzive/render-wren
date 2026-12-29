# Contract checks

| Requirement | Feature | Executable check |
| --- | --- | --- |
| R7, R14 | [Manifest submission](submission.md) | [HTTP replay](../../../../tests/contracts/live.ts) and [validation budget](../../../../tests/perf/manifest.ts) |
| R1, R7 | [Fixture retrieval](retrieval.md) | [SDK and curl](../../../../tests/contracts/live.ts) under [network isolation](../../../../deploy/offline.sh) |
| R7, R8 | [Live submission and replay](../../verify-ingest/features/upload.md) | [Binary transfers and progress](../../../../tests/ingest/live.ts) |
