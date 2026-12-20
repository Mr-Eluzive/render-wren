# Gallery and stories

## Sub-features

Browse states, edit the labelled field, and open and dismiss the dialog with the keyboard.

## How to get to it (user POV)

Run `pnpm dev` and open the local URL. Open `/case/dialog--closed`. Focus Record sighting, press Enter, then Escape. Focus returns to the trigger. In `pnpm storybook`, select Dialog, then Open. Its play function opens the dialog.

## Driving it with Chromium

Run `pnpm verify:storybook`. Inspect `ids.json` and the corresponding `app-` and `story-` PNGs. Each pair must match. The Species field must show Wren after the agent edits it.

## Gotchas

Compare isolated routes with the story iframe. The gallery and Storybook manager add different navigation. Stop manual dev servers with Ctrl+C.
