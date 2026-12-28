# Private artifact storage

The API and worker can use `ArtifactStore` from [index.ts](index.ts). Start with `diskStore(root)` on a single host. `memoryStore()` implements the same contract for tests and loses all data on exit.

```ts
const store = diskStore(root);
await store.putVerified(projectId, image, body, signal);
const chunks = store.open(projectId, image.sha256);
```

Use the lowercase project UUID from PostgreSQL and the lowercase SHA-256 from the manifest. `body` and `chunks` are async iterables of bytes. `open` reports `NOT_FOUND` during iteration. Authorize the project before any call. The provider has no account or HTTP context.

## Input limits

The provider checks the declared length (1 byte through 32 MiB), SHA-256 and `image/png`. It accepts static, non-interlaced, 8-bit grayscale or RGB screenshots with optional alpha. Each side can be at most 16,384 pixels and the image can contain at most 16,777,216 pixels. The validator checks the header, chunk boundaries, CRCs, compressed scanlines and filter bytes. Supported optional chunks are `PLTE` for truecolor, `tRNS`, `sRGB`, `gAMA`, `cHRM` and `pHYs`. Strip other metadata and convert indexed, interlaced or 16-bit images before calculating the manifest digest.

The caller owns request deadlines and must stop its source on cancellation. Pass the same `AbortSignal` to the source and `putVerified`. An abort before publication discards the stage. Once publication starts, retry an uncertain result with the same bytes and key.

## Local filesystem

Provision an existing private directory owned by the service account outside the web root. Use a local POSIX filesystem with hard links and directory `fsync`. Only trusted service processes may modify the tree. The adapter rejects symlinks in project and object paths. A process with write access to the directory can race path checks.

Each writer stages in a separate private file under the project directory. A successful write syncs the bytes, links the file at its digest without replacement, removes the stage and syncs the directories. Replays verify the incoming stream and the stored bytes. Allow enough space to stage each concurrent retry. `CORRUPT` means the existing object failed verification. Investigate and restore it from a verified copy. Ordinary reads stream stored bytes without a second digest check.

After an interruption, stop all writers before calling `recoverStaging(root)`. It removes regular `.stage-<UUIDv4>` files under project directories and returns the count. It preserves published objects, including files that still have a second staging link. Serialize `remove` with publication and reference changes for that key. Removing an absent object succeeds.

Run `pnpm verify:storage` from the repository root. See the [verification procedure](../../.agents/skills/verify-storage/SKILL.md) and [storage decision](../../docs/adr/004-storage.md). Upload reservations, database receipts and reference tracking belong to later phases.
