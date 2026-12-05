import { createRoot } from "react-dom/client";
import { Shop } from "./App.js";
import { productImages } from "./renderers.js";
import { sampleProducts, shopBackend } from "./shop.js";

// The page: the shop's backend runs in memory here; yours is a server, reached over HTTP (see own-datasource and own-operations).
const shop = shopBackend();
const { operations: operationDefinitions } = await shop.operations.listOperations({});
const mode = new URLSearchParams(window.location.search).get("mode") === "dark" ? "dark" : "light";
createRoot(document.getElementById("app")!).render(
  <Shop dataSource={shop.dataSource} operations={shop.operations} operationDefinitions={operationDefinitions} resolveImage={productImages(sampleProducts())} mode={mode} />,
);
document.body.dataset.ready = "true";
