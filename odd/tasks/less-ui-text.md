# Less UI text

Cut descriptive copy across the whole app (`apps/app`), backed by a written rule for every future screen.
Branch: `docs/less-ui-text`. Design: `design/menos-texto/`.

## Specs

- S1: "quiero menos texto, menos descripcion" / "no necesito descripciones por todo"
- S2: "no quiero que sea solo para estas pantallas, tiene que ser algo qeu tenemos quemodificar en toda la app, hay que identificar Todas las pantallas que tenemos e identificar esos textos que por ahi estan demas"
- S3: "armemos una regla que nos va a ayudar a armar mejor pantallas nuevas tambien o todo lo que armemos en general" — lives in AGENTS.md + design system (user choice: "AGENTS.md + design system (recomendado)")
- S4: removed but useful info is handled "Caso por caso" (popover or delete, decided per text)
- S6: "me gustan todos los cambios solamente lo unico que quiero dejar son las descripciones en las cards de los servicios, eso si se queda, el resto hacelo como lo propusiste" — operation `description` texts stay unchanged on the catalog cards
- S7: "aca si quiero descripcion para Excel tambien" — CCMA launcher, «Qué querés obtener»: the Excel option shows a visible one-line description, like «PDF de ARCA» («Página «Última deuda calculada»»)
- S8: "quiero que en todas las pantallas que tengamos una navegacion interna como entrar a una gestion o a un servicio o a editar/crear/visualizar un cliente tenemos que tener una flecha para volver atras. Osea seria apra todas las paginas que tengan navegacion tipo /menu/... /servicios/... etc, que se pueda volver atras" — arrow placed left of the page title (screenshot: left of the CCMA icon and title)
- S5: "despues hacemos un rediseño bien de las pantallas para ver como qeudaria" — "Todas las pantallas, antes/después"

## Tasks

- T1 (S3) rule in `AGENTS.md`, `docs/design-system.md#ui-copy-less-text`, `design/system.md` — inline — done `ecc1c6a`
- T2 (S2) copy inventory per screen with keep / popover / delete — explore — done (`/tmp/menos-texto-gen/inventory.md`)
- T3 (S1, S4, S5) design `design/menos-texto/`: one artboard per screen, before/after — inline 01-02, workers 03-13 — done `69bf44d` (13 artboards built, screenshots checked both modes)
- T4 (S5, S6) user approval of the design — done (L6)
- T5 (S1, S2, S4, S6) implement approved copy cuts, split:
  - T5a `InfoPopover` in `@arquita/ui` (radix-ui Popover, already a dependency) — inline — done `c143271`
  - T5b clientes: ficha, formulario, lista, credential, relations, constancias, active toggle (artboards 01, 07, 08, 13 parts) — worker — done `6981ee1`
  - T5c servicios: launcher + ccma-setup + catalog (artboards 02-06, launch dialogs in 13); catalog card descriptions unchanged (S6) — worker — done `f7016ae`
  - T5d gestiones + perfil + panel + login (artboards 09-12, retry dialog in 13) — worker + inline `retention-copy.ts` — done `1248f67`

- T6 (S7) CCMA Excel option description visible — worker — done
- T7 (S8) back arrow on every nested page (`/clientes/nuevo`, `/clientes/[id]`, `/clientes/[id]/editar`, `/servicios/[slug]`, `/gestiones/[id]`) + rule in design system docs — worker — done

## Log

- L1: Vamos a hacer un cambio en el diseño y quiero que armemos una regla que nos va a ayudar a armar mejor pantallas nuevas tambien o todo lo que armemos en general asi que podemos identificar si lo hacemos skill o una regla en el agents. Lo que quiero que cambiemos, asi directo, es que quiero menos texto, menos descripcion. [Image#1] aca hay mucho texto que describe cosas pero no necesito descripciones por todo, [Image#2] en este caso tambien, pero no quiero que sea solo para estas pantallas, tiene que ser algo qeu tenemos quemodificar en toda la app, hay que identificar Todas las pantallas que tenemos e identificar esos textos que por ahi estan demas porque son muchas descripciones en general. Entonces primero vamos a entender bien lo que quiero que hagas, luego armamos la regla y despues hacemos un rediseño bien de las pantallas para ver como qeudaria
- L2: Image#1 = client detail (`/clientes/[id]`); Image#2 = service launcher (`/servicios/constancia-inscripcion`).
- L3: Decisions: rule in AGENTS.md + design system; removed info case by case; redesign all screens, before/after.
- L4: Design `design/menos-texto/` built from `_src/parts/*.html` by `_src/build.mjs` (shared shell, Antes/Después toggle; classes `cut` / `pop` / `short` + `new`, `{{info:…}}` popover). Artboards: 01 cliente ficha, 02 servicio constancia (inline); 03-06 servicios, 07-10 clientes/perfil/panel/login, 11-13 gestiones and dialogs (workers).
- L5: Worker deviations from the inventory to confirm at approval: Datos registrales panel cut entirely (subtitle "Un PDF por persona · se guarda 183 días."); CCMA 48-month limit to (i); catalog card descriptions drop the file format; launch confirm drops the "Trabajos" row; "Volver a Servicios"/"Volver a Gestiones" cut (breadcrumb); client detail loses "Cargado el". Unverified copy: profile email error "Ingresá tu email.", duration estimates.
- L6: Bueno me gustan todos los cambios solamente lo unico que quiero dejar son las descripciones en las cards de los servicios, eso si se queda, el resto hacelo como lo propusiste, vamos nomas
- L7: Decisions outside the design, taken by analogy: in-progress job notes, footnotes and ZIP help cut for every operation; FilesDeletedCallout bodies one line for every operation; launcher-only `LAUNCHER_BLOCK_MESSAGES` so the shared no-key message stays; clave-rejected relations box keeps only its title.
- L8: Checks: `pnpm check` exit 0 (353 passed, DB tests skipped there); DB tests with `CLIENTS_DB_TEST=1` against dev Postgres: 7 files, 103 passed. Live `/login` checked on :3001. Screens behind login not checked in a browser (no test credentials).
- L9: User reported Turbopack panic on /servicios/[slug] ("the chunking context (unknown) does not support external modules (request: node:timers/promises)"). Cause: client launcher imported operationSubtitle from gestion-operations.ts (imports @arquita/arca). Reproduced with next build (exit 1), fixed by moving subtitles to lib/operation-subtitles.ts; next build exit 0.
- L10: [Image#3 CCMA «Qué querés obtener»: Excel only shows (i)] aca si quiero descripcion para Excel tambien
  [Image#4 CCMA header, red box left of the icon and title] quiero que en todas las pantallas que tengamos una navegacion interna como entrar a una gestion o a un servicio o a editar/crear/visualizar un cliente tenemos que tener una flecha para volver atras. Osea seria apra todas las paginas que tengan navegacion tipo /menu/... /servicios/... etc, que se pueda volver atras
  Vamos con eso
