# My projects

## Sub-features

Keyboard sign-in, grant sources and effective role on desktop and mobile.

## How to get to it (user POV)

Sign in as Ada and open My projects. Ask the operator to add Ada to Design.

## Driving it with Playwright

Run [verify-web](../SKILL.md). The bridge fills Email and the password must remain redacted in its snapshot. Submit with Enter. Compare the `direct` and `joined` screenshots at widths 390 and 1280. Buttons starts as viewer. Design must grant reviewer access and reveal Cards.

The operator opens Administration while Playwright holds the directory response. My projects must stay visible until the response arrives. Follow Teams, Back and Forward. Verify the original header stays mounted and focus reaches the new heading.

## Gotchas

Keep the two browser contexts separate. Two tabs with one session cookie cannot prove independent session behavior.
