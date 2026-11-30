import { CONTROL_ICONS, ControlIcon, ItemControls, SegmentedControl, ThemeProvider, WORKSPACE_ICONS, Workspace, WorkspaceIcon, useTheme } from "@surfaces-ui/components";
import { CHAT_ICONS, ChatIcon } from "@surfaces-ui/chat";
import { ICON_NAMES, Icon, type IconName } from "@surfaces-ui/icons";
import { ICONS, ICON_INFO, type IconGroup } from "@surfaces-ui/icons/all";
import { type ReactNode, useState } from "react";

const SIZES = [16, 20, 24] as const;
const MODES = ["light", "dark"] as const;
const GROUPS: { id: IconGroup; label: string }[] = [
  { id: "actions", label: "Actions" },
  { id: "navigation", label: "Getting around" },
  { id: "status", label: "Status and safety" },
  { id: "people", label: "People and conversation" },
  { id: "content", label: "Content and text" },
  { id: "data", label: "Data and analytics" },
];
/** Each icon drawn for Surfaces UI, with the Lucide icons it is likely to sit beside. */
const PAIRS: { drawn: IconName; beside: IconName[] }[] = [
  { drawn: "left-join", beside: ["table", "columns", "merge"] },
  { drawn: "inner-join", beside: ["filter", "database", "compare"] },
  { drawn: "full-join", beside: ["layers", "rows", "merge"] },
  { drawn: "anti-join", beside: ["hide", "blocked", "filter"] },
  { drawn: "dimension", beside: ["measure", "number", "text"] },
  { drawn: "lineage-upstream", beside: ["workflow", "branch", "flow"] },
  { drawn: "lineage-downstream", beside: ["workflow", "tree", "flow"] },
  { drawn: "pivot", beside: ["table", "sort", "spreadsheet"] },
  { drawn: "incremental-load", beside: ["load-data", "schedule", "refresh"] },
  { drawn: "schema-drift", beside: ["column", "columns", "warning"] },
  { drawn: "semantic-model", beside: ["model", "layers", "database"] },
  { drawn: "cohort", beside: ["column-chart", "calendar", "people"] },
];
/** Both sources alternating, as a toolbar mixes them. */
const MIXED: IconName[] = ["undo", "redo", "left-join", "filter", "inner-join", "sort", "pivot", "measure", "dimension", "search", "lineage-upstream", "workflow", "cohort", "column-chart", "schema-drift", "settings"];

const words = (name: string) => name.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());
const SOURCE = { surfaces: "Surfaces UI", lucide: "Lucide" } as const;

function Cell({ name }: { name: IconName }) {
  const { source } = ICON_INFO[name];
  return (
    <li className="icon-cell" data-source={source}>
      <span className="icon-sizes">
        {SIZES.map((size) => (
          <Icon key={size} icon={ICONS[name]} size={size} />
        ))}
      </span>
      <span className="icon-name">{name}</span>
      <span className="icon-source">{SOURCE[source]}</span>
    </li>
  );
}

/** The same thing twice, in the page's theme in light and in dark. */
function BothModes({ children }: { children: (mode: "light" | "dark") => ReactNode }) {
  const { theme } = useTheme();
  return (
    <div className="icon-modes">
      {MODES.map((mode) => (
        <ThemeProvider key={`${theme.name}-${mode}`} scope="scoped" storage={null} initialTheme={theme} initialMode={mode}>
          <div className="icon-mode sf-container" role="group" aria-label={mode === "light" ? "Light" : "Dark"}>
            {children(mode)}
          </div>
        </ThemeProvider>
      ))}
    </div>
  );
}

function InUse({ mode }: { mode: string }) {
  const none = () => undefined;
  const panel = (name: IconName) => ({ id: name, title: words(name), icon: <Icon icon={ICONS[name]} size="100%" />, content: <p className="hint">{words(name)}</p> });
  const builtIn = { id: "data", title: "Data", icon: "data" as const, content: <p className="hint">Drawn by WorkspaceIcon</p> };
  return (
    <>
      <h3>Buttons</h3>
      <div className="icon-row">
        {(["left-join", "filter", "pivot", "undo"] as const).map((name, i) => (
          <button key={name} type="button" className="sf-button" data-variant={i === 0 ? "primary" : undefined}>
            <Icon icon={ICONS[name]} /> {words(name)}
          </button>
        ))}
      </div>
      <h3>Icon buttons, one row of each size</h3>
      {SIZES.map((size) => (
        <div key={size} className="icon-row" data-tight="">
          {MIXED.map((name) => (
            <button key={name} type="button" className="sf-button icon-only" aria-label={`${words(name)}, ${size}`} title={words(name)}>
              <Icon icon={ICONS[name]} size={size} />
            </button>
          ))}
        </div>
      ))}
      <h3>Item controls</h3>
      <ItemControls
        label={`Join controls, ${mode}`}
        show="always"
        controls={[
          { id: "undo", label: "Undo", icon: "undo", onSelect: none },
          { id: "redo", label: "Redo", icon: "redo", onSelect: none },
          { id: "edit", label: "Change", icon: "edit", onSelect: none },
          ...(["left-join", "anti-join", "pivot", "schema-drift", "cohort"] as const).map((name) => ({ id: name, label: words(name), icon: <Icon icon={ICONS[name]} size="100%" />, onSelect: none })),
          { id: "duplicate", label: "Duplicate", icon: "duplicate", onSelect: none },
          { id: "remove", label: "Remove", icon: "remove", onSelect: none, danger: true },
        ]}
      />
      <h3>A workspace rail</h3>
      <Workspace
        label={`Sample panels, ${mode}`}
        height="22rem"
        panels={[builtIn, ...(["semantic-model", "workflow", "lineage-downstream", "history", "incremental-load", "settings"] as const).map(panel)]}
        defaultLayout={{ columns: [["data"]], hidden: ["semantic-model", "workflow", "lineage-downstream", "history", "incremental-load", "settings"] }}
      />
    </>
  );
}

type Shown = "all" | keyof typeof SOURCE;

/** Every icon in the set at the sizes it is used, from either source or both, in light and dark, and inside real controls. */
export function IconsPage() {
  const [shown, setShown] = useState<Shown>("all");
  const from = (source: Shown) => ICON_NAMES.filter((name) => source === "all" || ICON_INFO[name].source === source);
  const names = from(shown);
  return (
    <div className="icons-page">
      <section className="card" aria-label="Surfaces UI beside Lucide">
        <div className="card-head">
          <h2>Surfaces UI beside Lucide</h2>
        </div>
        <p className="hint">Each row starts with an icon drawn for Surfaces UI at 16, 20 and 24 pixels, then the Lucide icons it is likely to sit beside.</p>
        <BothModes>
          {() =>
            PAIRS.map(({ drawn, beside }) => (
              <ul key={drawn} className="icon-grid" data-pairs="" aria-label={words(drawn)}>
                {[drawn, ...beside].map((name) => (
                  <Cell key={name} name={name} />
                ))}
              </ul>
            ))
          }
        </BothModes>
      </section>
      <section className="card" aria-label="In use">
        <div className="card-head">
          <h2>In buttons, controls and a rail</h2>
        </div>
        <BothModes>{(mode) => <InUse mode={mode} />}</BothModes>
      </section>
      <section className="card" aria-label="The sets the components already had">
        <div className="card-head">
          <h2>The three older sets</h2>
        </div>
        <p className="hint">Drawn at the same weight, with shapes of their own. Add, close, undo and redo come from this set.</p>
        <BothModes>
          {() => (
            <>
              <h3>Controls</h3>
              <div className="icon-row">{CONTROL_ICONS.map((icon) => <ControlIcon key={icon} icon={icon} />)}</div>
              <h3>Workspace</h3>
              <div className="icon-row">{WORKSPACE_ICONS.map((icon) => <WorkspaceIcon key={icon} icon={icon} title={icon} />)}</div>
              <h3>Chat</h3>
              <div className="icon-row">{CHAT_ICONS.map((name) => <ChatIcon key={name} name={name} />)}</div>
            </>
          )}
        </BothModes>
      </section>
      <section className="card" aria-label="Every icon">
        <div className="card-head">
          <h2>Every icon</h2>
          <SegmentedControl
            label="Icon source"
            value={shown}
            onChange={(value) => setShown(value === "surfaces" || value === "lucide" ? value : "all")}
            options={[
              { value: "all", label: `All (${from("all").length})` },
              { value: "surfaces", label: `${SOURCE.surfaces} (${from("surfaces").length})` },
              { value: "lucide", label: `${SOURCE.lucide} (${from("lucide").length})` },
            ]}
          />
        </div>
        {GROUPS.map(({ id, label }) => ({ id, label, icons: names.filter((name) => ICON_INFO[name].group === id) }))
          .filter(({ icons }) => icons.length > 0)
          .map(({ id, label, icons }) => (
            <section key={id} className="icon-group" aria-label={label}>
              <h3>{label}</h3>
              <BothModes>
                {() => (
                  <ul className="icon-grid">
                    {icons.map((name) => (
                      <Cell key={name} name={name} />
                    ))}
                  </ul>
                )}
              </BothModes>
            </section>
          ))}
      </section>
    </div>
  );
}
