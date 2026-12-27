import { validateApp } from "@surfaces-ui/document";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { AppView, type AppViewProps, type RunOperations, useHashLocation } from "@surfaces-ui/runtime";
import { useRef } from "react";
// The same document and catalog as the MUI recipe: a catalog says what each component takes, not how it is drawn.
import { deskApp } from "../mui-components/deskApp.js";
import { muiCatalog } from "../mui-components/catalog.js";
import { type DeskConfirm, defineDeskElements } from "./elements.js";
import { confirmWith, deskNav, deskRenderers } from "./renderers.js";

defineDeskElements();

export interface DeskProps {
  /** Your backend's operations, and their definitions as it lists them. */
  operations: RunOperations;
  operationDefinitions: readonly OperationDefinition[];
  /** What an approval is bound to, as your backend computes it (`approvalDigest` from `@surfaces-ui/data`). */
  digest: AppViewProps["digest"];
}

/** The whole app: one document drawn with web components, approval asked in `<desk-confirm>`, the address in the hash. */
export function App({ operations, operationDefinitions, digest }: DeskProps) {
  const location = useHashLocation();
  const dialog = useRef<DeskConfirm>(null);
  const problems = validateApp(deskApp, muiCatalog, { operations: operationDefinitions });
  if (problems.length > 0) return <pre role="alert">{problems.map((p) => `${p.path}: ${p.message}`).join("\n")}</pre>;
  return (
    <>
      <AppView app={deskApp} catalog={muiCatalog} renderers={deskRenderers} nav={deskNav} operations={operations} operationDefinitions={operationDefinitions} confirm={confirmWith(() => dialog.current)} digest={digest} {...location} />
      <desk-confirm ref={dialog as React.Ref<HTMLElement>} />
    </>
  );
}
