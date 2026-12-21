# Migration and rollback

## Sub-features

Empty install, replay, ownership constraints and atomic audit records.

## How to get to it (user POV)

Bootstrap an empty installation. Restart the API against a populated database.

## Driving it with Node

Run [verify-db](../SKILL.md). The suite migrates a fresh database, seeds two projects and repeats migration twice concurrently. A separate connection must still see both grants. Duplicate inserts must return 23505. A forced rollback must leave neither the team nor its audit row.

## Gotchas

The test needs an empty database. Reusing the seeded database causes duplicate email failures before the replay check.
