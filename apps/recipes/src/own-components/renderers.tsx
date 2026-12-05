import { type AppNavProps, type ComponentRenderer, type ThemeScopeProps, useAppLinks } from "@surfaces-ui/runtime";
import type { CSSProperties } from "react";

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

/** Plain HTML for each component of the catalog. A renderer is given props that were already checked and resolved. */
export const acmeRenderers: Record<string, ComponentRenderer> = {
  // A container is given its children as the document wrote them (`component`), and asks the runtime to draw them.
  Stack: ({ component, children }) => <div className="acme-stack">{children(component.children)}</div>,
  Title: ({ props }) => <h1>{words(props.text)}</h1>,
  Words: ({ props }) => <p>{words(props.text)}</p>,
  Entry: ({ props, component, setData }) => (
    <label className="acme-entry">
      {words(props.label)}
      <input value={words(props.value)} onChange={(event) => setData(component.value, event.target.value)} />
    </label>
  ),
  Press: ({ props, component, dispatch }) => (
    <button type="button" onClick={() => dispatch(component.action)}>
      {words(props.label)}
    </button>
  ),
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
