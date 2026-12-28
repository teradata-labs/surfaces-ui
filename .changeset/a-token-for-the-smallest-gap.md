---
"@surfaces-ui/tokens": minor
"@surfaces-ui/components": patch
---

A new spacing token, `--sf-space-half`, for the smallest gap or padding: half of `--sf-space-1`, rounded to a whole pixel, so 2px in a comfortable theme and in a compact one. The components use it where their stylesheet had a fixed 2px (the padding of a segmented control and the inset of its thumb, the gap between a label and its field, and the like), and `--sf-space-1` for three fixed 4px gaps in the draft card. Nothing moves in a comfortable theme; in a compact one (the Mono and Logbook themes among them) the 2px gaps stay 2px and the draft card's three gaps go from 4px to 3px, in step with the rest of the spacing.
