# Live grants

## Sub-features

Role precedence, account state, team membership and maintainer coverage.

## How to get to it (user POV)

Give two people maintainer access. Try to remove both grants at the same time.

## Driving it with Node

Run [verify-db](../SKILL.md). The test compares direct and inherited roles with an independent SQL union. One concurrent removal must fail with `LAST_MAINTAINER`. Check that one maintainer survives both the direct race and the team removal against account disablement.

## Gotchas

The operator needs an explicit project grant. The test expects an unassigned operator to see no projects.
