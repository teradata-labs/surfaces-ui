// MUI renderers for the catalog, the app's navigation as an MUI app bar, the theme request mapped onto an MUI
// theme, and an approval dialog drawn with MUI's Dialog. The runtime draws none of these: each is a slot.
import Alert from "@mui/material/Alert";
import AppBar from "@mui/material/AppBar";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MuiLink from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import MuiSelect from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { ThemeProvider, createTheme, useTheme } from "@mui/material/styles";
import { type AppNavProps, type ComponentRenderer, RUN_RISK, type RunAnswer, type RunApproval, type ThemeScopeProps, useAppLinks, useRunFieldError, useRunState } from "@surfaces-ui/runtime";
import { useEffect, useId, useMemo, useRef, useState } from "react";

const words = (value: unknown) => (value == null ? "" : String(value));
const pathOf = (value: unknown) => (value && typeof value === "object" && "@path" in value ? String((value as { "@path": unknown })["@path"]) : undefined);

function Field({ id, label, value, path, multiline, helperText, required, change }: { id: string; label: string; value: string; path?: string; multiline?: boolean; helperText?: string; required?: boolean; change(value: string): void }) {
  const refused = useRunFieldError(path);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (refused.first) input.current?.focus();
  }, [refused.first, refused.at]);
  return (
    <TextField
      id={`f-${id}`}
      inputRef={input}
      label={label}
      value={value}
      onChange={(event) => change(event.target.value)}
      multiline={multiline}
      minRows={multiline ? 3 : undefined}
      required={required}
      error={!!refused.message}
      helperText={refused.message ?? helperText}
      fullWidth
    />
  );
}

function Choice({ label, value, options, change }: { label: string; value: string; options: { value: string; label: string }[]; change(value: string): void }) {
  const id = useId();
  return (
    <FormControl fullWidth>
      <InputLabel id={id}>{label}</InputLabel>
      <MuiSelect labelId={id} label={label} value={options.some((o) => o.value === value) ? value : ""} onChange={(event) => change(String(event.target.value))}>
        {options.map((option) => (
          <MenuItem key={option.value} value={option.value}>
            {option.label}
          </MenuItem>
        ))}
      </MuiSelect>
    </FormControl>
  );
}

function Press({ id, label, variant, color, press }: { id: string; label: string; variant?: "contained" | "outlined" | "text"; color?: "primary" | "error"; press(): void }) {
  const { state, reread } = useRunState(id);
  const working = state?.status === "running" || state?.status === "approving";
  const refused = state && ["invalid", "refused", "stale", "failed"].includes(state.status);
  return (
    <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
      <Button variant={variant ?? "contained"} color={color ?? "primary"} aria-disabled={working || undefined} onClick={working ? undefined : press} sx={{ minHeight: 44 }}>
        {working ? `${label}…` : label}
      </Button>
      {refused && (
        <Alert severity="error" role="alert" sx={{ width: "100%" }}>
          {state.message}
        </Alert>
      )}
      {reread && (
        <Button variant="text" onClick={reread}>
          Read again
        </Button>
      )}
    </Stack>
  );
}

function AppLink({ text, to }: { text: string; to: string }) {
  const links = useAppLinks();
  return (
    <MuiLink
      href={links ? links.href(to) : to}
      onClick={(event) => {
        if (!links || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        links.go(to);
      }}
    >
      {text}
    </MuiLink>
  );
}

function Heading({ text, level }: { text: string; level: 1 | 2 }) {
  return (
    <Typography variant={level === 1 ? "h4" : "h6"} component={level === 1 ? "h1" : "h2"}>
      {text}
    </Typography>
  );
}

export const muiRenderers: Record<string, ComponentRenderer> = {
  Stack: ({ props, component, children }) => (
    <Stack direction={props.direction === "row" ? { xs: "column", sm: "row" } : "column"} spacing={2}>
      {children(component.children)}
    </Stack>
  ),
  Card: ({ props, component, children }) => (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={2}>
          {props.title ? <Heading text={words(props.title)} level={2} /> : null}
          {children(component.children)}
        </Stack>
      </CardContent>
    </Card>
  ),
  Heading: ({ props }) => <Heading text={words(props.text)} level={props.level === 2 ? 2 : 1} />,
  Text: ({ props }) => (
    <Typography color={props.tone === "secondary" ? "text.secondary" : "text.primary"}>{words(props.text)}</Typography>
  ),
  TextField: ({ props, component, setData }) => (
    <Field id={component.id} label={words(props.label)} value={words(props.value)} path={pathOf(component.value)} multiline={props.multiline === true} helperText={props.helperText as string | undefined} required={props.required === true} change={(value) => setData(component.value, value)} />
  ),
  Select: ({ props, component, setData }) => <Choice label={words(props.label)} value={words(props.value)} options={props.options as { value: string; label: string }[]} change={(value) => setData(component.value, value)} />,
  Button: ({ props, component, dispatch }) => <Press id={component.id} label={words(props.label)} variant={props.variant as "contained"} color={props.color as "primary"} press={() => dispatch(component.action)} />,
  Link: ({ props }) => <AppLink text={words(props.text)} to={words(props.to)} />,
  Alert: ({ props }) => <Alert severity={(props.severity as "info") ?? "info"}>{words(props.text)}</Alert>,
  Divider: () => <Divider />,
};

/** The app's navigation as an MUI app bar of links, the current one marked. */
export function muiNav({ title, items, go }: AppNavProps) {
  return (
    <AppBar position="static" color="primary" elevation={0}>
      <Toolbar component="nav" aria-label={title} sx={{ gap: 1, flexWrap: "wrap", py: 1 }}>
        <Typography component="p" variant="h6" sx={{ mr: 2 }}>
          {title}
        </Typography>
        {items.map((item) => (
          <Button
            key={item.to}
            href={item.href}
            color="inherit"
            aria-current={item.current ? "page" : undefined}
            variant={item.current ? "outlined" : "text"}
            onClick={(event) => {
              event.preventDefault();
              go(item.to);
            }}
            sx={{ minHeight: 44 }}
          >
            {item.label}
          </Button>
        ))}
      </Toolbar>
    </AppBar>
  );
}

/** A document's theme request onto MUI's theme: its accent becomes the primary colour, its radius the shape. */
export function MuiTheme({ request, children }: ThemeScopeProps) {
  const outer = useTheme();
  const theme = useMemo(() => createTheme(outer, { ...(request.accent ? { palette: { primary: { main: request.accent } } } : {}), ...(request.radius !== undefined ? { shape: { borderRadius: request.radius } } : {}) }), [outer, request.accent, request.radius]);
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}

/** Asks a person to approve an operation with MUI's Dialog. An irreversible one is allowed only once they type "confirm". */
export function useMuiConfirm() {
  const [asked, setAsked] = useState<{ request: RunApproval; answer(answer: RunAnswer | undefined): void } | undefined>();
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const confirm = (request: RunApproval) =>
    new Promise<RunAnswer | undefined>((resolve) => {
      setReason("");
      setTyped("");
      setAsked({ request, answer: (answer) => (setAsked(undefined), resolve(answer)) });
    });
  const request = asked?.request;
  const irreversible = request?.risk === RUN_RISK.irreversible;
  const ready = !!request && (!request.reasonRequired || reason.trim() !== "") && (!irreversible || typed.trim().toLowerCase() === "confirm");
  const dialog = (
    <Dialog open={!!asked} onClose={() => asked?.answer(undefined)} aria-labelledby="approve-title" aria-describedby="approve-detail">
      {request && (
        <>
          <DialogTitle id="approve-title">{request.title}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <DialogContentText id="approve-detail">{request.detail}</DialogContentText>
              {irreversible && <Alert severity="warning">This cannot be undone.</Alert>}
              {request.reasonRequired && <TextField label="Reason" required value={reason} onChange={(event) => setReason(event.target.value)} multiline minRows={2} />}
              {irreversible && <TextField label='Type "confirm" to allow it' value={typed} onChange={(event) => setTyped(event.target.value)} />}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => asked!.answer(undefined)}>Cancel</Button>
            <Button onClick={() => asked!.answer({ allow: false, reason })}>Don't allow</Button>
            <Button variant="contained" color={irreversible ? "error" : "primary"} aria-disabled={!ready || undefined} onClick={ready ? () => asked!.answer({ allow: true, reason }) : undefined}>
              Allow
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
  return { confirm, dialog };
}

