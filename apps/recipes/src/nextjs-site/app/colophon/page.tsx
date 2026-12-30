import { SurfaceSection, routePath } from "@surfaces-ui/next";
import { A2UI_VERSION, type PageDocument, siteCatalog } from "@surfaces-ui/spec";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Colophon · Field notes" };

/** A part this page can draw, and today does not: a page that picks its parts from a list has many of these. */
const note: PageDocument = {
  id: "note",
  title: "A note",
  catalogId: siteCatalog.id,
  a2ui: A2UI_VERSION,
  components: [{ id: "root", component: "Callout", text: "These notes are being rewritten." }],
};

const showNote = false;

/**
 * A page that imports `SurfaceSection` and draws no Surfaces component. It is here to show that such a page does
 * not load the script that draws them: importing a part is not drawing it.
 */
export default function Colophon() {
  return (
    <main>
      <h1>Colophon</h1>
      <p>
        Set in the system typeface. The essays start at <a href={routePath("/essays")}>{routePath("/essays")}</a>.
      </p>
      {showNote && <SurfaceSection page={note} />}
    </main>
  );
}
