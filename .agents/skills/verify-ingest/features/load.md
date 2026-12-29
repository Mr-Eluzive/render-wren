# Mixed load

## Sub-features

History latency and API memory while uploads stream to disk.

## How to get to it (user POV)

Read project history while several producers publish runs.

## Driving it with Node

Run [verify-ingest](../SKILL.md). Read `ingest-perf.json` and the transcript. Check four simultaneous uploads, twenty readers, at least 200 successful reads per measurement and five measured batches after warmup. Check the returned history and persisted work.

## Gotchas

The provisional limits are 300 ms median p95 and 256 MiB of additional peak API RSS. The loopback measurement excludes LAN latency and browser rendering. Main has no live run-list baseline.
