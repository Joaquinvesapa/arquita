# design-system

Turn the chosen visual direction (artboard `design/design-system-directions/07-lavanda-y-violeta.html`) into the project's design system, document it, and restyle the existing screens. No product features.
Plan approved by the user on 2026-12-02.

## Specs

- S1 Palette. User: "voy a elegir esta ultima verison, la 07". Tokens live only in `packages/ui/src/styles/globals.css`, mapped to shadcn variable names. Exact values:

  | Token                                             | Light                                             | Dark                                              |
  | ------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------- |
  | `--background`                                    | `#f8f5ff`                                         | `#16142b`                                         |
  | `--foreground`                                    | `#241f4a`                                         | `#f5efff`                                         |
  | `--card` / `--popover`                            | `#fdfbff`                                         | `#1e1b38`                                         |
  | `--card-foreground` / `--popover-foreground`      | `#241f4a`                                         | `#f5efff`                                         |
  | `--primary`                                       | `#5652d9`                                         | `#a594f9`                                         |
  | `--primary-foreground`                            | `#fdfbff`                                         | `#16142b`                                         |
  | `--secondary` / `--muted`                         | `#f0eafb`                                         | `#27234a`                                         |
  | `--secondary-foreground`                          | `#241f4a`                                         | `#f5efff`                                         |
  | `--muted-foreground`                              | `#5b547a`                                         | `#b9b1d9`                                         |
  | `--accent`                                        | `#ece6ff`                                         | `#2c2756`                                         |
  | `--accent-foreground`                             | `#241f4a`                                         | `#f5efff`                                         |
  | `--destructive`                                   | `#b3261e`                                         | `#ff9b8f`                                         |
  | `--destructive-foreground` (new)                  | `#fdfbff`                                         | `#16142b`                                         |
  | `--border`                                        | `#e2d9f2`                                         | `#322d57`                                         |
  | `--input`                                         | `#8f84bb`                                         | `#6e66a3`                                         |
  | `--ring`                                          | `#5652d9`                                         | `#cdc1ff`                                         |
  | `--sidebar`                                       | `#e5d9f2`                                         | `#100e22`                                         |
  | `--sidebar-foreground`                            | `#241f4a`                                         | `#f5efff`                                         |
  | `--sidebar-muted-foreground` (new)                | `#534b73`                                         | `#a59dc9`                                         |
  | `--sidebar-primary` (active mark, logo, badge bg) | `#4f4bd0`                                         | `#a594f9`                                         |
  | `--sidebar-primary-foreground`                    | `#e5d9f2`                                         | `#100e22`                                         |
  | `--sidebar-accent` (active item)                  | `#cdc1ff`                                         | `#2c2756`                                         |
  | `--sidebar-accent-foreground`                     | `#241f4a`                                         | `#f5efff`                                         |
  | `--sidebar-hover` (new)                           | `#dacdf0`                                         | `#1e1b38`                                         |
  | `--sidebar-border`                                | `#241f4a1f`                                       | `#f5efff1a`                                       |
  | `--sidebar-ring`                                  | `#4f4bd0`                                         | `#cdc1ff`                                         |
  | `--status-queued` / `--status-queued-bg` (new)    | `#59537a` / `#ece7f6`                             | `#c9c2e3` / `#27234a`                             |
  | `--status-running` / `--status-running-bg` (new)  | `#7a4f00` / `#fbeac2`                             | `#f2c56b` / `#3a2f14`                             |
  | `--status-success` / `--status-success-bg` (new)  | `#357a54` / `#e6f4ea`                             | `#7cbf98` / `#1a3025`                             |
  | `--status-failed` / `--status-failed-bg` (new)    | `#b3261e` / `#fbe0dc`                             | `#ff9b8f` / `#47221f`                             |
  | `--chart-1..5`                                    | `#5652d9` `#a594f9` `#357a54` `#c98a1a` `#b3261e` | `#a594f9` `#cdc1ff` `#7cbf98` `#f2c56b` `#ff9b8f` |

  Source palette (coolors): `e5d9f2 f5efff cdc1ff a594f9 7371fc`. `#7371fc` is reference only: with white text it reaches 3.9:1, so actions use `#5652d9`. No pure white or pure black anywhere. New tokens get `@theme inline` color mappings (`bg-status-success`, `text-sidebar-muted-foreground`, etc.).

- S2 Typography: Source Serif 4 for page titles and section headings (h1–h3, card titles); Inter for body and UI; IBM Plex Mono for CUIT, ids and amounts. Numbers in tables use tabular figures. Loaded with `next/font/google` in each app layout (no new dependencies). Fix the self-referencing `--font-sans: var(--font-sans)` in `@theme inline` by giving next/font distinct variable names (`--font-inter`, `--font-source-serif`, `--font-plex-mono`) and mapping `--font-sans`, `--font-serif`, `--font-mono` with system fallbacks.
- S3 Shape and icons: `--radius: 0.375rem` (6px controls, superseded on 2026-12-28: buttons and inputs are 4px, as in the code; derived `rounded-xl` ≈ 10px for cards and sidebar items). Thin borders instead of shadows (cards have no shadow). Icons: Lucide (already installed) with stroke width 1.5 globally. Status is never color-only: icon + text.
- S4 Components (`packages/ui/src/components/`): Button keeps variants `default|destructive|outline|secondary|ghost|link`; destructive uses `--destructive` + `--destructive-foreground` (no hardcoded `text-white`). Badge keeps its variants and adds `queued|running|success|failed` using the status tokens, pill-shaped, sized for an icon + label. Card: no shadow, `CardTitle` in the serif font. Input: border `--input`, background `--card`, focus ring `--ring`, invalid state uses `--destructive`. Sonner toaster keeps working with the new tokens.
- S5 Sidebar. User: "me gustaria que tenga una sidebar del estilo que tiene la 03, pero con la salvedad de que sea desplegada por defecto y que se pueda despinear y se despligue por hover". Decision: "Componente + shell en la app" — the component lives in `packages/ui`, the app uses it; only "Panel" navigates, Clientes / Gestiones / Archivos / Configuración show as disabled with "Próximamente". Behavior as in artboard 07: pinned by default at 248px and pushes content; unpinned is a 72px icon rail and content takes the width; when unpinned, hover (after 120ms) or keyboard focus (`:focus-visible` inside, not plain `:focus-within`) opens it to 248px over the content without moving it, closing 250ms after leaving; labels fade out when collapsed; pin button top-right with `aria-pressed`; `[` toggles pin (ignored in inputs or with modifiers); the choice is stored in `localStorage`; with no stored choice and viewport < 1024px it starts unpinned; `prefers-reduced-motion` removes the animation. Footer: theme toggle and the user block (name, studio) with sign out.
- S6 Theme. Decision: "Sigue al sistema + botón". `next-themes` (already a ui dependency) with `attribute="class"`, `defaultTheme="system"`, `enableSystem`, choice remembered; `suppressHydrationWarning` on `<html>`. Toggle in the sidebar footer, labelled "Modo oscuro" / "Modo claro". The landing follows the system without a toggle.
- S7 Adapt existing screens. User: "quiero que ya adaptemos lo que tenemos a este nuevo diseño, no vamos a hacer ninguna funcionalidad todavia". Restyle `/login`, `/` (panel) and the landing hero with the new system. Keep behavior identical (auth, redirects, sign out, login errors, landing CTA URL). No new features, routes, data or dependencies.
- S8 Documentation. User: "Tenemos que hcer tambien documentacion sobre este design system". Write `docs/design-system.md` (Spanish, like the other docs): principles, palette tables per mode with usage, typography scale, spacing/radius/borders, icons, every component with variants and when to use them, status rules, sidebar behavior, theme, accessibility rules (AA contrast, focus, not color-only, reduced motion), and how to change tokens. Re-sync `design/system.md` and `design/system.html` to the new tokens. Update README "Estilos" and the PRD out-of-scope line about visual identity.
- S9 Success green (from artboard iteration). User: "En el modo claro tiene que ser un poco mas claro y en el modo oscuro tiene que ser mas oscuro, porque me ahce ruido, No te vayas a los extremos ni a intercambiarlos". Already reflected in S1 status-success values.

## Tasks

- T1 [S1–S9] Commit the design artboards and this document. Route: inline. — commit: 7577b37 ✅
- T2 [S1,S2,S3,S4,S6,S7] Tokens, fonts, theme provider, component variants; restyle `/login` and the landing. Route: worker. — commit: ea8d03b ✅
- T3 [S5,S6,S7] Sidebar component, theme toggle, authenticated app shell and restyled panel `/`. Route: worker, after T2. — commit: e3cfe5d ✅
- T4 [S8] Documentation. Route: worker, in parallel with T2. — commit: 5c5206f ✅
- T5 [S1–S8] Independent verification (no automated test covers visual regressions). Route: gentle-ai-verify. — fixes: 714377f ✅

## Log

- L1 (user) "Bueno, voy a elegir esta ultima verison, la 07 y quiero que armemos el design system en basea esas ideas. Tenemos que hcer tambien documentacion sobre este design system y quiero que ya adaptemos lo que tenemos a este nuevo diseño, no vamos a hacer ninguna funcionalidad todavia"
- L2 (user) Sidebar scope: "Componente + shell en la app (Recomendada)". Theme: "Sigue al sistema + botón (Recomendada)".
- L3 Design source: `design/design-system-directions/` (artboards 01–07, chosen 07; 01–06 are alternatives). Exploration found no UI tests, no theme provider, fonts via `next/font/google`, `text-white` in destructive button/badge, and `--font-sans` self-reference in `globals.css`.
- L4 T2: `pnpm fmt` reformatted the design artboards; reverted them and added `design/**` to `.oxfmtrc.json` ignorePatterns (generated design files, not source). Fixed font fallbacks in `design/system.md` to match `globals.css`. Slice note: commit 7577b37 is ~2.4k lines, almost all artboard HTML; code commits stay small.
- L5 T3 done by worker; parent fixed `.sb-brand` using `var(--font-serif)` (not emitted with `@theme inline`) → `@apply font-serif`. Deviations from docs reported by the worker: disabled items show "Próximamente" stacked under the label; user block shows the username (no studio name in session); hover shadow and avatar use tokens; lucide icons re-exported from `sidebar.tsx`; dev-only React warning about the pre-paint inline script. Throwaway user `t3-throwaway` left in the dev DB.
- L6 T5 verify (gentle-ai-verify): S1, S4, S6, S7, S9 pass; S2, S3, S8 partial; S5 fail. Defects: D1 blocker, hydration error #418 on every full load of `/` in production (server-only inline script in `sidebar.tsx`); D2 font variables on `<body>` so `<html>`/`<code>` fall back to system fonts; D3 `--input` below 3:1 (1.75 light); D4 badge icons stroke 2 vs docs "1.5 everywhere"; D5 docs user block text; D6 docs claim disabled items are announced as disabled and reduced motion stops spinners, neither implemented. `pnpm check` and both builds pass. Decision (parent): fix D3 by changing the token, not the doc — S1 `--input` becomes light `#8f84bb`, dark `#6e66a3` (WCAG 1.4.11 input boundary ≥3:1). Fixes delegated to a worker.
- L7 D1–D6 fixed in 714377f. Parent also moved the sidebar storage key, breakpoint and init script to `packages/ui/src/lib/sidebar-state.ts` (no duplication). Re-check on a production build (port 3005): 0 console errors on full reload of `/` at default, 900px and dark; no flash (panel 72 at DOMContentLoaded when stored unpinned); hover 248 with content at 72; Tab and `[` work; disabled items exposed as `link "… Próximamente" [disabled]`; computed fonts html Inter, code IBM Plex Mono. `pnpm lint` 0 errors, `pnpm test` 5/5 tasks, both builds pass. Not observed in a browser: the spinner stopping under reduced motion (CSS only). Leftovers: dev user `t3-throwaway` and its sessions in the dev DB (no delete script).
