# Interrupted writes and retries

## Sub-features

Crash recovery, invisible staging and corruption detection.

## How to get to it (user POV)

Interrupt a screenshot transfer, restart the service and resend the same bytes.

## Driving it with Node

Run `node tests/storage/live.ts`. The parent observes 65,536 bytes in a private stage and kills the writer. Reads must return `NOT_FOUND` both before and after the kill. The next process removes exactly one stage and retries. The parent compares the returned bytes and hashes the published file independently.

## Gotchas

The test then changes one stored byte. A retry must report `CORRUPT` and leave the modified file untouched. Run recovery only after all writers have stopped.
