---
"@surfaces-ui/components": minor
"@surfaces-ui/page": minor
---

Charts give their numbers by default, with no new props.

- **Bars carry their amounts**: up to 24 unstacked bars, and the parts of up to 6 stacked bars. An axis writes a number in full under ten thousand ("1,200", not "1.2K"), so it agrees with the bars.
- **A category with no value is "No value"**, drawn last, where it was "null". A click on it reports `null`. Set the words with the label `chart.noValue`.
- **A split line no longer slopes across points a group has no rows for**: the amount there is 0 for a sum or a count, and the line breaks for anything else.
- **A funnel is drawn as centred bars**, each named with its amount and its share of the largest stage.
- **A heat map writes its cells' numbers** where they fit, names its months briefly, marks an empty cell with a dash and puts figures at the ends of its legend.
- **A flow chart is one colour with quiet nodes**, each named with its amount, ordered so the fewest ribbons cross.
- **A line named at its end has room for its whole name**, and a stack with more parts than the theme has colours gives each its own tint. The note that colours repeat now shows only past three times the palette.
- **Changed: a chart's advice goes to the console in a production build**, and stays on the page in development. `advice` now also takes `"console"`; `advice: true` always shows it on the page.
