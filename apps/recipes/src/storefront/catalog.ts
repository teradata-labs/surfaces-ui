import { childList, dynamicString } from "@surfaces-ui/document";
import { analyticsCatalog, extendCatalog } from "@surfaces-ui/spec";
import { z } from "zod";

/**
 * The shop's catalog: everything this library's analytics catalog draws (cards, lists of rows, filters, inputs,
 * buttons, images), plus the one component the shop needs that it does not have: a sale banner.
 */
export const shopCatalog = extendCatalog(analyticsCatalog, {
  id: "urn:example:storefront:v1",
  title: "Storefront",
  description: "A shop's pages: this library's components and a sale banner.",
  components: {
    SaleHero: {
      description:
        "A banner across the top of a page that announces a sale or a collection: a short line above (`eyebrow`), a title, a sentence, and its actions (`children`, usually one or two Buttons). `level` 1 when the title is the page's own heading, once per page.",
      props: {
        eyebrow: dynamicString.optional(),
        title: dynamicString,
        text: dynamicString.optional(),
        level: z.union([z.literal(1), z.literal(2)]).optional(),
        children: childList.optional(),
      },
      example: { id: "hero", component: "SaleHero", eyebrow: "Winter sale", title: "Up to 40% off outerwear", text: "Jackets, boots and knitwear, while they last.", level: 1, children: ["shop-sale"] },
    },
  },
});
