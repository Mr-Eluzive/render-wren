# ADR 004 · Stream immutable artifacts and commit receipts

**Proposed** · R8, R9

Keep relational records in PostgreSQL and PNGs in private storage. Database blobs simplify transactions but enlarge backups and couple reads to upload traffic. Browser-visible bucket URLs complicate revocation. Start with authenticated API streaming to local disk. Defer direct uploads and S3-compatible storage until the same contract tests pass.

1. Reserve a project-scoped upload with declared size and SHA-256. Enforce byte, count and time budgets. Never accept a client filesystem path.
2. Stream to a unique temporary object with backpressure. Validate bytes, PNG format, dimensions and digest. Publish atomically without overwriting existing bytes. Record a verified receipt only after durable publication. A retry can verify and adopt an orphan. Keep staging private.
3. Lock the run, check all required receipts and seal the manifest. Insert comparison jobs and references in the same SQL transaction. Missing bytes leave the run open. Replays return current state.
4. Lease jobs with PostgreSQL SKIP LOCKED and a fencing token. Publish derived objects through the same interface. Commit results only for the current lease. Retry transient errors with backoff and a finite limit. Persist terminal errors.

Use keys scoped by project and digest. Deduplicate only within that project. Protect pending writes with reservations. Garbage collection marks unreferenced objects after a grace period, rechecks under the same object lock used by writers and prevents new references during deletion. Pin active baselines and retained evidence. Default to no automatic history pruning until retention is configured.

For backup, pause writes, jobs and collection, snapshot the database and volume together, then resume. Restore into an isolated instance and verify every referenced digest before reopening. To change providers, copy and verify immutable bytes, switch provider mappings during a write pause and retain the original through rollback. Multiple hosts require shared storage.
