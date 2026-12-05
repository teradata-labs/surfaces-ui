// A catalog for MUI (Material UI): what an agent is told, and what every document is checked against.
// Written by the team that uses MUI; nothing here is from Surfaces UI's own components.
import { action, childList, dataBinding, defineCatalog, dynamicString } from "@surfaces-ui/document";
import { z } from "zod";

export const muiCatalog = defineCatalog({
  id: "urn:example:mui:v1",
  title: "MUI",
  description: "Material UI components: layout, cards, text, text fields, selects, buttons, links and alerts.",
  components: {
    Stack: {
      description: "Lays its children out in a column (or a row, with direction row), with even space between them.",
      props: { children: childList, direction: z.enum(["column", "row"]).optional() },
      example: { id: "root", component: "Stack", children: ["title", "card"] },
    },
    Card: {
      description: "A raised card that groups related things, with an optional title.",
      props: { title: dynamicString.optional(), children: childList },
      example: { id: "card", component: "Card", title: "Add a note", children: ["order"] },
    },
    Heading: {
      description: "A heading. level 1 is the page's title, used once per page; level 2 heads a part of it.",
      props: { text: dynamicString, level: z.union([z.literal(1), z.literal(2)]).optional() },
      example: { id: "title", component: "Heading", text: "Orders", level: 1 },
    },
    Text: {
      description: "A paragraph of text. secondary is quieter, for help.",
      props: { text: dynamicString, tone: z.enum(["primary", "secondary"]).optional() },
      example: { id: "intro", component: "Text", text: "Type an order number.", tone: "secondary" },
    },
    TextField: {
      description: "A labelled text box (multiline for longer text). What the person types is written to `value`. When an operation refuses the value, the server's words are shown under it.",
      props: { label: z.string(), value: dataBinding, multiline: z.boolean().optional(), helperText: z.string().optional(), required: z.boolean().optional() },
      example: { id: "order", component: "TextField", label: "Order number", value: { "@path": "/app/orderId" }, required: true },
    },
    Select: {
      description: "A labelled drop-down of fixed options. The chosen option's value is written to `value`.",
      props: { label: z.string(), value: dataBinding, options: z.array(z.object({ value: z.string(), label: z.string() })).min(1) },
      example: { id: "kind", component: "Select", label: "Kind", value: { "@path": "/kind" }, options: [{ value: "call", label: "Call back" }, { value: "other", label: "Other" }] },
    },
    Button: {
      description: "A button. Its action is a function such as `navigate`, `setValue` or `run` (an operation). contained is the main action of a card; color error for an action that removes something. While its operation runs it says so, and a refusal is shown under it.",
      props: { label: z.string(), action, variant: z.enum(["contained", "outlined", "text"]).optional(), color: z.enum(["primary", "error"]).optional() },
      events: { press: { description: "When pressed. Carries only the context declared in the action." } },
      example: { id: "go", component: "Button", label: "Help", variant: "outlined", action: { functionCall: { "@call": "navigate", args: { to: "/help" } } } },
    },
    Link: {
      description: "A link to another route of the app.",
      props: { text: dynamicString, to: z.string().startsWith("/") },
      example: { id: "back", component: "Link", text: "Back to notes", to: "/" },
    },
    Alert: {
      description: "A short message in a coloured box: info for guidance, warning before something that cannot be undone.",
      props: { text: dynamicString, severity: z.enum(["info", "success", "warning", "error"]).optional() },
      example: { id: "warn", component: "Alert", severity: "warning", text: "Clearing a flag cannot be undone." },
    },
    Divider: {
      description: "A thin line between two parts of a page.",
      props: {},
      example: { id: "line", component: "Divider" },
    },
  },
});
