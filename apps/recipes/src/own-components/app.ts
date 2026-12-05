import { A2UI_VERSION, type AppDocument, type SurfaceComponent } from "@surfaces-ui/document";
import { acmeCatalog } from "./catalog.js";

const page = (id: string, title: string, components: SurfaceComponent[]) => ({ id, title, catalogId: acmeCatalog.id, a2ui: A2UI_VERSION, components });

/** Two pages, a value they share and a value from the address: an app with no code per screen. */
export const ticketsApp: AppDocument = {
  id: "tickets",
  title: "Tickets",
  catalogId: acmeCatalog.id,
  a2ui: A2UI_VERSION,
  theme: { accent: "#0b6e4f", radius: 2 },
  state: { owner: { type: "string", default: "", keep: "url" } },
  nav: [
    { label: "Tickets", to: "/" },
    { label: "About", to: "/about" },
  ],
  pages: [
    {
      route: "/",
      page: page("list", "Tickets", [
        { id: "root", component: "Stack", children: ["title", "owner", "open"] },
        { id: "title", component: "Title", text: "Tickets" },
        { id: "owner", component: "Entry", label: "Owner", value: { "@path": "/app/owner" } },
        { id: "open", component: "Press", label: "Open ticket 7", action: { functionCall: { "@call": "navigate", args: { to: "/tickets/[id]", values: { id: "7" } } } } },
      ]),
    },
    {
      route: "/tickets/[id]",
      page: page("ticket", "Ticket", [
        { id: "root", component: "Stack", children: ["title", "who", "back"] },
        { id: "title", component: "Title", text: { "@call": "formatString", args: { value: "Ticket ${/@route/id}" } } },
        { id: "who", component: "Words", text: { "@call": "formatString", args: { value: "Owner: ${/app/owner|nobody yet}" } } },
        { id: "back", component: "Jump", text: "All tickets", to: "/" },
      ]),
    },
    {
      route: "/about",
      page: page("about", "About", [
        { id: "root", component: "Stack", children: ["title", "words"] },
        { id: "title", component: "Title", text: "About" },
        { id: "words", component: "Words", text: "Drawn with Acme's own components." },
      ]),
    },
  ],
};
