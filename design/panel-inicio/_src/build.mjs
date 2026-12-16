// Builds the self-contained artboards of design/panel-inicio from _src/parts.
// Usage: node design/panel-inicio/_src/build.mjs
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const src = dirname(fileURLToPath(import.meta.url));
const out = dirname(src);
const read = (f) => readFileSync(join(src, f), "utf8");
const css = read("shell.css") + "\n" + read("panel.css");
const aside = read("aside.html");

const P = {
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  spin: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11"/>',
  idcard: '<path d="M16 10h2M16 14h2"/><path d="M6.17 15a3 3 0 0 1 5.66 0"/><circle cx="9" cy="11" r="2"/><rect x="2" y="5" width="20" height="14" rx="2"/>',
  landmark: '<path d="M10 18v-7M14 18v-7M18 18v-7M6 18v-7M3 22h18M12 2l9 5H3z"/>',
  table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
};
const icon = (name, cls = "") =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name]}</svg>`;
const infoBtn = (text, label = "Más información") =>
  `<details class="info"><summary aria-label="${label}">${icon("info")}</summary><div class="info-pop">${text}</div></details>`;
const expand = (html) =>
  html
    .replace(/\{\{i:(\w+)(?: ([\w-]+))?\}\}/g, (_, n, c = "") => {
      if (!P[n]) throw new Error(`unknown icon ${n}`);
      return icon(n, c);
    })
    .replace(/\{\{info:([\s\S]*?)\}\}/g, (_, t) => infoBtn(t.trim()));

const nav = aside
  .split("\n")
  .map((l) => (l.includes('<span class="lbl">Panel</span>') ? l.replace('<a class="item" href="#">', '<a class="item" href="#" aria-current="page">') : l))
  .join("\n");

const files = readdirSync(join(src, "parts")).filter((f) => f.endsWith(".html")).sort();
const artboards = [];
for (const f of files) {
  const raw = read(join("parts", f));
  const m = raw.match(/^<!--meta\s+([\s\S]*?)-->\n?/);
  if (!m) throw new Error(`missing meta in ${f}`);
  const meta = JSON.parse(m[1]);
  const body = expand(raw.slice(m[0].length));
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title} · Panel de inicio</title>
<style>
${css}
</style>
</head>
<body>
<a class="skip" href="#contenido">Saltar al contenido</a>
<div class="outer"><div class="app">
  <div class="brand-cell"><a class="brand" href="#"><span class="stamp" aria-hidden="true">A</span><span>Arquita</span></a></div>
  <header class="top" aria-label="Barra superior"><button class="menu-btn js-menu" type="button" aria-controls="side" aria-expanded="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>Menú</span></button><span class="mobile-brand" aria-hidden="true"><span class="stamp">A</span>Arquita</span><nav class="crumbs" aria-label="Ruta"><span aria-current="page">Panel</span></nav><a class="userchip" href="#" aria-label="Laura Benítez, ir a Mi perfil"><span class="avatar" aria-hidden="true">LB</span><span>Laura Benítez</span></a></header>
${nav}
  <main class="main" id="contenido" tabindex="-1">${body}</main>
</div></div>
<div class="scrim" aria-hidden="true"></div>
<div class="sketchbar" role="group" aria-label="Estado de la cuenta (boceto)">
  <span>Boceto:</span>
  <div class="seg"><button type="button" data-set="datos" aria-pressed="true">Con datos</button><button type="button" data-set="vacio" aria-pressed="false">Cuenta nueva</button></div>
</div>
<script>
(() => {
  const root = document.documentElement;
  if (matchMedia("(prefers-color-scheme: dark)").matches) root.classList.add("dark");
  const label = document.querySelector(".js-theme-label");
  const paint = () => { if (label) label.textContent = root.classList.contains("dark") ? "Modo claro" : "Modo oscuro"; };
  paint();
  document.querySelector(".js-theme")?.addEventListener("click", () => { root.classList.toggle("dark"); paint(); });
  const btns = document.querySelectorAll("[data-set]");
  const set = (m) => { document.body.dataset.state = m; btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.set === m))); };
  btns.forEach((b) => b.addEventListener("click", () => set(b.dataset.set)));
  set(new URLSearchParams(location.search).get("estado") === "vacio" ? "vacio" : "datos");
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
writeFileSync(
  join(out, "design.json"),
  JSON.stringify(
    {
      title: "Panel de inicio: atajos y cifras",
      brief:
        "Panel que se ve al iniciar sesión: atajos a Servicios, Clientes y Gestiones, y cifras generales de la cuenta (gestiones realizadas, clientes registrados y otras). Mínimo texto explicativo.",
      artboards,
    },
    null,
    2,
  ) + "\n",
);
console.log(`built ${artboards.length} artboards`);
