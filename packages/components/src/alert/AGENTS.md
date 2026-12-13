# `packages/components/src/alert`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `AlertsProvider` / `useAlerts` | Giving the alert components their backend (`Alerts`, `@surfaces-ui/data`) | `alerts` |
| `AlertList` | The alerts on a source: what each watches, how it stands, since when and how its last checks went, firing first; check now, mute, "Tell me", edit, delete after confirming | `sourceId`, `subscriber`, `history`, `onEdit`, `onContext` |
| `AlertEditor` | One alert to write or change: name, the number, when it fires, how often it is checked, who is told; "Check now" tries it and records nothing | `draft` (`AlertDraft`), `rule`, `proposedBy`, `savedBy`, `onSaved`, `onCancel`, `onContext` (helpers: `alertRuleFromDraft`, `alertDraftFromRule`, `alertRuleText`) |

## Rules

- **An alert is one summarised number against a limit, and nothing here decides it.** The number comes from the engine through the rule's query (`checkAlert` in `@surfaces-ui/data`, one aggregate, the rule's filters); the browser never reads rows to work it out. The components show what the backend's checks found (`AlertRule.state`, `lastValue`, `since`; `AlertEvent`s for the marks).
- **Nothing here sends anything or keeps time.** Who is told is a list of names the backend understands, and how often is a request (`every`: "15m", "1h", "1d"). The backend runs the checks on its own scheduler and tells the subscribers when a rule starts firing and when it stops (`memoryAlerts`' `onChange` is where). Say so in the UI wherever a person might think otherwise ("Your backend runs the checks").
- **A try is not a save.** "Check now" in the editor sends the draft (`CheckAlertRuleRequest.draft`), which records nothing. "Check now" in the list checks the stored rule, which records an event. Saving is based on the version the person opened (`expectedVersion`), and a stale one is refused with words that say to open it again.
- **Muting keeps checking.** A muted rule is still checked and recorded; only the telling stops. Mute and "Tell me" are toggle buttons (`aria-pressed`) whose names do not change with their state.
- State is never colour alone: each state has its words and symbol ("! Firing", "✓ Within limits"), the marks for past checks differ in height, and the strip is `aria-hidden` beside a sentence that says the same.
- A button's name starts with the words on it ("Check now: Refunds"); the alert's name is added for assistive technology in a `sf-visually-hidden` span, never by an `aria-label` that drops the visible words.
- The marks reuse the quality scorecard's (`.sf-quality-strip`, `.sf-quality-cell` in `src/pipeline`): one look for "how did the last runs go" across the library.
