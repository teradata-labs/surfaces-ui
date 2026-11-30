import { CodeBlock, CONTROL_ICONS, ControlIcon, ItemControls, SegmentedControl, ThemeProvider, WORKSPACE_ICONS, Workspace, WorkspaceIcon, useTheme } from "@surfaces-ui/components";
import { CHAT_ICONS, ChatIcon } from "@surfaces-ui/chat";
import { ICON_NAMES, Icon, type IconName, isIconName } from "@surfaces-ui/icons";
import { ICONS } from "@surfaces-ui/icons/all";
import { ICON_GROUPS, type IconGroup } from "@surfaces-ui/icons/groups";
import { ICON_INFO, type IconInfo } from "@surfaces-ui/icons/info";
import { ICON_GROUP_LABELS, searchIcons } from "@surfaces-ui/icons/search";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { ICON_FORMS, type IconForm, iconCode, iconWords } from "../iconCode.js";
import { currentRoute, go, hrefOf, onRoute } from "../routes.js";

const SIZES = [16, 20, 24] as const;
const MODES = ["light", "dark"] as const;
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

/** What each source is called. */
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
  const panel = (name: IconName) => ({ id: name, title: iconWords(name), icon: <Icon icon={ICONS[name]} size="100%" />, content: <p className="hint">{iconWords(name)}</p> });
  const builtIn = { id: "data", title: "Data", icon: "data" as const, content: <p className="hint">Drawn by WorkspaceIcon</p> };
  return (
    <>
      <h3>Buttons</h3>
      <div className="icon-row">
        {(["left-join", "filter", "pivot", "undo"] as const).map((name, i) => (
          <button key={name} type="button" className="sf-button" data-variant={i === 0 ? "primary" : undefined}>
            <Icon icon={ICONS[name]} /> {iconWords(name)}
          </button>
        ))}
      </div>
      <h3>Icon buttons, one row of each size</h3>
      {SIZES.map((size) => (
        <div key={size} className="icon-row" data-tight="">
          {MIXED.map((name) => (
            <button key={name} type="button" className="sf-button icon-only" aria-label={`${iconWords(name)}, ${size}`} title={iconWords(name)}>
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
          ...(["left-join", "anti-join", "pivot", "schema-drift", "cohort"] as const).map((name) => ({ id: name, label: iconWords(name), icon: <Icon icon={ICONS[name]} size="100%" />, onSelect: none })),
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


/** What the page shows: kept in its address, so a search or one icon can be linked to. */
interface Shown {
  text: string;
  group?: IconGroup;
  source?: IconInfo["source"];
  icon?: IconName;
}

const GROUPS = Object.keys(ICON_GROUPS) as IconGroup[];

function fromAddress(): Shown {
  const { params } = currentRoute();
  const [group, from, icon] = [params.get("category"), params.get("from"), params.get("icon")];
  return {
    text: params.get("q") ?? "",
    group: GROUPS.find((one) => one === group),
    // `source` in an address is the site's own: the data picked.
    source: from === "surfaces" || from === "lucide" ? from : undefined,
    icon: isIconName(icon) ? icon : undefined,
  };
}

function toAddress({ text, group, source, icon }: Shown) {
  const params = new URLSearchParams();
  if (text.trim()) params.set("q", text.trim());
  if (group) params.set("category", group);
  if (source) params.set("from", source);
  if (icon) params.set("icon", icon);
  return { area: "icons", params };
}

/** The page's state and its address, kept as one. Typing is written a moment after it stops; opening an icon is a step Back undoes. */
function useShown() {
  const [shown, setShown] = useState(fromAddress);
  const writing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const stop = onRoute(() => {
      if (!writing.current && currentRoute().area === "icons") setShown(fromAddress());
    });
    return () => {
      stop();
      clearTimeout(timer.current);
    };
  }, []);
  const show = (next: Shown) => {
    setShown(next);
    clearTimeout(timer.current);
    const write = () => {
      writing.current = true;
      go(toAddress(next), { replace: !next.icon || next.icon === shown.icon, scroll: false });
      writing.current = false;
    };
    if (next.text !== shown.text) timer.current = setTimeout(write, 300);
    else write();
  };
  return [shown, show] as const;
}

/** One icon's details, over the page: how it looks at each size in both modes, and its code in every form. */
function Details({ name, onClose }: { name: IconName; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [form, setForm] = useState<IconForm>("react");
  const { source, group, meaning, words } = ICON_INFO[name];
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the Close button are the keyboard's ways out; a press outside is the pointer's.
    <dialog ref={dialog} className="icon-details sf-container" aria-labelledby={title} onClose={onClose} onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}>
      <div className="icon-details-body">
        <header className="card-head">
          <h2 id={title}>{name}</h2>
          <button type="button" className="sf-button icon-only" aria-label="Close" onClick={() => dialog.current?.close()}>
            <ControlIcon icon="close" />
          </button>
        </header>
        <p>{meaning}.</p>
        <dl className="icon-facts">
          <div>
            <dt>Source</dt>
            <dd>{SOURCE[source]}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{ICON_GROUP_LABELS[group]}</dd>
          </div>
          <div>
            <dt>Also found by</dt>
            <dd>{words.split(" ").join(", ")}</dd>
          </div>
        </dl>
        <BothModes>
          {() => (
            <div className="icon-large">
              <Icon icon={ICONS[name]} size="5rem" />
              {SIZES.map((size) => (
                <span key={size} className="icon-large-size">
                  <Icon icon={ICONS[name]} size={size} />
                  <span className="icon-name">{size}</span>
                </span>
              ))}
            </div>
          )}
        </BothModes>
        <h3>Code</h3>
        <SegmentedControl<IconForm> className="icon-forms" label="Write it as" value={form} onChange={setForm} options={ICON_FORMS.map(({ id, label }) => ({ value: id, label }))} />
        {iconCode(ICONS[name], form).map(({ about, language, code }) => (
          <section key={about} aria-label={about}>
            <p className="hint">{about}</p>
            <CodeBlock code={code} language={language} label={about} />
          </section>
        ))}
        <p className="hint">
          The props are on <a href={hrefOf("catalog?component=Icon")}>Icon's page in the catalog</a>, and how to choose and label an icon is in the <a href={hrefOf("docs?page=icons")}>icons guide</a>.
        </p>
      </div>
    </dialog>
  );
}

/** The icons found, as one stop in the tab order: the arrow keys, Home and End move between them, Enter opens one. */
function Found({ names, onOpen }: { names: IconName[]; onOpen(name: IconName): void }) {
  const list = useRef<HTMLUListElement>(null);
  const hint = useId();
  const [at, setAt] = useState(0);
  const here = Math.min(at, names.length - 1);
  const onKeyDown = (event: KeyboardEvent) => {
    const tiles = [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    // How many are on a line is the stylesheet's to say, so it is read from where they are.
    const across = Math.max(1, tiles.filter((tile) => tile.offsetTop === tiles[0]!.offsetTop).length);
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across, Home: -here, End: tiles.length - 1 - here };
    const by = step[event.key];
    if (by === undefined || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const next = here + by;
    if (next < 0 || next >= tiles.length) return;
    setAt(next);
    tiles[next]!.focus();
  };
  return (
    <>
      <p id={hint} className="sf-visually-hidden">
        Arrow keys move between icons, and Enter opens one.
      </p>
      <ul ref={list} className="icon-grid icon-found" aria-label="Icons" aria-describedby={hint} onKeyDown={onKeyDown}>
        {names.map((name, index) => (
          <li key={name}>
            <button type="button" className="icon-tile" data-icon-name={name} aria-haspopup="dialog" tabIndex={index === here ? 0 : -1} onFocus={() => setAt(index)} onClick={() => onOpen(name)}>
              <Icon icon={ICONS[name]} size={24} />
              <span className="icon-tile-name">{name}</span>
              <span className="icon-name">{SOURCE[ICON_INFO[name].source]}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The set as a reference: search it, open an icon for its code, then see both sources beside each other and in use. */
export function IconsPage() {
  const [shown, show] = useShown();
  const search = useRef<HTMLInputElement>(null);
  const names = useMemo(() => searchIcons(shown), [shown]);
  const { text, group, source, icon } = shown;
  // How many each source would show under the same words and category.
  const count = (from?: IconInfo["source"]) => searchIcons({ text, group, source: from }).length;
  const narrowed = Boolean(text.trim() || group || source);
  // However the details were closed (Escape, the button, Back), focus returns to the tile they were opened from, or to
  // the search when the icon came by its address and is not among those found.
  const open = useRef(icon);
  useEffect(() => {
    const was = open.current;
    open.current = icon;
    if (was && !icon) (document.querySelector<HTMLElement>(`[data-icon-name="${was}"]`) ?? search.current)?.focus();
  }, [icon]);
  return (
    <div className="icons-page">
      <section className="card" aria-label="Find an icon">
        <div className="card-head">
          <h2>Find an icon</h2>
        </div>
        <div className="icon-search" role="search">
          <label className="icon-field icon-field-wide">
            <span>Search</span>
            <input ref={search} className="sf-input" type="search" value={text} placeholder="Name, meaning or another word: bin, sql join" onChange={(event) => show({ ...shown, text: event.target.value })} />
          </label>
          <label className="icon-field">
            <span>Category</span>
            <select className="sf-input" value={group ?? ""} onChange={(event) => show({ ...shown, group: GROUPS.find((one) => one === event.target.value) })}>
              <option value="">All categories</option>
              {GROUPS.map((one) => (
                <option key={one} value={one}>
                  {ICON_GROUP_LABELS[one]}
                </option>
              ))}
            </select>
          </label>
          <SegmentedControl
            label="Icon source"
            value={source ?? "all"}
            onChange={(value) => show({ ...shown, source: value === "surfaces" || value === "lucide" ? value : undefined })}
            options={[
              { value: "all", label: `All (${count()})` },
              { value: "surfaces", label: `${SOURCE.surfaces} (${count("surfaces")})` },
              { value: "lucide", label: `${SOURCE.lucide} (${count("lucide")})` },
            ]}
          />
        </div>
        <p className="hint" role="status">
          {narrowed ? `${names.length} of ${ICON_NAMES.length} icons match.` : `${ICON_NAMES.length} icons. Choose one for its code.`}
        </p>
        {names.length > 0 ? (
          <Found names={names} onOpen={(name) => show({ ...shown, icon: name })} />
        ) : (
          <div className="icon-none">
            <p>
              No icon matches{text.trim() ? ` "${text.trim()}"` : ""}
              {group ? ` in ${ICON_GROUP_LABELS[group]}` : ""}
              {source ? ` from ${SOURCE[source]}` : ""}. Try one plain word for what it means, such as "delete" or "table".
            </p>
            <button
              type="button"
              className="sf-button"
              onClick={() => {
                show({ text: "" });
                search.current?.focus();
              }}
            >
              Show all icons
            </button>
          </div>
        )}
      </section>
      {icon && <Details key={icon} name={icon} onClose={() => show({ ...shown, icon: undefined })} />}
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
      <section className="card" aria-label="Surfaces UI beside Lucide">
        <div className="card-head">
          <h2>Surfaces UI beside Lucide</h2>
        </div>
        <p className="hint">Each row starts with an icon drawn for Surfaces UI at 16, 20 and 24 pixels, then the Lucide icons it is likely to sit beside.</p>
        <BothModes>
          {() =>
            PAIRS.map(({ drawn, beside }) => (
              <ul key={drawn} className="icon-grid" data-pairs="" aria-label={iconWords(drawn)}>
                {[drawn, ...beside].map((name) => (
                  <Cell key={name} name={name} />
                ))}
              </ul>
            ))
          }
        </BothModes>
      </section>
    </div>
  );
}
