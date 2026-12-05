import type { AppDocument } from "@surfaces-ui/document";

/**
 * The app, as a live model wrote it against the MUI catalog (with `appAgentPrompt` and the desk's operations): three
 * pages, an order number shared between them and kept in the address, a note added with `run`, and a flag cleared
 * with an operation that cannot be undone. It holds no code and names no MUI component the catalog does not have.
 */
export const deskApp: AppDocument = {
  "id": "support-desk",
  "title": "Support desk",
  "catalogId": "urn:example:mui:v1",
  "state": {
    "orderId": {
      "type": "string",
      "default": "",
      "keep": "url"
    }
  },
  "nav": [
    {
      "label": "Add a note",
      "to": "/"
    },
    {
      "label": "Review flags",
      "to": "/flags"
    },
    {
      "label": "Help",
      "to": "/help"
    }
  ],
  "operations": [
    "add-order-note",
    "clear-flag"
  ],
  "pages": [
    {
      "route": "/",
      "page": {
        "id": "home",
        "title": "Add a note",
        "catalogId": "urn:example:mui:v1",
        "components": [
          {
            "id": "root",
            "component": "Stack",
            "children": [
              "title",
              "intro",
              "card"
            ]
          },
          {
            "id": "title",
            "component": "Heading",
            "text": "Add a note to an order",
            "level": 1
          },
          {
            "id": "intro",
            "component": "Text",
            "text": "Type the order number, choose the kind of note and write it. The note is saved starting with its kind, like [Refund].",
            "tone": "secondary"
          },
          {
            "id": "card",
            "component": "Card",
            "title": "New note",
            "children": [
              "order",
              "kind",
              "note",
              "preview",
              "add"
            ]
          },
          {
            "id": "order",
            "component": "TextField",
            "label": "Order number",
            "value": {
              "@path": "/app/orderId"
            },
            "required": true
          },
          {
            "id": "kind",
            "component": "Select",
            "label": "Kind of note",
            "value": {
              "@path": "/kind"
            },
            "options": [
              {
                "value": "Call back",
                "label": "Call back"
              },
              {
                "value": "Refund",
                "label": "Refund"
              },
              {
                "value": "Complaint",
                "label": "Complaint"
              }
            ]
          },
          {
            "id": "note",
            "component": "TextField",
            "label": "Note",
            "value": {
              "@path": "/noteText"
            },
            "multiline": true,
            "required": true
          },
          {
            "id": "preview",
            "component": "Text",
            "tone": "secondary",
            "text": {
              "@call": "formatString",
              "args": {
                "value": "Will be saved as: [${/kind|Call back}] ${/noteText|(no text yet)}"
              }
            }
          },
          {
            "id": "add",
            "component": "Button",
            "label": "Add note",
            "variant": "contained",
            "action": {
              "functionCall": {
                "@call": "run",
                "args": {
                  "operation": "add-order-note",
                  "args": {
                    "order_id": {
                      "@path": "/app/orderId"
                    },
                    "note": {
                      "@call": "formatString",
                      "args": {
                        "value": "[${/kind|Call back}] ${/noteText}"
                      }
                    }
                  },
                  "then": {
                    "@call": "setValue",
                    "args": {
                      "path": "/noteText",
                      "value": ""
                    }
                  }
                }
              }
            }
          }
        ],
        "data": {
          "kind": "Call back",
          "noteText": ""
        },
        "a2ui": "1.0"
      }
    },
    {
      "route": "/flags",
      "page": {
        "id": "flags",
        "title": "Review flags",
        "catalogId": "urn:example:mui:v1",
        "components": [
          {
            "id": "root",
            "component": "Stack",
            "children": [
              "title",
              "intro",
              "card"
            ]
          },
          {
            "id": "title",
            "component": "Heading",
            "text": "Review flags",
            "level": 1
          },
          {
            "id": "intro",
            "component": "Text",
            "text": "Clear the review flag on one order.",
            "tone": "secondary"
          },
          {
            "id": "card",
            "component": "Card",
            "title": "Clear an order's flag",
            "children": [
              "order",
              "warn",
              "clear"
            ]
          },
          {
            "id": "order",
            "component": "TextField",
            "label": "Order number",
            "value": {
              "@path": "/app/orderId"
            },
            "required": true
          },
          {
            "id": "warn",
            "component": "Alert",
            "severity": "warning",
            "text": "Clearing a flag removes it for good. It cannot be undone."
          },
          {
            "id": "clear",
            "component": "Button",
            "label": "Clear flag",
            "variant": "contained",
            "color": "error",
            "action": {
              "functionCall": {
                "@call": "run",
                "args": {
                  "operation": "clear-flag",
                  "args": {
                    "order_id": {
                      "@path": "/app/orderId"
                    }
                  }
                }
              }
            }
          }
        ],
        "a2ui": "1.0"
      }
    },
    {
      "route": "/help",
      "page": {
        "id": "help",
        "title": "Help",
        "catalogId": "urn:example:mui:v1",
        "components": [
          {
            "id": "root",
            "component": "Stack",
            "children": [
              "title",
              "p1",
              "p2",
              "p3",
              "p4",
              "back"
            ]
          },
          {
            "id": "title",
            "component": "Heading",
            "text": "About the support desk",
            "level": 1
          },
          {
            "id": "p1",
            "component": "Text",
            "text": "Add a note: type an order number, choose the kind of note (Call back, Refund or Complaint) and write it. The note is saved on the order starting with its kind in square brackets, for example \"[Refund] Customer asked for money back\". After it is saved, the note box is emptied so you can write the next one."
          },
          {
            "id": "p2",
            "component": "Text",
            "text": "Review flags: clear the review flag on the same order. This removes the flag for good."
          },
          {
            "id": "p3",
            "component": "Text",
            "text": "The order number stays the same when you move between pages, and it is in the page address, so a link you share opens on the same order."
          },
          {
            "id": "p4",
            "component": "Text",
            "text": "Notes are signed with the name of whoever is signed in.",
            "tone": "secondary"
          },
          {
            "id": "back",
            "component": "Link",
            "text": "Back to adding a note",
            "to": "/"
          }
        ],
        "a2ui": "1.0"
      }
    }
  ],
  "a2ui": "1.0"
};
