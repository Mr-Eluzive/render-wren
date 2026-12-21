# Accounts and sessions

## Sub-features

Single-use invitations, sign-in, request forgery protection, logout and disablement.

## How to get to it (user POV)

Invite Ada in Administration, accept the invitation, and sign in twice.

## Driving it with the SDK

Run [verify-api](../SKILL.md). Check that invitation replay fails and a session write without CSRF returns 403. The harness signs out between authentication and a pending token write. Expect 401 and no token row. Sign out one Ada session and read projects from both. Expect 401 and 200 respectively. Disabling Ada must invalidate her remaining session.

## Gotchas

Disablement returns 409 while Ada is the only maintainer. The harness grants another maintainer first.
