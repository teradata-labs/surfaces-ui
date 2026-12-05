// The page: one `<desk-app>` element, light or dark from `?mode=dark`.
import "./mount.js";

const app = document.querySelector("desk-app")!;
if (new URLSearchParams(window.location.search).get("mode") === "dark") app.setAttribute("mode", "dark");
document.body.dataset.ready = "true";
