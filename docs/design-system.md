# Design system

Reference for anyone building UI in this repo: sober, dense enough for daily work, with states that are readable without relying on color. The chosen direction is **07 · Lavanda y violeta** (Lavender and violet). Tokens live in a single file: `packages/ui/src/styles/globals.css`.

## Quick path

1. Use the Tailwind classes that map to tokens (`bg-card`, `text-muted-foreground`, `bg-status-success`), never loose hex values.
2. Build the screen with the `@arquita/ui` components (Button, Badge, Card, Input, Sidebar).
3. Show every state with icon + text. Test in light and dark.
4. Cut the copy: labels, values, states and actions; explanation only where it prevents a mistake. See [UI copy](#ui-copy-less-text).

| If you need…                         | Go to                                           |
| ------------------------------------ | ----------------------------------------------- |
| A color                              | [Tokens](#tokens-by-mode)                       |
| A component                          | [Components](#components)                       |
| To write any text on screen          | [UI copy](#ui-copy-less-text)                   |
| To change a value or add a component | [How to change a token](#how-to-change-a-token) |
| To see everything together           | `design/system.html`                            |

## Principles

- **Sober.** Soft lavender surfaces, a single action color, no decoration.
- **Dense for daily work.** Compact tables and lists, 15px body text.
- **State is never conveyed by color alone.** Always icon + text.
- **No pure white or pure black.** The light background is `#f8f5ff` and the text is `#241f4a`.
- **No generic blue.** The action color is a custom violet-leaning indigo (`#5652d9`).
- **Few words.** A screen shows labels, values, states and actions. Explaining is the exception.

## Palette

Source (coolors): `#e5d9f2` `#f5efff` `#cdc1ff` `#a594f9` `#7371fc`.

`#7371fc` is **reference only**: with white text it reaches 3.9:1, which fails AA (4.5:1). That is why actions use `#5652d9`, and in dark mode `#a594f9` with `#16142b` text.

## Tokens by mode

Light values live in `:root` and dark values in `.dark`. Every token is mapped in `@theme inline`, so it exists as a Tailwind utility (`bg-status-success`, `text-sidebar-muted-foreground`).

Tokens added on top of shadcn: `--destructive-foreground`, `--sidebar-muted-foreground`, `--primary-hover`, `--border-strong`, `--scrim` and the eight `--status-*` tokens.

#### Surfaces and text

| Token                    | Light     | Dark      | Usage                                      |
| ------------------------ | --------- | --------- | ------------------------------------------ |
| `--background`           | `#f8f5ff` | `#16142b` | Page background                            |
| `--foreground`           | `#241f4a` | `#f5efff` | Primary text                               |
| `--card`                 | `#fdfbff` | `#1e1b38` | Cards                                      |
| `--popover`              | `#fdfbff` | `#1e1b38` | Menus and popovers (same as `--card`)      |
| `--card-foreground`      | `#241f4a` | `#f5efff` | Text on card                               |
| `--popover-foreground`   | `#241f4a` | `#f5efff` | Text on popover                            |
| `--secondary`            | `#f0eafb` | `#27234a` | Secondary button background and soft areas |
| `--muted`                | `#f0eafb` | `#27234a` | Muted backgrounds (same as `--secondary`)  |
| `--secondary-foreground` | `#241f4a` | `#f5efff` | Text on secondary                          |
| `--muted-foreground`     | `#5b547a` | `#b9b1d9` | Supporting text, labels, hints             |
| `--accent`               | `#ece6ff` | `#2c2756` | Hover for items and ghost buttons          |
| `--accent-foreground`    | `#241f4a` | `#f5efff` | Text on accent                             |
| `--border`               | `#e2d9f2` | `#322d57` | Thin borders for cards and dividers        |

#### Action

| Token                      | Light       | Dark        | Usage                                                                |
| -------------------------- | ----------- | ----------- | -------------------------------------------------------------------- |
| `--primary`                | `#5652d9`   | `#a594f9`   | Primary button, links, emphasis                                      |
| `--primary-foreground`     | `#fdfbff`   | `#16142b`   | Text on `--primary`                                                  |
| `--destructive`            | `#b3261e`   | `#ff9b8f`   | Destructive action and field error                                   |
| `--destructive-foreground` | `#fdfbff`   | `#16142b`   | Text on `--destructive` (new token)                                  |
| `--input`                  | `#8f84bb`   | `#6e66a3`   | Field border (3:1 against the background)                            |
| `--primary-hover`          | `#4743c4`   | `#b8aafb`   | Primary button hover (new token)                                     |
| `--border-strong`          | `#c3b6e3`   | `#4a4478`   | Stronger border for options, chips and secondary buttons (new token) |
| `--scrim`                  | `#241f4a66` | `#100e22b3` | Dialog backdrop (new token)                                          |
| `--ring`                   | `#5652d9`   | `#cdc1ff`   | Focus ring                                                           |

#### Status

| Token                 | Light     | Dark      | Usage                                    |
| --------------------- | --------- | --------- | ---------------------------------------- |
| `--status-queued`     | `#59537a` | `#c9c2e3` | Text and icon for En cola (queued)       |
| `--status-queued-bg`  | `#ece7f6` | `#27234a` | Background for En cola (queued)          |
| `--status-running`    | `#7a4f00` | `#f2c56b` | Text and icon for En curso (running)     |
| `--status-running-bg` | `#fbeac2` | `#3a2f14` | Background for En curso (running)        |
| `--status-success`    | `#357a54` | `#7cbf98` | Text and icon for Completado (completed) |
| `--status-success-bg` | `#e6f4ea` | `#1a3025` | Background for Completado (completed)    |
| `--status-failed`     | `#b3261e` | `#ff9b8f` | Text and icon for Fallido (failed)       |
| `--status-failed-bg`  | `#fbe0dc` | `#47221f` | Background for Fallido (failed)          |

#### Sidebar colors

The shell navigation sits on `--background` (see the Sidebar section), so there is no sidebar background token.

| Token                          | Light     | Dark      | Usage                                         |
| ------------------------------ | --------- | --------- | --------------------------------------------- |
| `--sidebar-foreground`         | `#241f4a` | `#f5efff` | Sidebar text                                  |
| `--sidebar-muted-foreground`   | `#534b73` | `#a59dc9` | Sidebar secondary text and labels (new token) |
| `--sidebar-primary`            | `#4f4bd0` | `#a594f9` | Active mark, logo and badge background        |
| `--sidebar-primary-foreground` | `#e5d9f2` | `#100e22` | Text on `--sidebar-primary`                   |
| `--sidebar-accent-foreground`  | `#241f4a` | `#f5efff` | Active item text                              |
| `--sidebar-ring`               | `#4f4bd0` | `#cdc1ff` | Focus inside the sidebar                      |

#### Charts

| Token       | Light     | Dark      | Usage    |
| ----------- | --------- | --------- | -------- |
| `--chart-1` | `#5652d9` | `#a594f9` | Series 1 |
| `--chart-2` | `#a594f9` | `#cdc1ff` | Series 2 |
| `--chart-3` | `#357a54` | `#7cbf98` | Series 3 |
| `--chart-4` | `#c98a1a` | `#f2c56b` | Series 4 |
| `--chart-5` | `#b3261e` | `#ff9b8f` | Series 5 |

## Typography

| Role      | Font                          | Where                 |
| --------- | ----------------------------- | --------------------- |
| Headings  | Source Serif 4 (`font-serif`) | h1–h3 and card titles |
| Body & UI | Inter (`font-sans`)           | Everything else       |
| Data      | IBM Plex Mono (`font-mono`)   | CUIT, ids and amounts |

Numbers in tables use tabular figures (`tabular-nums`) so columns align.

| Level   | Suggested size  |
| ------- | --------------- |
| Display | 38–40px         |
| h1      | 24–32px         |
| Body    | 15px            |
| Labels  | 12px, uppercase |

Fonts are loaded with `next/font/google` in each app's `layout.tsx`, using the variables `--font-inter`, `--font-source-serif` and `--font-plex-mono`. `globals.css` maps them to `--font-sans`, `--font-serif` and `--font-mono`, with system fonts as fallback.

## Shape

| Element                 | Rule                                              |
| ----------------------- | ------------------------------------------------- |
| Buttons and inputs      | 4px (`rounded-md`, derived from `--radius`)       |
| Rows and small boxes    | 6px (`rounded-lg`, equal to `--radius: 0.375rem`) |
| Cards and sidebar items | ≈10px (`rounded-xl`, derived from `--radius`)     |
| Separation              | Thin borders (`--border`) instead of shadows      |

Cards have no shadow.

## Icons

Lucide, 1.5 stroke across the system, except inside badges, which use 2 so they read well at 14px. An icon goes **always with text** or with an `aria-label`; a standalone icon without an accessible name is not accepted.

## Components

They live in `packages/ui/src/components/`.

### Button

| Variant       | When to use it                                       |
| ------------- | ---------------------------------------------------- |
| `default`     | The screen's primary action (one per view)           |
| `secondary`   | Supporting action next to the primary one            |
| `outline`     | Neutral action with a border, e.g. cancel or filters |
| `ghost`       | Low-hierarchy actions inside bars and tables         |
| `link`        | Navigation inside a text                             |
| `destructive` | Actions that delete or cannot be undone              |

`destructive` uses `--destructive` with `--destructive-foreground`; there is no hardcoded `text-white`.

### Badge

Keeps its existing variants and adds four status variants, pill-shaped and designed for icon + label:

| Variant   | Icon (Lucide)  | When                                  |
| --------- | -------------- | ------------------------------------- |
| `queued`  | `Clock`        | The operation is waiting for its turn |
| `running` | `LoaderCircle` | The worker is executing it            |
| `success` | `CircleCheck`  | Finished successfully                 |
| `failed`  | `CircleX`      | Finished with an error                |

The label depends on what the badge describes. These are the texts of a gestión:

| Variant   | One job (`PHASE_LABELS`)           | The whole gestión (`OVERALL_LABELS`) | One CCMA job when it ends (`CCMA_STATE_LABELS`) |
| --------- | ---------------------------------- | ------------------------------------ | ----------------------------------------------- |
| `queued`  | «En cola», «Esperando turno»       |                                      | «Sin CCMA»                                      |
| `running` | «Ingresando a ARCA», «Descargando» | «En curso»                           |                                                 |
| `success` | «Listo»                            | «Completada»                         | «Completado»                                    |
| `failed`  | «Falló»                            | «Terminó con fallas», «Falló»        | «Fallido»                                       |

The first two lists are in `apps/app/src/lib/gestion-states.ts` and the third in
`apps/app/src/gestiones/ccma/run.ts`. Each gestión can replace «Descargando» with its own
`workingLabel`: CCMA says «Calculando la deuda», and Constancia de inscripción and Datos registrales
say «Generando PDF». «Esperando turno», «Terminó con fallas» and
«Sin CCMA» use another icon: `Hourglass`, `TriangleAlert` and `Info`.

They use the `--status-*` and `--status-*-bg` tokens. Always show icon and label together.

### Card

No shadow, with a `--border` border. `CardTitle` uses the serif font.

### Input

`--input` border, `--card` background, focus with `--ring`. In the invalid state (`aria-invalid`) the border and message use `--destructive`; the error message is shown as text, not only as a red border.

### AlertDialog

Modal dialog: asks before an action with consequences, or confirms that a gestión was launched. `--card` dialog of up to 440px over a `--scrim` backdrop, with a serif title and an optional round `AlertDialogIcon`.

### InfoPopover

`InfoPopover` (`@arquita/ui/components/popover`): an `(i)` button next to a title, label or badge that opens a short popover. It holds help that is useful only sometimes ([UI copy](#ui-copy-less-text)). One or two short sentences; never the only place for something the accountant needs to act. `Popover`, `PopoverTrigger` and `PopoverContent` are exported for other cases.

### Toaster

Sonner works with the same tokens; it needs no custom styles.

## Sidebar

Component in `packages/ui`, used by the app shell. **Panel** (Dashboard), **Clientes** (Clients), **Servicios** (Services catalog), **Gestiones** (Run history, with a live running-count pill when runs are active), and **Mi perfil** (Profile) navigate; **Archivos** and **Configuración** (Files and Settings) appear disabled with "Próximamente" (coming soon).

Layout: one centered frame (`max-width: calc(50vw + 640px)`, so the empty space on each side is half of `(viewport − 1280px)`, e.g. 160px at 1920px and 40px at 1440px; full viewport height, flush with the top and bottom edges, at least 12px side outer margin). Grid of `248px | 1fr` by `64px | 1fr`: brand (top left), top bar (top right), navigation (bottom left) and `<main id="contenido">` (bottom right). Only `main` scrolls.

Brand and navigation sit on the page background (`--background`) with no box, fill or divider of their own. Top bar and `main` form one sheet: `--card`, 1px `--border`, radius `calc(var(--radius) + 6px)`, 8px from the top, right and bottom edges of the frame. Item hover uses `--accent`; the active item is the same paper as the sheet (`--card` with an inset 1px `--border`) plus the `--sidebar-primary` mark and icon. References: `design/layout-centrado/02-marco-unico.html` (grid) and `design/sidebar-transparente/03-navegacion-sobre-el-fondo.html` (surfaces).

| Aspect           | Behavior                                                                                                                                                                                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wide (≥1024px)   | Always open, fixed 248px column next to the content. No pin, rail, hover expansion, shortcut or stored preference                                                                                                                                                          |
| Narrow (<1024px) | The sheet fills the screen (no margin, outer border or radius); the brand cell is hidden and the top bar shows a "Menú" button, the small brand and the user chip; below 640px the brand shows only its stamp and the "Perfil incompleto" badge is hidden so the chip fits |
| Drawer           | Left drawer (`min(300px, 86vw)`, `--background` with a `--border` right edge) over a `--scrim` backdrop, with the brand and a "Cerrar menú" button (44px) in its head                                                                                                      |
| Opening          | Focus moves to the close button; the rest of the shell is `inert`                                                                                                                                                                                                          |
| Closing          | Esc, close button, backdrop click, following a nav link, or growing to ≥1024px; focus returns to the "Menú" button                                                                                                                                                         |
| Closed drawer    | `visibility: hidden`, so it is not focusable                                                                                                                                                                                                                               |
| Breadcrumb       | Top bar on wide screens; top of the page content on narrow ones (one copy exposed at a time)                                                                                                                                                                               |
| Motion           | With `prefers-reduced-motion` the drawer has no slide transition                                                                                                                                                                                                           |
| Footer           | Theme button and "Cerrar sesión", separated by a `--border` top border. The user chip lives in the top bar and links to Mi perfil                                                                                                                                          |

### Navigation

Nested pages (`/clientes/nuevo`, `/clientes/[id]`, `/clientes/[id]/editar`, `/servicios/[slug]`, `/gestiones/[id]`) show a back arrow left of the page title (and left of the header icon, if any). It goes to the parent route, never `history.back`. Top-level pages (`/`, `/clientes`, `/servicios`, `/gestiones`, `/perfil`) have none.

Use `BackLink` (`apps/app/src/components/back-link.tsx`): icon-only, 36px, muted, hover `--accent`, `aria-label` and `title` "Volver a <parent>" ("Volver a Clientes", "Volver al cliente"). It keeps the unsaved-changes guard.

Accessibility: the "Menú" button exposes `aria-controls` and `aria-expanded`; disabled items are exposed as links with `aria-disabled="true"` (not focusable, with "Próximamente" in the accessible name); labels are always visible.

## Theme

Follows the system, with a button to switch. Uses `next-themes` with `attribute="class"`, `defaultTheme="system"`, `enableSystem`, and the choice is stored. `<html>` carries `suppressHydrationWarning`. The button is in the sidebar footer and reads "Modo oscuro" (dark mode) or "Modo claro" (light mode). The landing page is always light and has no button ([`landing.md`](landing.md)).

## Accessibility

- Text: AA contrast, minimum 4.5:1.
- Controls, field borders and focus: minimum 3:1.
- Focus always visible (`--ring` ring).
- State is never conveyed by color alone: icon + text.
- `prefers-reduced-motion` disables animations, including the `LoaderCircle` spin.
- Icons with text or `aria-label`.

## UI copy: less text

Applies to every screen, dialog, empty state and operation description, new or changed. The accountant uses the app every day: they need to act, not to read how the app works. Short test: **if the accountant can still act without a mistake after you delete a text, delete it.**

### Decide each text

Every text that is not a label, a value, a status or an action goes through this table, top to bottom:

| The text…                                                                                                                        | Do                                                           |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Repeats the title, a badge, a value or another text on the same screen                                                           | Delete it                                                    |
| Explains how the app or ARCA works inside (encryption, retention, sync, who has the last word)                                   | Delete it                                                    |
| Is useful only sometimes (a rule, a limit, why a client is not listed)                                                           | Move it to an `InfoPopover` (`(i)`) next to what it explains |
| Prevents a mistake or a consequence the accountant cannot infer (irreversible action, why a button is disabled, what is missing) | Keep it: one line, next to the element it explains           |

### Rules

1. **The title says what it is.** No subtitle that restates it. A page subtitle is optional and one line at most.
2. **One fact, one place.** If the header shows the CUIT and the status, the sections below do not repeat them.
3. **A status is a badge** (icon + text). No sentence next to it saying the same (`Nunca descargada` + "Todavía no pedimos su constancia" is one fact twice).
4. **Helper text: one line,** under the element it applies to. No footnote paragraphs at the end of a section, no callout panels listing how a service works.
5. **Empty state: one line + the action.** `Sin gestiones todavía` + button. Do not explain the feature.
6. **Errors and disabled actions: what is wrong, in one line,** written so the fix is obvious (`Elegí al menos un cliente.`).
7. **Buttons: verb + object,** and drop the object when the page is already about it (`Lanzar` on the "Constancia de inscripción" page).
8. **Operation descriptions** (`description` in `packages/arca/src/operations/<id>/index.ts`): one short sentence saying what the accountant gets.

### Example

| Before                                                                                              | After                                                |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| "Clave fiscal de ARCA" + status + "Se usa solo para entrar a ARCA…" + "La clave se guarda cifrada…" | "Clave fiscal" + status badge + actions              |
| "Personas que representa" + 3-line paragraph on how to enable relations                             | "Solo su persona" + `Editar`                         |
| Service page: 3-line subtitle + panel with 2 explanations and 3 notes                               | Title + `(i)` popover with the one rule that matters |

## How to change a token

1. Edit the value in `packages/ui/src/styles/globals.css` (`:root` for light, `.dark` for dark). It is the only file with values.
2. If the token is new, add its mapping in `@theme inline` (`--color-<name>: var(--<name>)`) to get the Tailwind utility.
3. Update this document and `design/system.md` with the same value.
4. Check AA contrast in both modes.

**Adding a shadcn component:** inside `packages/ui`, run `pnpm dlx shadcn@latest add <component>`. Then adapt it: replace hardcoded colors with tokens, no shadows, radius from the tokens, Lucide icon with 1.5 stroke, and add the icon + text state if applicable.

## Artboards

Chosen: [07 · Lavanda y violeta](../design/design-system-directions/07-lavanda-y-violeta.html).

Alternatives: [01 · Cálido papel contable](../design/design-system-directions/01-calido-papel-contable.html), [02 · Frío pino](../design/design-system-directions/02-frio-pino.html), [03 · Mezcla arcilla y agua](../design/design-system-directions/03-mezcla-arcilla-y-agua.html), [04 · Cálido con sidebar](../design/design-system-directions/04-calido-con-sidebar.html), [05 · Lavanda y marino](../design/design-system-directions/05-lavanda-y-marino.html), [06 · Ciruela y rosa](../design/design-system-directions/06-ciruela-y-rosa.html).
