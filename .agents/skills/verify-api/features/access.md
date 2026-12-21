# Project access and credentials

## Sub-features

Current grants, separate bearer scopes, expiry, rotation, revocation and listing latency.

## How to get to it (user POV)

Use a personal token to read Cards as Ada. Rotate a project token in Buttons settings as a maintainer.

## Driving it with the SDK

Run [verify-api](../SKILL.md). Check the old personal token loses Cards after team removal. Rotating a Buttons token under Cards must fail with 404. Rotating it under Buttons must invalidate the old secret. The replacement must work until revoked. Check five p95 samples for 20 clients with 100 projects.

## Gotchas

Project tokens have no account access. The benchmark includes HTTP and JSON decoding and excludes browser rendering.
