# Project isolation and immutable writes

## Sub-features

Project scoping, key validation, cancellation, image validation and repeat publication.

## How to get to it (user POV)

Call `putVerified`, `open` and `remove` with a project UUID and digest. Repeat with the memory provider.

## Driving it with Node

Run `node --test tests/storage/*.test.ts`. Both suites must reject traversal, bad digests and malformed PNGs. Cancel a stalled write, retry, then read the original bytes. Disk tests also check permissions, symlink rejection and an unchanged inode on replay.

## Gotchas

`open` starts reading on iteration. Always consume the stream before asserting an error.
