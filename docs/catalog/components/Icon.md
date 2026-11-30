# Icon

One outline icon, in the text's color. Leave `label` out where words beside it say the same: it is then decoration and is not read aloud.

## Props

- `name`: icon name — What the icon means. Only these names exist, by category; an invented one is refused. actions: add adjust archive attach bookmark close confirm confirm-all download drag-handle duplicate edit erase export favorite filter generate import like link more more-below move open-elsewhere pause pin print redo refresh remove rename reset run save search select-all send settings share sort sort-ascending sort-descending stop subtract test undo upload; navigation: back bottom-panel collapse collapse-all dashboard expand expand-all first fit-to-view forward go-into grid-view hide-sidebar home last left-panel list-view maximize menu minimize move-down move-up next previous right-panel show-sidebar split-view wider zoom-in zoom-out; status: activity blocked bug decline error failure help hide info key loading lock notifications pending power protected shield show success target trend verified warning; people: add-person agent chat comment conversations map microphone organization people person place remove-person review sign-in sign-out tasks; content: align-left align-right bold book calendar code-file dark file folder history image italic label layers library light new-file new-folder note open-folder package plugin schedule tag text-file theme time; data: add-database anti-join area-chart bar-chart branch cloud code cohort column column-chart columns compare compute database dimension distribution flow formula full-join gauge incremental-load inner-join left-join line-chart lineage-downstream lineage-upstream load-data measure merge model money number percent pie-chart pivot query rows scatter-chart schema-drift search-database semantic-model server spreadsheet stacked-chart table terminal text tree workflow.
- `size` (optional): 16 | 20 | 24 — Pixels. Left out, it follows the text.
- `label` (optional): string | binding | call — What it says, read aloud, where no words beside it do.
- `minHeight` (optional): integer — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Icon name="left-join" size={24} label="Left join" />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "join",
  "component": "Icon",
  "name": "left-join",
  "size": 24,
  "label": "Left join"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "join",
  "elements": {
    "join": {
      "type": "Icon",
      "props": {
        "name": "left-join",
        "size": 24,
        "label": "Left join"
      }
    }
  }
}
```
