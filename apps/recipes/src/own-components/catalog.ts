import { action, childList, dataBinding, defineCatalog, dynamicString } from "@surfaces-ui/document";
import { z } from "zod";

/**
 * A team's own catalog: six components, none of them from Surfaces UI. Each entry is what an agent is told (the
 * description), what is checked (the props) and a valid example, which the prompt and the docs are generated from.
 */
export const acmeCatalog = defineCatalog({
  id: "urn:acme:catalog:v1",
  title: "Acme",
  description: "Acme's own components: a stack, headings and text, a text box, a button and a link.",
  components: {
    Stack: {
      description: "Lays its children out one under another.",
      props: { children: childList },
      example: { id: "root", component: "Stack", children: ["title"] },
    },
    Title: {
      description: "The heading of a page.",
      props: { text: dynamicString },
      example: { id: "title", component: "Title", text: "Tickets" },
    },
    Words: {
      description: "A paragraph of plain text.",
      props: { text: dynamicString },
      example: { id: "words", component: "Words", text: { "@path": "/app/owner" } },
    },
    Entry: {
      description: "A labelled text box. What the person types is written to `value`.",
      props: { label: z.string(), value: dataBinding },
      example: { id: "owner", component: "Entry", label: "Owner", value: { "@path": "/app/owner" } },
    },
    Press: {
      description: "A button. Its action is an event sent back to you, or a function that acts, such as `navigate` or `setValue`.",
      props: { label: z.string(), action },
      events: { press: { description: "When pressed. Carries only the context declared in the action." } },
      example: { id: "open", component: "Press", label: "Open ticket 7", action: { functionCall: { "@call": "navigate", args: { to: "/tickets/[id]", values: { id: "7" } } } } },
    },
    Jump: {
      description: "A link to another route of the app.",
      props: { text: dynamicString, to: z.string().startsWith("/") },
      example: { id: "back", component: "Jump", text: "All tickets", to: "/" },
    },
  },
});
