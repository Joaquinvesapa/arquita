# Design system — Arquita

> **Status:** synced from `packages/ui/src/styles/globals.css`, `apps/app/src/app/layout.tsx`, and `packages/ui/src/components/*`.
> Chosen direction: `design/design-system-directions/07-lavanda-y-violeta.html`; shell layout: `design/layout-centrado/02-marco-unico.html`; shell surfaces: `design/sidebar-transparente/03-navegacion-sobre-el-fondo.html` (the shell navigation sits on `--background`, so there is no sidebar background token).
> Human reference: `docs/design-system.md`. Preview: `design/system.html`.
> Source of truth in code: `packages/ui/src/styles/globals.css`.

Light values live in `:root`, dark values in `.dark`. Every color token is mapped in `@theme inline` as `--color-<name>: var(--<name>)`. Source palette (coolors): `e5d9f2 f5efff cdc1ff a594f9 7371fc`. `#7371fc` is reference only (3.9:1 with white text); actions use `#5652d9` in light mode and `#a594f9` with `#16142b` text in dark mode. No pure white or pure black anywhere.

## Colors — light · Surfaces and text

| Token                    | Value     | Usage                                      | Source                               |
| ------------------------ | --------- | ------------------------------------------ | ------------------------------------ |
| `--background`           | `#f8f5ff` | Outer canvas and soft surfaces             | `packages/ui/src/styles/globals.css` |
| `--foreground`           | `#241f4a` | Primary text                               | `packages/ui/src/styles/globals.css` |
| `--card`                 | `#fdfbff` | Main frame and cards                       | `packages/ui/src/styles/globals.css` |
| `--card-foreground`      | `#241f4a` | Text on card                               | `packages/ui/src/styles/globals.css` |
| `--popover`              | `#fdfbff` | Menus and popovers (same as `--card`)      | `packages/ui/src/styles/globals.css` |
| `--popover-foreground`   | `#241f4a` | Text on popover                            | `packages/ui/src/styles/globals.css` |
| `--secondary`            | `#f0eafb` | Secondary button background and soft areas | `packages/ui/src/styles/globals.css` |
| `--secondary-foreground` | `#241f4a` | Text on secondary                          | `packages/ui/src/styles/globals.css` |
| `--muted`                | `#f0eafb` | Muted backgrounds (same as `--secondary`)  | `packages/ui/src/styles/globals.css` |
| `--muted-foreground`     | `#5b547a` | Supporting text, labels, hints             | `packages/ui/src/styles/globals.css` |
| `--accent`               | `#ece6ff` | Hover for items and ghost buttons          | `packages/ui/src/styles/globals.css` |
| `--accent-foreground`    | `#241f4a` | Text on accent                             | `packages/ui/src/styles/globals.css` |
| `--border`               | `#e2d9f2` | Thin borders for frame, cards and dividers | `packages/ui/src/styles/globals.css` |

## Colors — light · Action

| Token                      | Value       | Usage                                                    | Source                               |
| -------------------------- | ----------- | -------------------------------------------------------- | ------------------------------------ |
| `--primary`                | `#5652d9`   | Primary button, links, emphasis                          | `packages/ui/src/styles/globals.css` |
| `--primary-foreground`     | `#fdfbff`   | Text on `--primary`                                      | `packages/ui/src/styles/globals.css` |
| `--primary-hover`          | `#4743c4`   | Primary button hover                                     | `packages/ui/src/styles/globals.css` |
| `--destructive`            | `#b3261e`   | Destructive action and field error                       | `packages/ui/src/styles/globals.css` |
| `--destructive-foreground` | `#fdfbff`   | Text on `--destructive`                                  | `packages/ui/src/styles/globals.css` |
| `--input`                  | `#8f84bb`   | Field border (3:1 against the background)                | `packages/ui/src/styles/globals.css` |
| `--border-strong`          | `#c3b6e3`   | Stronger border for options, chips and secondary buttons | `packages/ui/src/styles/globals.css` |
| `--scrim`                  | `#241f4a66` | Dialog and mobile drawer backdrop                        | `packages/ui/src/styles/globals.css` |
| `--ring`                   | `#5652d9`   | Focus ring                                               | `packages/ui/src/styles/globals.css` |

## Colors — light · Status

| Token                 | Value     | Usage                                    | Source                               |
| --------------------- | --------- | ---------------------------------------- | ------------------------------------ |
| `--status-queued`     | `#59537a` | Text and icon for En cola (queued)       | `packages/ui/src/styles/globals.css` |
| `--status-queued-bg`  | `#ece7f6` | Background for En cola (queued)          | `packages/ui/src/styles/globals.css` |
| `--status-running`    | `#7a4f00` | Text and icon for En curso (running)     | `packages/ui/src/styles/globals.css` |
| `--status-running-bg` | `#fbeac2` | Background for En curso (running)        | `packages/ui/src/styles/globals.css` |
| `--status-success`    | `#357a54` | Text and icon for Completado (completed) | `packages/ui/src/styles/globals.css` |
| `--status-success-bg` | `#e6f4ea` | Background for Completado (completed)    | `packages/ui/src/styles/globals.css` |
| `--status-failed`     | `#b3261e` | Text and icon for Fallido (failed)       | `packages/ui/src/styles/globals.css` |
| `--status-failed-bg`  | `#fbe0dc` | Background for Fallido (failed)          | `packages/ui/src/styles/globals.css` |

## Colors — light · Sidebar

| Token                          | Value       | Usage                               | Source                               |
| ------------------------------ | ----------- | ----------------------------------- | ------------------------------------ |
| `--sidebar-foreground`         | `#241f4a`   | Sidebar text                        | `packages/ui/src/styles/globals.css` |
| `--sidebar-muted-foreground`   | `#534b73`   | Sidebar secondary text and labels   | `packages/ui/src/styles/globals.css` |
| `--sidebar-primary`            | `#4f4bd0`   | Active mark, logo and badge fill    | `packages/ui/src/styles/globals.css` |
| `--sidebar-primary-foreground` | `#e5d9f2`   | Text on `--sidebar-primary`         | `packages/ui/src/styles/globals.css` |
| `--sidebar-accent-foreground`  | `#241f4a`   | Active item text                    | `packages/ui/src/styles/globals.css` |
| `--sidebar-ring`               | `#4f4bd0`   | Focus inside the sidebar            | `packages/ui/src/styles/globals.css` |

## Colors — light · Charts

| Token       | Value     | Usage    | Source                               |
| ----------- | --------- | -------- | ------------------------------------ |
| `--chart-1` | `#5652d9` | Series 1 | `packages/ui/src/styles/globals.css` |
| `--chart-2` | `#a594f9` | Series 2 | `packages/ui/src/styles/globals.css` |
| `--chart-3` | `#357a54` | Series 3 | `packages/ui/src/styles/globals.css` |
| `--chart-4` | `#c98a1a` | Series 4 | `packages/ui/src/styles/globals.css` |
| `--chart-5` | `#b3261e` | Series 5 | `packages/ui/src/styles/globals.css` |

## Colors — dark · Surfaces and text

| Token                    | Value     | Usage                                      | Source                               |
| ------------------------ | --------- | ------------------------------------------ | ------------------------------------ |
| `--background`           | `#16142b` | Outer canvas and soft surfaces             | `packages/ui/src/styles/globals.css` |
| `--foreground`           | `#f5efff` | Primary text                               | `packages/ui/src/styles/globals.css` |
| `--card`                 | `#1e1b38` | Main frame and cards                       | `packages/ui/src/styles/globals.css` |
| `--card-foreground`      | `#f5efff` | Text on card                               | `packages/ui/src/styles/globals.css` |
| `--popover`              | `#1e1b38` | Menus and popovers (same as `--card`)      | `packages/ui/src/styles/globals.css` |
| `--popover-foreground`   | `#f5efff` | Text on popover                            | `packages/ui/src/styles/globals.css` |
| `--secondary`            | `#27234a` | Secondary button background and soft areas | `packages/ui/src/styles/globals.css` |
| `--secondary-foreground` | `#f5efff` | Text on secondary                          | `packages/ui/src/styles/globals.css` |
| `--muted`                | `#27234a` | Muted backgrounds (same as `--secondary`)  | `packages/ui/src/styles/globals.css` |
| `--muted-foreground`     | `#b9b1d9` | Supporting text, labels, hints             | `packages/ui/src/styles/globals.css` |
| `--accent`               | `#2c2756` | Hover for items and ghost buttons          | `packages/ui/src/styles/globals.css` |
| `--accent-foreground`    | `#f5efff` | Text on accent                             | `packages/ui/src/styles/globals.css` |
| `--border`               | `#322d57` | Thin borders for frame, cards and dividers | `packages/ui/src/styles/globals.css` |

## Colors — dark · Action

| Token                      | Value       | Usage                                                    | Source                               |
| -------------------------- | ----------- | -------------------------------------------------------- | ------------------------------------ |
| `--primary`                | `#a594f9`   | Primary button, links, emphasis                          | `packages/ui/src/styles/globals.css` |
| `--primary-foreground`     | `#16142b`   | Text on `--primary`                                      | `packages/ui/src/styles/globals.css` |
| `--primary-hover`          | `#b8aafb`   | Primary button hover                                     | `packages/ui/src/styles/globals.css` |
| `--destructive`            | `#ff9b8f`   | Destructive action and field error                       | `packages/ui/src/styles/globals.css` |
| `--destructive-foreground` | `#16142b`   | Text on `--destructive`                                  | `packages/ui/src/styles/globals.css` |
| `--input`                  | `#6e66a3`   | Field border (3:1 against the background)                | `packages/ui/src/styles/globals.css` |
| `--border-strong`          | `#4a4478`   | Stronger border for options, chips and secondary buttons | `packages/ui/src/styles/globals.css` |
| `--scrim`                  | `#100e22b3` | Dialog and mobile drawer backdrop                        | `packages/ui/src/styles/globals.css` |
| `--ring`                   | `#cdc1ff`   | Focus ring                                               | `packages/ui/src/styles/globals.css` |

## Colors — dark · Status

| Token                 | Value     | Usage                                    | Source                               |
| --------------------- | --------- | ---------------------------------------- | ------------------------------------ |
| `--status-queued`     | `#c9c2e3` | Text and icon for En cola (queued)       | `packages/ui/src/styles/globals.css` |
| `--status-queued-bg`  | `#27234a` | Background for En cola (queued)          | `packages/ui/src/styles/globals.css` |
| `--status-running`    | `#f2c56b` | Text and icon for En curso (running)     | `packages/ui/src/styles/globals.css` |
| `--status-running-bg` | `#3a2f14` | Background for En curso (running)        | `packages/ui/src/styles/globals.css` |
| `--status-success`    | `#7cbf98` | Text and icon for Completado (completed) | `packages/ui/src/styles/globals.css` |
| `--status-success-bg` | `#1a3025` | Background for Completado (completed)    | `packages/ui/src/styles/globals.css` |
| `--status-failed`     | `#ff9b8f` | Text and icon for Fallido (failed)       | `packages/ui/src/styles/globals.css` |
| `--status-failed-bg`  | `#47221f` | Background for Fallido (failed)          | `packages/ui/src/styles/globals.css` |

## Colors — dark · Sidebar

| Token                          | Value       | Usage                               | Source                               |
| ------------------------------ | ----------- | ----------------------------------- | ------------------------------------ |
| `--sidebar-foreground`         | `#f5efff`   | Sidebar text                        | `packages/ui/src/styles/globals.css` |
| `--sidebar-muted-foreground`   | `#a59dc9`   | Sidebar secondary text and labels   | `packages/ui/src/styles/globals.css` |
| `--sidebar-primary`            | `#a594f9`   | Active mark, logo and badge fill    | `packages/ui/src/styles/globals.css` |
| `--sidebar-primary-foreground` | `#100e22`   | Text on `--sidebar-primary`         | `packages/ui/src/styles/globals.css` |
| `--sidebar-accent-foreground`  | `#f5efff`   | Active item text                    | `packages/ui/src/styles/globals.css` |
| `--sidebar-ring`               | `#cdc1ff`   | Focus inside the sidebar            | `packages/ui/src/styles/globals.css` |

## Colors — dark · Charts

| Token       | Value     | Usage    | Source                               |
| ----------- | --------- | -------- | ------------------------------------ |
| `--chart-1` | `#a594f9` | Series 1 | `packages/ui/src/styles/globals.css` |
| `--chart-2` | `#cdc1ff` | Series 2 | `packages/ui/src/styles/globals.css` |
| `--chart-3` | `#7cbf98` | Series 3 | `packages/ui/src/styles/globals.css` |
| `--chart-4` | `#f2c56b` | Series 4 | `packages/ui/src/styles/globals.css` |
| `--chart-5` | `#ff9b8f` | Series 5 | `packages/ui/src/styles/globals.css` |

## Typography

| Token                 | Value                                                     | Usage                                       | Source                               |
| --------------------- | --------------------------------------------------------- | ------------------------------------------- | ------------------------------------ |
| `--font-inter`        | `Inter (next/font)`                                       | `next/font` variable for body and UI        | `apps/app/src/app/layout.tsx`        |
| `--font-source-serif` | `Source Serif 4 (next/font)`                              | `next/font` variable for headings           | `apps/app/src/app/layout.tsx`        |
| `--font-plex-mono`    | `IBM Plex Mono (next/font, weights 400, 500)`             | `next/font` variable for CUIT, ids, amounts | `apps/app/src/app/layout.tsx`        |
| `--font-sans`         | `var(--font-inter), ui-sans-serif, system-ui, sans-serif` | Body and UI                                 | `packages/ui/src/styles/globals.css` |
| `--font-serif`        | `var(--font-source-serif), Georgia, serif`                | `h1`–`h3` and card titles                   | `packages/ui/src/styles/globals.css` |
| `--font-mono`         | `var(--font-plex-mono), ui-monospace, monospace`          | CUIT, ids and amounts                       | `packages/ui/src/styles/globals.css` |

Numbers in tables and counters use tabular figures (`tabular-nums`). Scale: display 38–40px, h1 24–32px (`text-3xl`), body 15px, uppercase labels 11–12px with wide tracking (`0.08em`).

## Spacing

| Selector / property  | Value                    | Usage                                                          | Source                                  |
| -------------------- | ------------------------ | -------------------------------------------------------------- | --------------------------------------- |
| `.sh-outer` padding  | `0 12px`                 | Side breathing room only; frame is flush top/bottom (`≥1024px`) | `packages/ui/src/styles/globals.css`    |
| `.sh-top` / `.sh-main` margin | `8px 8px 0 0` / `0 8px 8px 0` | Content sheet inset from the frame edges (`0` on `<1024px`) | `packages/ui/src/styles/globals.css` |
| `.sh-frame` maxWidth | `calc(50vw + 640px)`     | Centered shell width (1360px at 1440px, 1600px at 1920px)      | `packages/ui/src/styles/globals.css`    |
| `.sh-frame` columns  | `248px minmax(0, 1fr)`   | Fixed desktop sidebar column + scrollable main column          | `packages/ui/src/styles/globals.css`    |
| `.sh-frame` rows     | `64px minmax(0, 1fr)`    | Top bar / brand cell row + navigation / content row            | `packages/ui/src/styles/globals.css`    |
| `.sh-top` padding    | `0 16px 0 36px`          | Top bar horizontal padding on desktop (`0 12px` on `<1024px`)  | `packages/ui/src/styles/globals.css`    |
| `.sh-main` padding   | `28px 36px 32px`         | Content area padding on desktop (`20px 20px 32px` on `<1024px`)| `packages/ui/src/styles/globals.css`    |
| `.sh-side` drawer    | `min(300px, 86vw)`       | Narrow-screen left drawer width (`<1024px`)                    | `packages/ui/src/styles/globals.css`    |
| `.sb-item` height    | `44px`                   | Sidebar navigation item hit target                             | `packages/ui/src/styles/globals.css`    |
| Control heights      | `32px` / `36px` / `40px` | Button `sm` / `default` & `Input` / `lg`                       | `packages/ui/src/components/button.tsx` |

## Radius

| Token         | Value                       | Usage                           | Source                               |
| ------------- | --------------------------- | ------------------------------- | ------------------------------------ |
| `--radius`    | `0.375rem`                  | Base (6px); the others derive from it | `packages/ui/src/styles/globals.css` |
| `--radius-sm` | `calc(var(--radius) - 4px)` | Small details (2px)             | `packages/ui/src/styles/globals.css` |
| `--radius-md` | `calc(var(--radius) - 2px)` | Buttons and inputs (4px)        | `packages/ui/src/styles/globals.css` |
| `--radius-lg` | `var(--radius)`             | Rows and small boxes, "Menú" button (6px) | `packages/ui/src/styles/globals.css` |
| `--radius-xl` | `calc(var(--radius) + 4px)` | Cards and sidebar items (≈10px) | `packages/ui/src/styles/globals.css` |
| `.sh-top` + `.sh-main` | `calc(var(--radius) + 6px)` | Content sheet (top corners on the top bar, bottom corners on main; `0` on `<1024px`) | `packages/ui/src/styles/globals.css` |

## Shadows

| Surface / selector          | Value                                                               | Usage                                                        | Source                                        |
| --------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| Frame, cards and controls   | `none`                                                              | Convention: flat surfaces separated by thin `--border` lines | `packages/ui/src/styles/globals.css`          |
| `.sb-dot` cutout ring       | `0 0 0 2px var(--background)` (or `var(--card)` when active)        | Separates live indicator dot from icon                       | `packages/ui/src/styles/globals.css`          |
| `AlertDialogContent`        | `shadow-lg`                                                         | Modal elevation over `bg-scrim` backdrop                     | `packages/ui/src/components/alert-dialog.tsx` |

## Motion

| Element / rule                  | Value                                                                         | Usage                                              | Source                                        |
| ------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------- |
| `.sh-side` mobile drawer        | `transform 0.22s ease` (`visibility 0s 0.22s` when closed)                    | Slide-in navigation drawer below `1024px`          | `packages/ui/src/styles/globals.css`          |
| `.sh-scrim` mobile backdrop     | `opacity 0.2s` (`visibility 0s 0.2s` when closed)                             | Backdrop fade behind mobile drawer                 | `packages/ui/src/styles/globals.css`          |
| `Button` / `Badge` / `Input`    | `transition-all` / `transition-[color,box-shadow]`                            | Subtle hover and focus-ring feedback               | `packages/ui/src/components/button.tsx`       |
| `AlertDialog` overlay & content | `tw-animate-css` (`fade-in-0`/`fade-out-0`, `zoom-in-95`)                     | Modal entrance and exit                            | `packages/ui/src/components/alert-dialog.tsx` |
| `prefers-reduced-motion: reduce`| `transition: none !important`; `.animate-spin { animation: none !important }` | Disables drawer/scrim transitions and spin motion  | `packages/ui/src/styles/globals.css`          |

## Copy rules

Owner: `docs/design-system.md#ui-copy-less-text`. Every artboard follows it:

- Show labels, values, states and actions. If the accountant can still act without a mistake after a text is deleted, delete it.
- Delete text that repeats the title, a badge or a value, or explains internals (encryption, retention, sync, ARCA rules).
- Occasionally useful info goes in an `(i)` info popover next to what it explains.
- Keep helper text only when it prevents a mistake or a consequence the user cannot infer: one line, next to its element.
- No page subtitles that restate the title, no callout panels describing a service, no footnote paragraphs.
- Status = badge (icon + text), never badge + a sentence saying the same. Empty state = one line + action.

## Component rules

- **Button** (`packages/ui/src/components/button.tsx`): `rounded-md`; variants `default|destructive|outline|secondary|ghost|link`; sizes `xs|sm|default|lg|icon|icon-xs|icon-sm|icon-lg`; `default` hovers with `--primary-hover`; `outline` uses `--input` border on `--card`; `destructive` uses `--destructive` + `--destructive-foreground`.
- **Badge** (`packages/ui/src/components/badge.tsx`): pill-shaped (`rounded-full`), variants `default|secondary|destructive|outline|ghost|link` plus status variants `queued|running|success|failed` (labels: `docs/design-system.md#badge`) using `--status-*` tokens; always icon + text, never color alone.
- **Card** (`packages/ui/src/components/card.tsx`): flat (`box-shadow: none`), `rounded-xl`, `border` (`--border`), `--card` background; `CardTitle` in `--font-serif`.
- **Input** (`packages/ui/src/components/input.tsx`): `h-9`, `rounded-md`, `--input` border, `--card` background, `focus-visible` with `--ring` (`ring-[3px] ring-ring/50`), `aria-invalid` with `--destructive` border and visible error text.
- **Separator** (`packages/ui/src/components/separator.tsx`): 1px `--border` line (`horizontal` or `vertical`).
- **AlertDialog** (`packages/ui/src/components/alert-dialog.tsx`): `--scrim` overlay, `440px` `--card` dialog, `rounded-xl`, optional circular `AlertDialogIcon` (`bg-status-failed-bg text-status-failed`), `h2` serif title.
- **InfoPopover** (`packages/ui/src/components/popover.tsx`): 24px round `(i)` trigger in `--muted-foreground`, hover/open `--accent`; content `w-72`, `rounded-xl`, `--border-strong` border, `--popover` background, 14px text, fade in/out.
- **BackLink** (`apps/app/src/components/back-link.tsx`): nested pages only; icon-only `ArrowLeft`, 36px, `rounded-md`, `--muted-foreground`, hover `--accent`, `--ring` focus; left of the page title, links to the parent route; `aria-label`/`title` "Volver a <parent>". Top-level pages have none.
- **Toaster** (`packages/ui/src/components/sonner.tsx`): Sonner styled with the same tokens.
- **Icons** (`packages/ui/src/components/icons.tsx`): Lucide with `stroke-width: 1.5` (`.lucide` base rule). Status badges use `stroke-width: 2` on `14px` icons.
- **Sidebar** (`packages/ui/src/components/sidebar.tsx`): 248px column always open on desktop inside a single centered frame (`max-width: calc(50vw + 640px)`: side space is half of viewport − 1280px). Brand and navigation sit on `--background` with no box; top bar and main form one `--card` sheet with a `--border` and rounded corners, 8px from the frame edges. Hover `--accent`; active item `--card` with an inset 1px `--border` and the `--sidebar-primary` mark. Below 1024px it is a left drawer on `--background` opened from a "Menú" button. Reference: `design/sidebar-transparente/03-navegacion-sobre-el-fondo.html`.
