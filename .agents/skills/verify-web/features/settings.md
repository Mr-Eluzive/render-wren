# Project settings

## Sub-features

Team grants, last-maintainer protection, token rotation and audit history.

## How to get to it (user POV)

As the operator, open Administration, select Projects and create Navigation with yourself as maintainer. Open Project settings.

## Driving it with Playwright

Run [verify-web](../SKILL.md). The operator grants Design viewer access. Removing the operator must show an error about the last maintainer. Create, rotate and revoke Build. Check that the audit log contains three Build events.

## Gotchas

Capture only the grant list and audit history. Never save a screenshot of a token dialog. The test checks that the agent snapshot omits the replacement secret.
