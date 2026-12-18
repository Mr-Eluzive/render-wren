# ADR 002 · Evaluate project grants at request time

**Proposed** · R2, R3

A user may belong to zero or many teams. Materializing inherited grants into a user table makes it hard to distinguish direct access during removal. Store both grant sources separately in PostgreSQL. Compute the maximum role across direct and joined team grants in one indexed query. Apply the same predicate to listings, counts, detail, artifacts and mutations. Scope every child lookup to its parent project. Return 404 for inaccessible objects and 403 for an insufficient role on a visible project.

Bootstrap once via a local administrative command. Use invited local accounts, Argon2id hashes and revocable server sessions with secure HttpOnly cookies and CSRF protection. Check account state and grants on every request. Serialize grant edits with sensitive project decisions and audit actor, action, target and time. Revalidate maintainer coverage on membership changes and account disablement.

Use separate hashed, expiring, rotatable project credentials for CI. Allow submission and polling of their own runs only. Never return credentials in logs, browser bundles or Git config. Give third-party interactive clients user-scoped revocable credentials bounded by current grants. Defer directory sync. The cost is an authorization query per request. Test revocation using existing sessions and cached URLs.
