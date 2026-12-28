import { type DataRef, FileBrowser, type FilePlace, ObjectBrowser } from "@surfaces-ui/components";
import { useId, useState } from "react";
import { type DataDomain, domainRefs } from "./domains.js";
import { ChatIcon } from "./icons.js";

export interface AttachDataPanelProps {
  /** The source whose tables and storage are browsed. */
  sourceId?: string;
  sourceLabel?: string;
  /**
   * Subject areas to choose data by, before the tables themselves: a Domains tab, shown first. Each is a named group
   * of tables with a sentence about it; a person attaches a whole domain or one of its tables.
   */
  domains?: DataDomain[];
  /** Show the Tables tab. Default true when there is a source. */
  tables?: boolean;
  /** Show the Files tab. Default true. */
  files?: boolean;
  /** Extra places for the Files tab, such as folders already opened. */
  places?: FilePlace[];
  /** Offer a folder from the person's own computer. Default true. */
  local?: boolean;
  /** Hand tables, columns and files to the message being written. Names only. */
  onAttach(refs: DataRef[]): void;
  height?: number;
}

type Tab = "domains" | "tables" | "files";
const TAB_WORD: Record<Tab, string> = { domains: "Domains", tables: "Tables", files: "Files" };

/** Domains, tables and files to attach to a message, in tabs. */
export function AttachDataPanel({ sourceId, sourceLabel, domains, tables = !!sourceId, files = true, places, local = true, onAttach, height = 320 }: AttachDataPanelProps) {
  const tabs = [domains?.length ? ("domains" as const) : undefined, tables && sourceId ? ("tables" as const) : undefined, files ? ("files" as const) : undefined].filter((t) => t !== undefined);
  const [tab, setTab] = useState<Tab>(tabs[0] ?? "files");
  const id = useId();
  if (tabs.length === 0) return <p className="sf-chat-data-empty">Choose a data connection to browse its tables.</p>;
  const shown = tabs.includes(tab) ? tab : tabs[0]!;
  return (
    <div className="sf-chat-data">
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Data" className="sf-chat-tabs">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`${id}-${t}`}
              aria-selected={t === shown}
              aria-controls={`${id}-${t}-panel`}
              tabIndex={t === shown ? 0 : -1}
              className="sf-chat-tab"
              onClick={() => setTab(t)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  const next = tabs[(tabs.indexOf(t) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
                  setTab(next);
                  document.getElementById(`${id}-${next}`)?.focus();
                }
              }}
            >
              {TAB_WORD[t]}
            </button>
          ))}
        </div>
      )}
      <div role={tabs.length > 1 ? "tabpanel" : undefined} id={`${id}-${shown}-panel`} aria-labelledby={tabs.length > 1 ? `${id}-${shown}` : undefined}>
        {shown === "domains" && domains ? (
          <DomainList domains={domains} onAttach={onAttach} />
        ) : shown === "tables" && sourceId ? (
          <ObjectBrowser key={sourceId} sourceId={sourceId} height={height} attachLabel="Add to message" onAttach={(refs) => onAttach(refs)} />
        ) : (
          <FileBrowser key={sourceId ?? "local"} sourceId={sourceId} sourceLabel={sourceLabel} places={places} local={local} height={height} attachLabel="Add to message" onAttach={(refs) => onAttach(refs)} />
        )}
      </div>
    </div>
  );
}

/**
 * Subject areas, one row each: its name, a sentence and how many tables. "Add to message" attaches every table of
 * a domain; opened, a row lists its tables, each to attach alone.
 */
export function DomainList({ domains, onAttach }: { domains: DataDomain[]; onAttach(refs: DataRef[]): void }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string>();
  const [added, setAdded] = useState("");
  const id = useId();
  const words = search.trim().toLowerCase();
  const shown = words ? domains.filter((d) => `${d.title} ${d.description ?? ""} ${d.owner ?? ""} ${d.tables.map((t) => `${t.table} ${t.description ?? ""}`).join(" ")}`.toLowerCase().includes(words)) : domains;
  const attach = (refs: DataRef[], what: string) => {
    onAttach(refs);
    setAdded(`Added ${what} to the message.`);
  };
  return (
    <section className="sf-domains" aria-label="Domains">
      {domains.length > 5 && (
        <label className="sf-sessions-search">
          <ChatIcon name="search" />
          <span className="sf-a2-visually-hidden">Search domains</span>
          <input className="sf-input" type="search" placeholder="Search domains and their tables" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}
      <p className="sf-sessions-status" role="status">
        {added || (shown.length === domains.length ? `${domains.length} ${domains.length === 1 ? "domain" : "domains"}` : `${shown.length} of ${domains.length}`)}
      </p>
      <ul className="sf-session-rows">
        {shown.map((d) => {
          const isOpen = open === d.id;
          return (
            <li key={d.id} className="sf-domain" data-open={isOpen || undefined}>
              <div className="sf-domain-row">
                <button type="button" className="sf-session-open" aria-expanded={isOpen} aria-controls={`${id}-${d.id}`} onClick={() => setOpen(isOpen ? undefined : d.id)}>
                  <span className="sf-session-title">
                    <ChatIcon name="domain" />
                    {d.title}
                  </span>
                  <span className="sf-session-meta">{[`${d.tables.length} ${d.tables.length === 1 ? "table" : "tables"}`, d.owner && `Owner: ${d.owner}`, d.description].filter(Boolean).join(" · ")}</span>
                </button>
                <button type="button" className="sf-button" aria-label={`Add ${d.title} to message: ${d.tables.length} ${d.tables.length === 1 ? "table" : "tables"}`} onClick={() => attach(domainRefs(d), d.title)}>
                  Add
                </button>
              </div>
              {isOpen && (
                <div className="sf-domain-body" id={`${id}-${d.id}`}>
                  {d.description && <p className="sf-chat-panel-note">{d.description}</p>}
                  <ul className="sf-domain-tables" aria-label={`Tables in ${d.title}`}>
                    {d.tables.map((t) => (
                      <li key={`${t.catalog ?? ""}.${t.schema ?? ""}.${t.table}`}>
                        <span className="sf-domain-table">
                          <code>{t.table}</code>
                          {t.description && <span className="sf-session-meta">{t.description}</span>}
                        </span>
                        <button type="button" className="sf-chat-tool" data-icon-only="" aria-label={`Add ${t.table} to message`} title={`Add ${t.table} to message`} onClick={() => attach(domainRefs(d, [t]), t.table)}>
                          <ChatIcon name="plus" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <div className="sf-sessions-empty">No domain matches.</div>}
    </section>
  );
}
