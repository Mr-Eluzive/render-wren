# Revoked links

## Sub-features

Saved project links and access after team removal.

## How to get to it (user POV)

Open Cards with Enter, then reload after the operator removes Ada from Design.

## Driving it with Playwright

Run [verify-web](../SKILL.md). Both browser sessions must first receive 204 for Cards review access. After removal, each session must receive 404 for Cards and show Project unavailable on window focus and after reload. Returning to My projects must show Buttons with viewer access.

## Gotchas

Check the protected API response separately. The web server still returns the app shell for a saved route.
