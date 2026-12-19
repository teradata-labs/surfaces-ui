// The static HTML side of each page: what a model writes when asked for the same page as one HTML file. Written by
// hand in the way a model writes it (one file, its own CSS, Chart.js from a CDN, the numbers typed into the page);
// the numbers are filled in from data.mjs so they are true. Each edit is the str_replace a model sends to make the
// same change; the page after it is what a model writes when it rewrites the whole file instead.
import { MONTHS, REGIONS, figures } from "./data.mjs";
const f = figures();
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const CHART = `<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>`;
const BASE = `  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">`;
const STYLE = `
    :root { --ink: #1f2328; --muted: #59636e; --line: #d1d9e0; --bg: #ffffff; --panel: #f6f8fa; --accent: #0969da; }
    @media (prefers-color-scheme: dark) { :root { --ink: #e6edf3; --muted: #9198a1; --line: #3d444d; --bg: #0d1117; --panel: #151b23; --accent: #4493f8; } }
    * { box-sizing: border-box; }
    body { margin: 0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: var(--bg); }
    main { max-width: 1120px; margin: 0 auto; padding: 24px; }
    h1 { font-size: 28px; margin: 0 0 16px; }
    .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid var(--line); }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }`;

export const dashboard = `<!doctype html>
<html lang="en">
<head>
${BASE}
  <title>Sales overview</title>
  <style>${STYLE}
    .filters { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; }
    select { font: inherit; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--ink); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 16px; }
    .kpi .label { color: var(--muted); font-size: 13px; }
    .kpi .value { font-size: 28px; font-weight: 600; }
    .charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; margin-bottom: 16px; }
    .chart-box { position: relative; height: 300px; }
  </style>
  ${CHART}
</head>
<body>
<main>
  <h1>Sales overview</h1>
  <div class="filters">
    <label for="region">Region</label>
    <select id="region">
      <option value="all">All regions</option>
${REGIONS.map((r) => `      <option>${r}</option>`).join("\n")}
    </select>
  </div>
  <section class="kpis" aria-label="Key figures">
    <div class="card kpi"><div class="label">Revenue</div><div class="value" id="kpi-revenue"></div></div>
    <div class="card kpi"><div class="label">Orders</div><div class="value" id="kpi-orders"></div></div>
    <div class="card kpi"><div class="label">Average order</div><div class="value" id="kpi-average"></div></div>
    <div class="card kpi"><div class="label">Returns</div><div class="value" id="kpi-returns"></div></div>
  </section>
  <section class="charts">
    <div class="card"><h2>Revenue by month</h2><div class="chart-box"><canvas id="by-month" aria-label="Revenue by month" role="img"></canvas></div></div>
    <div class="card"><h2>Revenue by region</h2><div class="chart-box"><canvas id="by-region" aria-label="Revenue by region" role="img"></canvas></div></div>
  </section>
  <section class="card">
    <h2>Recent orders</h2>
    <table>
      <thead><tr><th>Order</th><th>Date</th><th>Region</th><th>Product</th><th class="num">Amount</th><th>Status</th></tr></thead>
      <tbody>
${f.recent.map((r) => `        <tr><td>${r.order_id}</td><td>${r.ordered_at}</td><td>${r.region}</td><td>${r.product}</td><td class="num">${money(r.amount)}</td><td>${r.status}</td></tr>`).join("\n")}
      </tbody>
    </table>
  </section>
</main>
<script>
  const months = ${JSON.stringify(MONTHS)};
  const byRegionMonth = {
${REGIONS.map((r) => `    ${r}: [${f.regionMonth[r].join(", ")}],`).join("\n")}
  };
  // revenue, orders, returns per region
  const regionKpis = {
${REGIONS.map((r) => `    ${r}: [${f.regionKpis[r].join(", ")}],`).join("\n")}
  };
  const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const monthChart = new Chart(document.getElementById("by-month"), {
    type: "line",
    data: { labels: months, datasets: [{ label: "Revenue", data: [], borderColor: "#0969da", tension: 0.2 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: fmt } } } }
  });
  const regions = Object.keys(regionKpis).sort((a, b) => regionKpis[b][0] - regionKpis[a][0]);
  const regionChart = new Chart(document.getElementById("by-region"), {
    type: "bar",
    data: { labels: regions, datasets: [{ label: "Revenue", data: regions.map((r) => regionKpis[r][0]), backgroundColor: "#0969da" }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: fmt } } } }
  });
  function render(region) {
    const keys = region === "all" ? Object.keys(regionKpis) : [region];
    const revenue = keys.reduce((s, k) => s + regionKpis[k][0], 0);
    const orders = keys.reduce((s, k) => s + regionKpis[k][1], 0);
    const returns = keys.reduce((s, k) => s + regionKpis[k][2], 0);
    document.getElementById("kpi-revenue").textContent = fmt(revenue);
    document.getElementById("kpi-orders").textContent = orders.toLocaleString("en-US");
    document.getElementById("kpi-average").textContent = fmt(revenue / orders);
    document.getElementById("kpi-returns").textContent = returns.toLocaleString("en-US");
    monthChart.data.datasets[0].data = months.map((_, i) => keys.reduce((s, k) => s + byRegionMonth[k][i], 0));
    monthChart.update();
  }
  document.getElementById("region").addEventListener("change", (e) => render(e.target.value));
  render("all");
</script>
</body>
</html>
`;

export const report = `<!doctype html>
<html lang="en">
<head>
${BASE}
  <title>Sales by category, 2026</title>
  <style>${STYLE}
    .chart-box { position: relative; height: 320px; margin: 16px 0; }
    p { max-width: 70ch; }
  </style>
  ${CHART}
</head>
<body>
<main>
  <h1>Sales by category, 2026</h1>
  <p>Revenue was spread evenly across the five categories this year. <strong>North</strong> and <strong>South</strong> together brought in more than half of it, so the regional mix matters more than the category mix.</p>
  <div class="card">
    <h2>Revenue by category</h2>
    <div class="chart-box"><canvas id="by-category" role="img" aria-label="Revenue by category"></canvas></div>
  </div>
  <h2>Revenue by region and category</h2>
  <table>
    <thead><tr><th>Region</th>${f.byCategory.map(([c]) => `<th class="num">${c}</th>`).join("")}<th class="num">Total</th></tr></thead>
    <tbody>
${REGIONS.map((r) => `      <tr><th scope="row">${r}</th>${f.byCategory.map(([c]) => `<td class="num">${money(f.regionCategory[r][["Outdoor", "Kitchen", "Garden", "Lighting", "Storage"].indexOf(c)])}</td>`).join("")}<td class="num">${money(f.regionKpis[r][0])}</td></tr>`).join("\n")}
    </tbody>
  </table>
  <p class="notes">Figures are order values before returns. Source: the orders table, exported on 19 December 2026.</p>
</main>
<script>
  new Chart(document.getElementById("by-category"), {
    type: "bar",
    data: { labels: ${JSON.stringify(f.byCategory.map(([c]) => c))}, datasets: [{ label: "Revenue", data: ${JSON.stringify(f.byCategory.map(([, v]) => v))}, backgroundColor: "#0969da" }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (n) => "$" + n.toLocaleString("en-US") } } } }
  });
</script>
</body>
</html>
`;

export const form = `<!doctype html>
<html lang="en">
<head>
${BASE}
  <title>Return an item</title>
  <style>${STYLE}
    main { max-width: 640px; }
    form { display: grid; gap: 16px; }
    .field { display: grid; gap: 4px; }
    label { font-weight: 600; }
    .help { color: var(--muted); font-size: 13px; }
    input, select, textarea { font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--ink); min-height: 40px; }
    input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .error { color: #cf222e; font-size: 13px; }
    .check { display: flex; gap: 8px; align-items: center; }
    button { font: inherit; font-weight: 600; padding: 10px 16px; border: 0; border-radius: 6px; background: var(--accent); color: #fff; cursor: pointer; justify-self: start; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
<main>
  <h1>Return an item</h1>
  <p>Tell us what you are sending back. We email a label within one working day.</p>
  <form id="return-form" novalidate>
    <div class="field">
      <label for="order_id">Order number</label>
      <input id="order_id" name="order_id" required pattern="^A-\\d{5}$" placeholder="A-10001" aria-describedby="order_id-help order_id-error">
      <span class="help" id="order_id-help">On your confirmation email.</span>
      <span class="error" id="order_id-error" aria-live="polite"></span>
    </div>
    <div class="field">
      <label for="email">Email</label>
      <input id="email" name="email" type="email" required aria-describedby="email-error">
      <span class="error" id="email-error" aria-live="polite"></span>
    </div>
    <div class="field">
      <label for="delivered_on">Delivered on</label>
      <input id="delivered_on" name="delivered_on" type="date" required aria-describedby="delivered_on-error">
      <span class="error" id="delivered_on-error" aria-live="polite"></span>
    </div>
    <div class="field">
      <label for="quantity">How many</label>
      <input id="quantity" name="quantity" type="number" min="1" max="10" step="1" required aria-describedby="quantity-error">
      <span class="error" id="quantity-error" aria-live="polite"></span>
    </div>
    <div class="field">
      <label for="reason">Reason</label>
      <select id="reason" name="reason" required aria-describedby="reason-error">
        <option value="">Choose a reason</option>
        <option>Damaged</option>
        <option>Wrong item</option>
        <option>Not as described</option>
        <option>Changed my mind</option>
        <option>Other</option>
      </select>
      <span class="error" id="reason-error" aria-live="polite"></span>
    </div>
    <div class="field" id="reason_detail-field" hidden>
      <label for="reason_detail">Tell us more</label>
      <textarea id="reason_detail" name="reason_detail" maxlength="500" rows="4" aria-describedby="reason_detail-error"></textarea>
      <span class="error" id="reason_detail-error" aria-live="polite"></span>
    </div>
    <div class="field">
      <label for="condition">Condition</label>
      <select id="condition" name="condition">
        <option value="">Choose one</option>
        <option>Unopened</option>
        <option>Opened</option>
        <option>Used</option>
      </select>
    </div>
    <div class="field">
      <div class="check">
        <input id="agree" name="agree" type="checkbox" required aria-describedby="agree-error">
        <label for="agree">I will pack the item in its original box</label>
      </div>
      <span class="error" id="agree-error" aria-live="polite"></span>
    </div>
    <button type="submit">Request a return</button>
    <p id="done" role="status"></p>
  </form>
</main>
<script>
  const form = document.getElementById("return-form");
  const reason = document.getElementById("reason");
  const detailField = document.getElementById("reason_detail-field");
  const detail = document.getElementById("reason_detail");
  reason.addEventListener("change", () => {
    const other = reason.value === "Other";
    detailField.hidden = !other;
    detail.required = other;
  });
  function message(input) {
    if (input.validity.valueMissing) return "This is required.";
    if (input.validity.patternMismatch) return input.id === "order_id" ? "Use the form A-12345." : "Check the format.";
    if (input.validity.typeMismatch) return "Enter a valid email address.";
    if (input.validity.rangeUnderflow || input.validity.rangeOverflow) return "Enter a number from 1 to 10.";
    return "";
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    let first = null;
    for (const input of form.querySelectorAll("input, select, textarea")) {
      const error = document.getElementById(input.id + "-error");
      if (!error) continue;
      const text = input.closest("[hidden]") ? "" : message(input);
      error.textContent = text;
      input.setAttribute("aria-invalid", text ? "true" : "false");
      if (text && !first) first = input;
    }
    if (first) { first.focus(); return; }
    document.getElementById("done").textContent = "Thanks. Your return request has been sent.";
  });
</script>
</body>
</html>
`;

const SITE_STYLE = `${STYLE}
    a { color: var(--accent); }
    header.nav { position: sticky; top: 0; background: var(--bg); border-bottom: 1px solid var(--line); }
    header.nav .inner { max-width: 1120px; margin: 0 auto; padding: 12px 24px; display: flex; align-items: center; gap: 24px; }
    header.nav .brand { font-weight: 700; font-size: 18px; margin-right: auto; color: var(--ink); text-decoration: none; }
    header.nav a { text-decoration: none; }
    .hero { padding: 72px 0 48px; }
    .hero .eyebrow { color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; font-size: 13px; }
    .hero h1 { font-size: clamp(36px, 6vw, 64px); line-height: 1.05; margin: 8px 0 16px; }
    .hero p { font-size: 19px; max-width: 40rem; color: var(--muted); }
    .actions { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; margin-top: 24px; }
    .button { display: inline-block; padding: 12px 20px; border-radius: 8px; background: var(--accent); color: #fff; font-weight: 600; text-decoration: none; }
    section { padding: 48px 0; }
    .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
    .features h3 { margin: 0 0 4px; font-size: 17px; }
    .features p { margin: 0; color: var(--muted); }
    blockquote { font-size: 24px; margin: 0; padding-left: 24px; border-left: 3px solid var(--line); }
    blockquote cite { display: block; font-size: 15px; color: var(--muted); margin-top: 8px; font-style: normal; }
    footer { border-top: 1px solid var(--line); padding: 32px 24px; color: var(--muted); }
    footer .inner { max-width: 1120px; margin: 0 auto; display: flex; gap: 48px; flex-wrap: wrap; }
    footer ul { list-style: none; padding: 0; margin: 8px 0 0; }`;

const features = [
  ["Parts for ten years", "Every pole, valve and hinge, sold on its own."],
  ["Free repair guides", "Step by step, with the tools you already own."],
  ["Plain materials", "Steel, canvas and cast iron. No glued seams."],
  ["Easy returns", "Sixty days, label included."],
  ["Made to order", "Small batches, so nothing sits in a warehouse."],
  ["Trade in", "Send back the old one and we refurbish it."],
];
const cards = (items, indent = "      ") => items.map(([t, l]) => `${indent}<div class="card"><h3>${t}</h3><p>${l}</p></div>`).join("\n");

export const landing = `<!doctype html>
<html lang="en">
<head>
${BASE}
  <title>Fieldstone outdoor goods</title>
  <style>${SITE_STYLE}
  </style>
</head>
<body>
<header class="nav">
  <nav class="inner" aria-label="Fieldstone">
    <a class="brand" href="/">Fieldstone</a>
    <a href="/shop">Shop</a>
    <a href="/guides">Guides</a>
    <a href="/about">About</a>
  </nav>
</header>
<main>
  <div class="hero">
    <div class="eyebrow">Spring range</div>
    <h1>Gear that outlasts the trip</h1>
    <p>Tents, stoves and lamps built to be repaired, not replaced. Every part sold separately for ten years.</p>
    <div class="actions">
      <a class="button" href="https://example.com/shop">Shop the range</a>
      <a href="https://example.com/guides">Read the repair guides</a>
    </div>
  </div>
  <section>
    <h2>Why it lasts</h2>
    <div class="features">
${cards(features)}
    </div>
  </section>
  <section>
    <blockquote>My stove is eleven years old and on its third set of burners.<cite>A customer in Leeds</cite></blockquote>
  </section>
  <section>
    <h2>Ready for the season?</h2>
    <p>Free delivery over $80 until the end of the month.</p>
    <a class="button" href="https://example.com/shop">Start shopping</a>
  </section>
</main>
<footer>
  <div class="inner">
    <div><strong>Shop</strong><ul><li><a href="/shop/tents">Tents</a></li><li><a href="/shop/stoves">Stoves</a></li></ul></div>
    <div><strong>Help</strong><ul><li><a href="/returns">Returns</a></li><li><a href="/contact">Contact</a></li></ul></div>
    <div>© 2026 Fieldstone</div>
  </div>
</footer>
</body>
</html>
`;

// A chat reply that draws its own UI as HTML: the prose, then a fragment the chat puts in a sandboxed frame.
export const chat = `<style>
  .reply { font: 14px/1.5 system-ui, sans-serif; }
  .total { font-size: 13px; color: #59636e; }
  .total strong { display: block; font-size: 26px; color: #1f2328; }
  .box { position: relative; height: 260px; margin: 12px 0; }
  .actions { display: flex; gap: 8px; }
  .actions button { font: inherit; padding: 6px 12px; border: 1px solid #d1d9e0; border-radius: 6px; background: #fff; cursor: pointer; }
</style>
<div class="reply">
  <div class="total">Revenue, 2026<strong>${money(f.revenue)}</strong></div>
  <div class="box"><canvas id="c" role="img" aria-label="Revenue by region"></canvas></div>
  <div class="actions">
    <button type="button" onclick="parent.postMessage({ type: 'drill', by: 'category' }, '*')">Break down by category</button>
    <button type="button" id="csv">Export CSV</button>
  </div>
</div>
${CHART}
<script>
  const rows = ${JSON.stringify(f.byRegion)};
  new Chart(document.getElementById("c"), {
    type: "bar",
    data: { labels: rows.map((r) => r[0]), datasets: [{ label: "Revenue", data: rows.map((r) => r[1]), backgroundColor: "#0969da" }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
  });
  document.getElementById("csv").onclick = () => {
    const csv = "region,revenue\\n" + rows.map((r) => r.join(",")).join("\\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "revenue-by-region.csv";
    a.click();
  };
</script>
`;

// A three-page website: three HTML files and the stylesheet they share. The header and footer are in every file.
const siteHead = (title) => `<!doctype html>
<html lang="en">
<head>
${BASE}
  <title>${title}</title>
  <link rel="stylesheet" href="site.css">
</head>
<body>
<header class="nav">
  <nav class="inner" aria-label="Fieldstone">
    <a class="brand" href="index.html">Fieldstone</a>
    <a href="index.html">Home</a>
    <a href="pricing.html">Pricing</a>
    <a href="contact.html">Contact</a>
  </nav>
</header>
<main>
`;
const siteFoot = `</main>
<footer>
  <div class="inner">
    <div><ul><li><a href="/returns">Returns</a></li></ul></div>
    <div>© 2026 Fieldstone</div>
  </div>
</footer>
</body>
</html>
`;
export const website = {
  "site.css": SITE_STYLE.replace(/^\n/, "").replace(/^    /gm, "") + "\n",
  "index.html": siteHead("Fieldstone") + `  <div class="hero">
    <div class="eyebrow">Spring range</div>
    <h1>Gear that outlasts the trip</h1>
    <p>Tents, stoves and lamps built to be repaired, not replaced. Every part sold separately for ten years.</p>
    <div class="actions">
      <a class="button" href="https://example.com/shop">Shop the range</a>
      <a href="https://example.com/guides">Read the repair guides</a>
    </div>
  </div>
  <section>
    <h2>Why it lasts</h2>
    <div class="features">
${cards(features)}
    </div>
  </section>
` + siteFoot,
  "pricing.html": siteHead("Pricing") + `  <div class="hero">
    <h1>Repair plans</h1>
    <p>Pay once a year and we fix anything you bought from us.</p>
  </div>
  <div class="features">
${cards([["Basic, $29 a year", "Parts at cost, guides and video help."], ["Plus, $59 a year", "Parts free, return postage paid."], ["Family, $99 a year", "Plus, for up to five people at one address."]], "    ")}
  </div>
` + siteFoot,
  "contact.html": siteHead("Contact") + `  <div class="hero">
    <h1>Talk to a person</h1>
    <p>We answer within one working day.</p>
  </div>
  <form class="card" action="/contact" method="post" style="display: grid; gap: 12px; max-width: 560px;">
    <label for="name">Name</label>
    <input id="name" name="name" required>
    <label for="email">Email</label>
    <input id="email" name="email" type="email" required>
    <label for="topic">Topic</label>
    <select id="topic" name="topic" required>
      <option value="">Choose one</option>
      <option>An order</option>
      <option>A repair</option>
      <option>Something else</option>
    </select>
    <label for="message">Message</label>
    <textarea id="message" name="message" rows="6" maxlength="2000" required></textarea>
    <button class="button" type="submit">Send</button>
  </form>
` + siteFoot,
};

// The same changes, as str_replace edits: { file, old, new }.
export const edits = {
  dashboard: [
    { file: "dashboard.html", old: `    <div class="card"><h2>Revenue by region</h2><div class="chart-box"><canvas id="by-region" aria-label="Revenue by region" role="img"></canvas></div></div>\n`, new: `    <div class="card"><h2>Revenue by region</h2><div class="chart-box"><canvas id="by-region" aria-label="Revenue by region" role="img"></canvas></div></div>\n    <div class="card"><h2>Returns by region</h2><div class="chart-box"><canvas id="returns-by-region" aria-label="Returns by region" role="img"></canvas></div></div>\n` },
    { file: "dashboard.html", old: `  function render(region) {`, new: `  const returnsByRegion = ${JSON.stringify(f.returnsByRegion)};\n  new Chart(document.getElementById("returns-by-region"), {\n    type: "bar",\n    data: { labels: returnsByRegion.map((r) => r[0]), datasets: [{ label: "Returns", data: returnsByRegion.map((r) => r[1]), backgroundColor: "#0969da" }] },\n    options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }\n  });\n  function render(region) {` },
  ],
  report: [
    { file: "report.html", old: `    type: "bar",\n`, new: `    type: "bar",\n` },
    { file: "report.html", old: `    options: { maintainAspectRatio: false, plugins`, new: `    options: { indexAxis: "y", maintainAspectRatio: false, plugins` },
    { file: "report.html", old: `scales: { y: { beginAtZero: true, ticks`, new: `scales: { x: { beginAtZero: true, ticks` },
    { file: "report.html", old: `  <p class="notes">`, new: `  <p>About one order in nine was returned; North and South returned the most.</p>\n  <p class="notes">` },
  ].filter((e) => e.old !== e.new),
  form: [
    { file: "form.html", old: `      <span class="error" id="email-error" aria-live="polite"></span>\n    </div>\n`, new: `      <span class="error" id="email-error" aria-live="polite"></span>\n    </div>\n    <div class="field">\n      <label for="phone">Phone <span class="help">(optional)</span></label>\n      <input id="phone" name="phone" type="tel" pattern="^[+0-9 ()-]{7,20}$" aria-describedby="phone-help phone-error">\n      <span class="help" id="phone-help">Only if you would rather we call.</span>\n      <span class="error" id="phone-error" aria-live="polite"></span>\n    </div>\n` },
  ],
  landing: [
    { file: "landing.html", old: `<h1>Gear that outlasts the trip</h1>`, new: `<h1>Built to be fixed</h1>` },
    { file: "landing.html", old: `  <section>\n    <blockquote>`, new: `  <section>\n    <h2>Repair plans</h2>\n    <div class="features">\n${cards([["Basic, $29 a year", "Parts at cost, guides and video help."], ["Plus, $59 a year", "Parts free, return postage paid."], ["Family, $99 a year", "Plus, for up to five people at one address."]])}\n    </div>\n  </section>\n  <section>\n    <blockquote>` },
  ],
  chat: [
    { file: "chat.html", old: `aria-label="Revenue by region"`, new: `aria-label="Revenue by month"` },
    { file: "chat.html", old: `  const rows = ${JSON.stringify(f.byRegion)};\n`, new: `  const rows = ${JSON.stringify(MONTHS.map((m, i) => [m, f.byMonth[i]]))};\n` },
    { file: "chat.html", old: `    type: "bar",`, new: `    type: "line",` },
    { file: "chat.html", old: `a.download = "revenue-by-region.csv";`, new: `a.download = "revenue-by-month.csv";` },
    { file: "chat.html", old: `"region,revenue\\n"`, new: `"month,revenue\\n"` },
  ],
  // A new page and the link to it in every page's header: the header is copied into each file.
  website: [
    ...["index.html", "pricing.html", "contact.html"].map((file) => ({ file, old: `    <a href="pricing.html">Pricing</a>\n`, new: `    <a href="pricing.html">Pricing</a>\n    <a href="faq.html">FAQ</a>\n` })),
    { file: "faq.html", old: null, new: siteHead("Questions").replace(`    <a href="pricing.html">Pricing</a>\n`, `    <a href="pricing.html">Pricing</a>\n    <a href="faq.html">FAQ</a>\n`) + `  <div class="hero">\n    <h1>Questions</h1>\n  </div>\n  <h3>How long are parts sold?</h3>\n  <p>Ten years from the last day a product is sold.</p>\n  <h3>Do you ship abroad?</h3>\n  <p>To the UK, the EU and Canada.</p>\n  <h3>Can I return a used item?</h3>\n  <p>Yes, within sixty days, if it is clean.</p>\n` + siteFoot },
  ],
};
