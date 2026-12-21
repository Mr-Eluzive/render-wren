# My projects

## Sub-features

Keyboard sign-in, grant sources and effective role on desktop and mobile.

## How to get to it (user POV)

Sign in as Ada and open My projects. Ask the operator to add Ada to Design.

## Driving it with Playwright

Run [verify-web](../SKILL.md). The bridge fills Email and the password must remain redacted in its snapshot. Submit with Enter. Compare the `direct` and `joined` screenshots at widths 390 and 1280. Buttons starts as viewer. Design must grant reviewer access and reveal Cards.

## Gotchas

Keep the two browser contexts separate. Two tabs with one session cookie cannot prove independent session behavior.
