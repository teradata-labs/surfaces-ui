import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { validateApp } from "@surfaces-ui/document";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { AppView, type AppViewProps, type RunOperations, useHashLocation } from "@surfaces-ui/runtime";
import { useMemo } from "react";
import { deskApp } from "./deskApp.js";
import { muiCatalog } from "./catalog.js";
import { MuiTheme, muiNav, muiRenderers, useMuiConfirm } from "./renderers.js";

export interface DeskProps {
  /** Your backend's operations, and their definitions as it lists them. */
  operations: RunOperations;
  operationDefinitions: readonly OperationDefinition[];
  /** What an approval is bound to, as your backend computes it (`approvalDigest` from `@surfaces-ui/data`). */
  digest: AppViewProps["digest"];
  mode?: "light" | "dark";
}

/** The whole app: one document drawn with MUI, the approval asked in MUI's Dialog, the address kept in the hash. */
export function App({ operations, operationDefinitions, digest, mode = "light" }: DeskProps) {
  const location = useHashLocation();
  const { confirm, dialog } = useMuiConfirm();
  // A dark palette's error red is lightened so its text reads at 4.5:1 on MUI's dark paper.
  const theme = useMemo(() => createTheme({ palette: { mode, primary: { main: mode === "dark" ? "#7fcfb0" : "#0b5d43" }, ...(mode === "dark" ? { error: { main: "#ef9a9a" } } : {}) } }), [mode]);
  const problems = validateApp(deskApp, muiCatalog, { operations: operationDefinitions });
  if (problems.length > 0) return <pre role="alert">{problems.map((p) => `${p.path}: ${p.message}`).join("\n")}</pre>;
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <style>{".mui-desk main { max-width: 760px; margin: 0 auto; padding: 24px 16px; }"}</style>
      <AppView
        app={deskApp}
        catalog={muiCatalog}
        renderers={muiRenderers}
        nav={muiNav}
        themeScope={MuiTheme}
        operations={operations}
        operationDefinitions={operationDefinitions}
        confirm={confirm}
        digest={digest}
        className="mui-desk"
        {...location}
      />
      {dialog}
    </ThemeProvider>
  );
}
