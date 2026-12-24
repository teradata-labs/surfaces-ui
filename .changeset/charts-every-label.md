---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

Charts name every category, can colour bars by category, and draw a stacked area that can be read; a `Metric` can show a signed change.

- **Every category label is shown.** Where a label did not fit, the axis used to hide it (five of seven menu categories named, every other id). Labels now keep their place by trying, in turn, the label as it is, two lines, tilted, tilted and cut with an ellipsis, and only then thinning where the bands are narrower than a tilted label is tall. Horizontal bars widen their left margin to the longest label, up to 40% of the chart. The full text stays in the tooltip, the text reading and the table.
- **New: `colorBy: "category"`** gives each bar of a one-measure bar chart its category's colour from the theme, the same for the same value in any chart however each sorts, with no legend. Left out, one colour for one measure is still the default; with a `splitBy`, a measure on a line, or more categories than the palette has colours it is ignored and the chart's advice (for its author, not its readers) says why.
- **Changed: areas.** A stacked area's bands are now nearly opaque with a line of the surface colour between them, stacked with the largest at the foot whatever order the rows arrive in; the tooltip and a side legend list them from the top band down. An area with several series that is not stacked now draws plain lines, since translucent fills laid over each other turned grey; one area keeps its faint fill. The chart's advice prefers stacked bars to a stacked area over fewer than eight periods, and warns of more than four bands.
- **Changed: `Metric` `compare` shows a signed change** ("+12.4%", or percentage points for a percent format) with a tone from `better`, and the comparison replaces the metric's filter only on the column it names: a page filter list on other columns still applies to both numbers. It used to replace the metric's filters whole.
- **Changed: a stacked area's band keeps its colour wherever it is stacked.** A band takes the colour its value would have in a bar chart of the same rows (by the order the rows bring the values), not by its place in the stack, so a plan is one colour in a stacked bar chart and a stacked area on the same page.
