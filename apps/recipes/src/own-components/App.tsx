import { validateApp } from "@surfaces-ui/document";
import { AppView, useHashLocation } from "@surfaces-ui/runtime";
import { ticketsApp } from "./ticketsApp.js";
import { acmeCatalog } from "./catalog.js";
import { AcmeTheme, acmeNav, acmeRenderers } from "./renderers.js";

/** The whole app: one document, the team's catalog and renderers, and the address kept in the hash. */
export function App() {
  const location = useHashLocation();
  const problems = validateApp(ticketsApp, acmeCatalog);
  if (problems.length > 0) return <pre role="alert">{problems.map((p) => `${p.path}: ${p.message}`).join("\n")}</pre>;
  return <AppView app={ticketsApp} catalog={acmeCatalog} renderers={acmeRenderers} nav={acmeNav} themeScope={AcmeTheme} {...location} />;
}
