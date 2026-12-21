# Four simultaneous writers

## Sub-features

Backpressure and peak resident memory during durable writes.

## How to get to it (user POV)

Stream 100 distinct 1280×720 PNGs of about 1 MiB each across four writers.

## Driving it with Node

Run `node tests/storage/perf.ts`. The generator uses seeds 1 through 100. A separate Node process writes each batch into a new directory. The parent checks every file against its expected length and SHA-256. Inspect the warmup and five samples in `evidence/storage-perf.json`.

## Gotchas

`growthKiB` subtracts the starting resident set from the process high-water mark. The 131,072 KiB limit applies to every measured batch. Input reads count. Fixture generation and output verification run outside the measured process.
