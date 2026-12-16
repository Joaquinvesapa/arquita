// Builds the self-contained artboards of design/menos-texto from _src/parts.
// Usage: node design/menos-texto/_src/build.mjs
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const src = dirname(fileURLToPath(import.meta.url));
const out = process.env.OUT || dirname(src);
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const read = (f) => readFileSync(join(src, f), "utf8");
const css = read("shell.css") + "\n" + read("extra.css");
const aside = read("aside.html");

const P = {
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  back: '<path d="m12 19-7-7 7-7M19 12H5"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  spin: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
};
const icon = (name, cls = "") =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name]}</svg>`;
const infoBtn = (text, label = "Más información") =>
  `<details class="info new"><summary aria-label="${label}">${icon("info")}</summary><div class="info-pop">${text}</div></details>`;
const TAG = { cut: "Se saca", pop: "Va a (i)", short: "Se acorta" };

function expand(html) {
  return html
    .replace(/\{\{i:(\w+)\}\}/g, (_, n) => icon(n))
    .replace(/\{\{info:([\s\S]*?)\}\}/g, (_, t) => infoBtn(t.trim()))
    .replace(/<(\w+)([^>]*?)class="(cut|pop|short)( [^"]*)?"([^>]*)>/g, (m, tag, a, kind, rest = "", b) =>
      `<${tag}${a}class="${kind}${rest}"${b}><span class="mark-tag" aria-hidden="true">${TAG[kind]}</span>`,
    );
}

const NAV = ["Panel", "Clientes", "Servicios", "Gestiones", "Mi perfil"];

const files = readdirSync(join(src, "parts")).filter((f) => f.endsWith(".html") && (!only || only.some((o) => f.startsWith(o)))).sort();
const artboards = [];
for (const f of files) {
  const raw = readFileSync(join(src, "parts", f), "utf8");
  const m = raw.match(/^<!--meta\s+([\s\S]*?)-->\n?/);
  if (!m) throw new Error(`missing meta in ${f}`);
  const meta = JSON.parse(m[1]);
  const body = expand(raw.slice(m[0].length));
  const crumbs = meta.crumbs
    .map((c, i) => (i === meta.crumbs.length - 1 ? `<span aria-current="page">${c}</span>` : `<a href="#">${c}</a><span aria-hidden="true">/</span>`))
    .join("");
  let nav = aside;
  if (meta.nav) {
    if (!NAV.includes(meta.nav)) throw new Error(`unknown nav ${meta.nav} in ${f}`);
    nav = nav
      .split("\n")
      .map((l) => (l.includes(`<span class="lbl">${meta.nav}</span>`) ? l.replace('<a class="item" href="#">', '<a class="item" href="#" aria-current="page">') : l))
      .join("\n");
  }
  const shell = meta.bare
    ? `<main class="bare" id="contenido">${body}</main>`
    : `<div class="outer"><div class="app">
  <div class="brand-cell"><a class="brand" href="#"><span class="stamp" aria-hidden="true">A</span><span>Arquita</span></a></div>
  <header class="top" aria-label="Barra superior"><button class="menu-btn js-menu" type="button" aria-controls="side" aria-expanded="false">${icon("users").replace(P.users, '<path d="M4 6h16M4 12h16M4 18h16"/>')}<span>Menú</span></button><span class="mobile-brand" aria-hidden="true"><span class="stamp">A</span>Arquita</span><nav class="crumbs" aria-label="Ruta">${crumbs}</nav><a class="userchip" href="#" aria-label="Laura Benítez, ir a Mi perfil"><span class="avatar" aria-hidden="true">LB</span><span>Laura Benítez</span></a></header>
${nav}
  <main class="main" id="contenido" tabindex="-1">${body}</main>
</div></div>
<div class="scrim" aria-hidden="true"></div>`;
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title} · Menos texto</title>
<style>
${css}
</style>
</head>
<body>
<div id="mode-root" data-mode="antes">
<a class="skip" href="#contenido">Saltar al contenido</a>
${shell}
<div class="modebar" role="group" aria-label="Comparar versiones (boceto)">
  <div class="seg"><button type="button" data-set="antes" aria-pressed="true">Antes</button><button type="button" data-set="despues" aria-pressed="false">Después</button></div>
  <div class="legend"><span class="l-cut"><i></i><b class="n-cut">0</b> se sacan</span><span class="l-pop"><i></i><b class="n-pop">0</b> van a (i)</span><span class="l-short"><i></i><b class="n-short">0</b> se acortan</span></div>
</div>
</div>
<script>
(() => {
  const root = document.documentElement, mode = document.getElementById("mode-root");
  if (matchMedia("(prefers-color-scheme: dark)").matches) root.classList.add("dark");
  const label = document.querySelector(".js-theme-label");
  const paint = () => { if (label) label.textContent = root.classList.contains("dark") ? "Modo claro" : "Modo oscuro"; };
  paint();
  document.querySelector(".js-theme")?.addEventListener("click", () => { root.classList.toggle("dark"); paint(); });
  for (const k of ["cut", "pop", "short"]) document.querySelector(".n-" + k).textContent = document.querySelectorAll("." + k).length;
  const btns = document.querySelectorAll("[data-set]");
  const set = (m) => { mode.dataset.mode = m; btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.set === m))); };
  btns.forEach((b) => b.addEventListener("click", () => set(b.dataset.set)));
  if (new URLSearchParams(location.search).get("modo") === "despues") set("despues");
  const side = document.getElementById("side"), scrim = document.querySelector(".scrim"), menu = document.querySelector(".js-menu");
  if (side && menu) {
    const open = () => { side.classList.add("open"); scrim.classList.add("open"); menu.setAttribute("aria-expanded", "true"); side.querySelector(".js-close").focus(); };
    const close = () => { if (!side.classList.contains("open")) return; side.classList.remove("open"); scrim.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); menu.focus(); };
    menu.addEventListener("click", open);
    side.querySelector(".js-close").addEventListener("click", close);
    scrim.addEventListener("click", close);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }
})();
</script>
</body>
</html>
`;
  writeFileSync(join(out, f), html);
  artboards.push({ file: f, title: meta.title, tradeoff: meta.tradeoff, width: 1440, height: 900 });
}
if (!only) writeFileSync(
  join(out, "design.json"),
  JSON.stringify(
    {
      title: "Menos texto: todas las pantallas, antes y después",
      brief:
        "Aplicar la regla «UI copy: less text» (docs/design-system.md) a todas las pantallas de la app: cada artboard muestra la pantalla actual con los textos que se sacan, van a un popover (i) o se acortan, y el botón Después muestra cómo queda.",
      feature: "odd/tasks/less-ui-text.md",
      artboards,
    },
    null,
    2,
  ) + "\n",
);
console.log(`built ${artboards.length} artboards`);
