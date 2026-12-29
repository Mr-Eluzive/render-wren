# Resume and seal

## Sub-features

Project tokens, idempotency, quotas, missing digests, crash recovery and job creation.

## How to get to it (user POV)

Create a token in Project settings. Submit the [neutral example](../../../../packages/contracts/README.md#upload-the-neutral-fixture) and open the review URL with a user account.

## Driving it with curl

Run [verify-ingest](../SKILL.md). Curl disconnects during a two-image upload. The retry must return the original ID and outstanding digest. Both premature completion requests must return 409. A failure after publication leaves bytes on disk with no receipt. Resend the PNG, inject a failing job insert and retry completion twice concurrently. Verify both replies report the same queued run and SQL finds two receipts, two references and two jobs.

## Gotchas

Use the original submitting credential during replay. A second token may not poll that run. Never save a token, headers or database connection string in the evidence.
