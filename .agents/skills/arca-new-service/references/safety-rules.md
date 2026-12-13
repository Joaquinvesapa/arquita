# ARCA safety rules for reconnaissance and operations

Source of truth: `docs/arca-automation-research.md` (sections 4 and 5) and
`packages/arca/src/pacing.ts`. This file is the checklist; when they differ, they win.

## Session

- One ARCA session at a time. Never run the driver while the worker is processing jobs for
  the same client.
- One password submission per run. If the login fails, stop and report the error code; never
  rerun without the human's ok (3-5 wrong attempts lock the clave).
- Saved sessions last 30 min; use `--fresh` when the last login is older or unknown.

## Pace

- 1.5-4 s between page transitions (the driver pauses on goto, click, fill and select).
- No loops over many clients or persons during reconnaissance: one client, one or two persons.

## Browser

- Full Chromium (`browserLaunchOptions`), headful for reconnaissance.
- No stealth plugins, user-agent spoofing, proxies, captcha solvers or runtime LLM agents.
- No tracing or HAR before the login; never print or store the clave fiscal.

## Stop signals

Captcha, token or verification code prompt, «blanqueo», locked clave, «actividad anómala»,
or an unknown page: stop, screenshot, `quit` the driver and tell the human. Never try to get
past them.

## Read-only boundary

- Allowed without asking: open services, choose a person, filter, «Consultar», «Buscar»,
  download, print.
- Ask the human first (the driver blocks these until `"approved": true`): anything that may
  create, submit, change or delete — «Revocar», «Nueva Relación», «Adherir Servicio»,
  «Presentar», «Generar», «Confirmar», «Aceptar», «Eliminar», «Baja», «Guardar», «Pagar».
- `eval` only reads the DOM: never submit forms, click or change values through it.

## Data hygiene

- Screenshots and downloads hold real client data: keep them in `/tmp/arca-recon` and delete
  the directory and `apps/worker/.recon/` when done, also after a failure.
- Service maps, specs, commits and fixtures never contain real CUITs, names or amounts.
