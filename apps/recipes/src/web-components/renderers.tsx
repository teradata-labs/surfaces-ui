// The MUI recipe's catalog drawn with the team's own web components (elements.ts) instead of MUI. React 19 sets a
// custom element's properties and listens for its events by name (`ondesk-input` for `desk-input`), so a renderer
// returns the element as it would a <div>. Three renderers draw what an operation's server said: a field the server
// refused, a button's run, and the approval asked in `<desk-confirm>`.
import { type AppNavProps, type ComponentRenderer, RUN_RISK, type RunAnswer, type RunApproval, useAppLinks, useRunFieldError, useRunState } from "@surfaces-ui/runtime";
import { useEffect, useRef } from "react";
import type { DeskConfirm, DeskField, DeskSelect } from "./elements.js";

type Base = { children?: React.ReactNode; class?: string; ref?: React.Ref<HTMLElement> };
type Input = { "ondesk-input"?: (event: CustomEvent<string>) => void };
declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "desk-card": Base & { heading?: string };
      "desk-field": Base & Input & { label: string; value: string; help?: string; error?: string; required?: boolean; multiline?: boolean };
      "desk-select": Base & Input & { label: string; value: string; options: { value: string; label: string }[] };
      "desk-button": Base & { variant?: string; busy?: boolean; "ondesk-press"?: () => void };
      "desk-alert": Base & { severity?: string };
      "desk-confirm": Base;
    }
  }
}

const words = (value: unknown) => (value == null ? "" : String(value));
const pathOf = (value: unknown) => (value && typeof value === "object" && "@path" in value ? String((value as { "@path": unknown })["@path"]) : undefined);

function Field({ label, value, path, multiline, help, required, change }: { label: string; value: string; path?: string; multiline?: boolean; help?: string; required?: boolean; change(value: string): void }) {
  const refused = useRunFieldError(path);
  const field = useRef<DeskField>(null);
  useEffect(() => {
    if (refused.first) field.current?.focus();
  }, [refused.first, refused.at]);
  return <desk-field ref={field as React.Ref<HTMLElement>} label={label} value={value} help={help} error={refused.message} required={required || undefined} multiline={multiline || undefined} ondesk-input={(event) => change(event.detail)} />;
}

function Choice({ label, value, options, change }: { label: string; value: string; options: { value: string; label: string }[]; change(value: string): void }) {
  // `options` is an array, so it is set as a property; React 19 does that because the element has one.
  const select = useRef<DeskSelect>(null);
  return <desk-select ref={select as React.Ref<HTMLElement>} label={label} value={value} options={options} ondesk-input={(event) => change(event.detail)} />;
}

function Press({ id, label, variant, color, press }: { id: string; label: string; variant?: string; color?: string; press(): void }) {
  const { state, reread } = useRunState(id);
  const working = state?.status === "running" || state?.status === "approving";
  const refused = state && ["invalid", "refused", "stale", "failed"].includes(state.status);
  return (
    <div className="desk-press">
      <desk-button variant={color === "error" ? "danger" : variant === "contained" || !variant ? "primary" : "secondary"} busy={working || undefined} ondesk-press={press}>
        {working ? `${label}…` : label}
      </desk-button>
      {refused && <desk-alert severity="error">{state.message}</desk-alert>}
      {reread && (
        <desk-button variant="secondary" ondesk-press={reread}>
          Read again
        </desk-button>
      )}
    </div>
  );
}

function AppLink({ text, to }: { text: string; to: string }) {
  const links = useAppLinks();
  return (
    <a
      className="desk-link"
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

export const deskRenderers: Record<string, ComponentRenderer> = {
  Stack: ({ props, component, children }) => <div className={`desk-stack${props.direction === "row" ? " row" : ""}`}>{children(component.children)}</div>,
  Card: ({ props, component, children }) => (
    <desk-card heading={props.title ? words(props.title) : undefined}>
      <div className="desk-stack">{children(component.children)}</div>
    </desk-card>
  ),
  Heading: ({ props }) => (props.level === 2 ? <h2 className="desk-h2">{words(props.text)}</h2> : <h1>{words(props.text)}</h1>),
  Text: ({ props }) => <p className={`desk-text${props.tone === "secondary" ? " secondary" : ""}`}>{words(props.text)}</p>,
  TextField: ({ props, component, setData }) => (
    <Field label={words(props.label)} value={words(props.value)} path={pathOf(component.value)} multiline={props.multiline === true} help={props.helperText as string | undefined} required={props.required === true} change={(value) => setData(component.value, value)} />
  ),
  Select: ({ props, component, setData }) => <Choice label={words(props.label)} value={words(props.value)} options={props.options as { value: string; label: string }[]} change={(value) => setData(component.value, value)} />,
  Button: ({ props, component, dispatch }) => <Press id={component.id} label={words(props.label)} variant={props.variant as string} color={props.color as string} press={() => dispatch(component.action)} />,
  Link: ({ props }) => <AppLink text={words(props.text)} to={words(props.to)} />,
  Alert: ({ props }) => <desk-alert severity={(props.severity as string) ?? "info"}>{words(props.text)}</desk-alert>,
  Divider: () => <hr />,
};

/** The app's navigation: a bar of links, the current one marked. */
export function deskNav({ title, items, go }: AppNavProps) {
  return (
    <nav className="desk-bar" aria-label={title}>
      <p>{title}</p>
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

/** The runtime's approval request asked in a `<desk-confirm>` element. */
export const confirmWith = (element: () => DeskConfirm | null) => async (request: RunApproval): Promise<RunAnswer | undefined> =>
  element()?.ask({ title: request.title, detail: request.detail, reasonRequired: request.reasonRequired, irreversible: request.risk === RUN_RISK.irreversible });
