# History and image access

## Sub-features

Shareable branch filters, run progress, case selection and private screenshots.

## How to get to it (user POV)

In `pnpm demo`, sign in as Ada and open Cards. Set Branch to `feature/cards`, apply filters and reload. Open Field guide. Return with Back.

## Driving it with Playwright

Run [verify-ingest](../SKILL.md). Compare `history-390.png` and `history-1280.png` with the corresponding `run-*.png`. All three filters must survive reload and Back. The browser must decode the selected PNG and reopen the saved Compact card finding. After the operator removes Ada from Design, both sessions and her personal credential must receive 404 for saved images. Switching cases while the browser rechecks access must still end on **Run unavailable**.

## Gotchas

Use separate browser profiles for Ada and the operator. Queued comparisons stay pending until the worker phase. The demo uses synthetic scan data.
