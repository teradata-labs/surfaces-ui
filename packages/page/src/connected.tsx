import { pageDataSource } from "@surfaces-ui/data";
import type { PageDocument } from "@surfaces-ui/spec";
import { type ConnectorHost, type ConnectorSource, connectorDataSource, withPageRows } from "./connector.js";
import { type MountOptions, type MountedPage, mountPage } from "./index.js";

export * from "./index.js";
export { type ConnectorHost, type ConnectorSource, connectorCaller, connectorDataSource, withPageRows } from "./connector.js";

export interface ConnectedOptions extends Omit<MountOptions, "dataSource"> {
  /** The databases the page reads, each through one of the viewer's connectors. */
  sources: ConnectorSource[];
  /**
   * The host's connectors. Left out, it is asked of a Claude artifact
   * (`claude.use("mcp")`); the artifact must be published with the `mcp`
   * capability naming each connector and its query tool.
   */
  host?: ConnectorHost;
}

async function claudeHost(): Promise<ConnectorHost> {
  const claude = (globalThis as { claude?: { use?(name: string): Promise<unknown> } }).claude;
  const host = (await claude?.use?.("mcp")) as ConnectorHost | null | undefined;
  if (!host) throw new Error("This page reads live data through a connector, which works only when it is opened in Claude.");
  return host;
}

/**
 * Draws a page whose data components read a real database through the
 * viewer's connectors. Components with `sourceId: "page"` still read the
 * page's own rows. Resolves once the page is drawn; a connector that cannot
 * be used shows in each component that needed it, in words.
 *
 *   <script src="surfaces-connected.js"></script>
 *   <script>
 *     surfaces.mountConnectedPage(el, page, { sources: [{ id: "td", server: "Teradata", dialect: "teradata" }] })
 *   </script>
 */
export async function mountConnectedPage(element: Element, page: PageDocument, options: ConnectedOptions): Promise<MountedPage> {
  const { sources, host, ...rest } = options;
  const connected = await connectorDataSource(host ?? (await claudeHost()), sources);
  let current = page;
  const dataSource = withPageRows(connected, () => pageDataSource(current.data));
  const view = mountPage(element, page, { ...rest, dataSource });
  return {
    update(next) {
      current = next;
      view.update(next);
    },
    unmount: () => view.unmount(),
  };
}
