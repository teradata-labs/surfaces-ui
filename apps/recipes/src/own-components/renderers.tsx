import { type AppNavProps, type ComponentRenderer, type ThemeScopeProps, useAppLinks, useRunFieldError, useRunState } from "@surfaces-ui/runtime";
import { type CSSProperties, useEffect, useRef } from "react";

const words = (value: unknown) => (value == null ? "" : String(value));

/** A link to a route: the app says what address to show and how to go there in place. */
function Jump({ text, to }: { text: string; to: string }) {
  const links = useAppLinks();
  return (
    <a
      href={links ? links.href(to) : to}
      onClick={(event) => {
        if (!links || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        links.go(to);
      }}
    >
      {text}
    </a>
  );
}

const pathOf = (value: unknown) => (value && typeof value === "object" && "@path" in value ? String(value["@path"]) : undefined);

/**
 * A text box. When an operation was refused because of the value read from here, the server's words are shown
 * beside it (`useRunFieldError`), and the first one the server named takes focus.
 */
function Entry({ id, label, value, path, change }: { id: string; label: string; value: string; path?: string; change(value: string): void }) {
  const refused = useRunFieldError(path);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (refused.first) input.current?.focus();
  }, [refused.first, refused.at]);
  return (
    <div className="acme-entry">
      <label>
        {label}
        <input ref={input} value={value} onChange={(event) => change(event.target.value)} aria-invalid={refused.message ? true : undefined} aria-describedby={refused.message ? `${id}-error` : undefined} />
      </label>
      {refused.message && <span id={`${id}-error`}>{refused.message}</span>}
    </div>
  );
}

/**
 * A button. When it runs an operation, the shell says a success in its own live region; a refusal is the button's
 * to say (`useRunState`), or a person would hear nothing.
 */
function Press({ id, label, press }: { id: string; label: string; press(): void }) {
  const { state, reread } = useRunState(id);
  const working = state?.status === "running" || state?.status === "approving";
  return (
    <>
      <button type="button" aria-disabled={working || undefined} onClick={press}>
        {working ? `${label} (working)` : label}
      </button>
      {state && ["invalid", "refused", "stale", "failed"].includes(state.status) && <p role="alert">{state.message}</p>}
      {reread && (
        <button type="button" onClick={reread}>
          Read again
        </button>
      )}
    </>
  );
}

/** Plain HTML for each component of the catalog. A renderer is given props that were already checked and resolved. */
export const acmeRenderers: Record<string, ComponentRenderer> = {
  // A container is given its children as the document wrote them (`component`), and asks the runtime to draw them.
  Stack: ({ component, children }) => <div className="acme-stack">{children(component.children)}</div>,
  Title: ({ props }) => <h1>{words(props.text)}</h1>,
  Words: ({ props }) => <p>{words(props.text)}</p>,
  Entry: ({ props, component, setData }) => (
    <Entry label={words(props.label)} value={words(props.value)} path={pathOf(component.value)} id={component.id} change={(value) => setData(component.value, value)} />
  ),
  Press: ({ props, component, dispatch }) => <Press id={component.id} label={words(props.label)} press={() => dispatch(component.action)} />,
  Jump: ({ props }) => <Jump text={words(props.text)} to={words(props.to)} />,
};

/** The app's navigation, drawn the team's own way. */
export function acmeNav({ title, items, go }: AppNavProps) {
  return (
    <nav aria-label={title} className="acme-nav">
      {items.map((item) => (
        <a
          key={item.to}
          href={item.href}
          aria-current={item.current ? "page" : undefined}
          onClick={(event) => {
            event.preventDefault();
            go(item.to);
          }}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}

/**
 * A document may ask for a look (`theme`). The runtime hands the request over and draws nothing itself: here its
 * accent and corner radius become two of the team's own CSS variables, and the rest of the request is left alone.
 */
export function AcmeTheme({ request, children }: ThemeScopeProps) {
  const style = { "--acme-accent": request.accent, "--acme-radius": request.radius === undefined ? undefined : `${request.radius}px` } as CSSProperties;
  return (
    <div className="acme-theme" style={style}>
      {children}
    </div>
  );
}
