import type { ComponentRenderer } from "@surfaces-ui/runtime";
import { analyticsRenderers } from "@surfaces-ui/spec/react";
import "./shop.css";

const words = (value: unknown) => (value == null ? "" : String(value));

/**
 * The sale banner, drawn with the theme's own variables (`--sf-*`), so it follows light, dark and every preset. Its
 * levels are the ones this library's `Text` uses: a page's heading is an `h2`, since the page around an app owns `h1`.
 */
const SaleHero: ComponentRenderer = ({ props, component, children }) => {
  const Title = props.level === 1 ? "h2" : "h3";
  return (
    <section className="shop-hero" aria-label={words(props.title)}>
      {props.eyebrow ? <p className="shop-hero-eyebrow">{words(props.eyebrow)}</p> : null}
      <Title className="shop-hero-title">{words(props.title)}</Title>
      {props.text ? <p className="shop-hero-text">{words(props.text)}</p> : null}
      {component.children ? <div className="shop-hero-actions">{children(component.children)}</div> : null}
    </section>
  );
};

/** This library's renderers with the shop's own spread in, as `extendCatalog` expects. */
export const shopRenderers: Record<string, ComponentRenderer> = { ...analyticsRenderers, SaleHero };

const SHAPES: Record<string, string> = {
  Jackets: "M38 22 L50 16 L62 22 L76 30 L70 46 L64 43 L64 84 L36 84 L36 43 L30 46 L24 30 Z",
  Shoes: "M18 60 L40 58 L52 44 L62 46 L66 58 L84 62 C88 63 88 72 84 72 L18 72 Z",
  Bags: "M26 38 L74 38 L80 84 L20 84 Z M38 38 C38 22 62 22 62 38",
  Hats: "M22 66 C22 40 78 40 78 66 Z M14 66 L86 66 L86 72 L14 72 Z",
  Knitwear: "M36 20 L64 20 L82 34 L74 48 L68 44 L68 84 L32 84 L32 44 L26 48 L18 34 Z",
};
// The pictures' own colours: what a photo of the product would show, not the interface's, so they are not theme tokens.
const TINTS: Record<string, [string, string]> = {
  Navy: ["#1f3a5f", "#dfe7f1"], Black: ["#222222", "#e8e8e8"], Olive: ["#5b6b2f", "#ecefdf"], Camel: ["#b07c45", "#f5ebdf"],
  Orange: ["#d9622b", "#fbe6da"], White: ["#9aa3ad", "#f4f6f8"], Brown: ["#6b4226", "#efe4db"], Grey: ["#6f7780", "#eceff2"],
  Green: ["#2f6b4a", "#dff0e6"], Natural: ["#b9a88a", "#f6f1e7"], Red: ["#b3262e", "#f8dfe0"], Sand: ["#c2a878", "#f7f0e2"],
  Cream: ["#cdbb95", "#faf6ec"], Blue: ["#2b5bb5", "#e0e8f8"], Rust: ["#a4471f", "#f6e2d8"],
};

/**
 * The shop's product pictures. An `Image` never loads what the document wrote: the page resolves each name
 * (`product-103`, `category-Shoes`) to an address of its own. These are drawn here as SVG; a real shop returns its
 * CDN's address.
 */
export function productImages(products: readonly { product_id: string; category: string; color: string }[]) {
  const made = new Map<string, string>();
  const draw = (category: string, color: string) => {
    const [ink, ground] = TINTS[color] ?? ["#555555", "#eeeeee"];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${ground}"/><path d="${SHAPES[category] ?? ""}" fill="${ink}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/></svg>`;
    return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  };
  return (name: string): string | undefined => {
    if (made.has(name)) return made.get(name);
    const product = name.startsWith("product-") ? products.find((p) => p.product_id === name.slice(8)) : undefined;
    const category = name.startsWith("category-") ? products.find((p) => p.category === name.slice(9)) : undefined;
    const picked = product ?? category;
    if (!picked || typeof URL.createObjectURL !== "function") return undefined;
    const url = draw(picked.category, picked.color);
    made.set(name, url);
    return url;
  };
}
