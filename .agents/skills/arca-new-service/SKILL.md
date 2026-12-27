---
name: arca-new-service
description: "Trigger: new ARCA service, nuevo servicio, new gestión, map an ARCA screen, ARCA recon. Research, map and implement an ARCA operation safely."
license: Apache-2.0
metadata:
  author: "joaquinvesapa"
  version: "1.1"
---

## Activation Contract

Use when adding a new ARCA operation to Arquita, or when an existing operation broke because
an ARCA screen changed. Covers the whole cycle: brief, live read-only reconnaissance, service map,
decisions and design, implementation, live run.

## Hard Rules

- Read `references/safety-rules.md` before touching ARCA; follow it for the whole session.
- Reconnaissance is read-only. The driver blocks write-like clicks; send `"approved": true` only
  after the human approved that exact click.
- Any stop signal (`stopSignal` in an answer, captcha, token, «blanqueo», lock): `quit`, report,
  wait for the human. Never retry a failed login.
- Ask the human which client to use (show `--list`); pick by the variant the service needs.
- Never read or print `.env`; if the checkout lacks it, give the human the `cp` command.
- Always clean up: `rm -rf apps/worker/.recon /tmp/arca-recon`, even after a failure.
- No real CUITs, names or amounts in docs, specs, fixtures or commits.
- Implementation follows AGENTS.md: ODD tracking, design approved before UI, issue → PR.

## Execution Steps

1. **Brief.** Ask what the service does in ARCA, what we keep (files, data), which persons
   (own, represented), variants by client type, and what the accountant chooses at launch. If
   `docs/arca/<id>.md` exists, start from it.
2. **Set up.** In a checkout with `.env`, `pnpm install` and the Prisma client generated, run every
   command from its root (relative paths break anywhere else):
   `cd "$(git rev-parse --show-toplevel)"`, `rm -rf apps/worker/.recon /tmp/arca-recon`,
   `mkdir -p apps/worker/.recon && cp .agents/skills/arca-new-service/assets/arca-recon.ts apps/worker/.recon/`,
   then `node apps/worker/.recon/arca-recon.ts --list`.
3. **Reconnoiter.** Start `node apps/worker/.recon/arca-recon.ts --client <id> --fresh` with
   `bash_background`; wait for `/tmp/arca-recon/status.json` (`ready` or `failed`). Drive it with
   `.agents/skills/arca-new-service/assets/rc.sh /tmp/arca-recon '<json>'`. Commands: `screenshot`,
   `text`, `eval {js}`, `goto {url}`, `click {selector, popup?, download?, approved?}`,
   `fill {selector, value}`, `select {selector, value}`, `page {index}`, `quit`. Start at
   `https://portalcf.cloud.afip.gob.ar/portal/app/mis-servicios`; record cards, popups, iframes,
   person picker, selectors, variants, empty and error states. Then `quit` and clean up.
4. **Map.** Write `docs/arca/<id>.md` from `assets/service-map.md`; save a memory with topic
   `arca/<id>-recon`.
5. **Decide.** Ask the open product questions (output format, retention, params); design the
   launcher with gentle-design and get approval.
6. **Implement.** Create `odd/tasks/<id>.md` with the requirement and its acceptance criteria;
   follow `references/implementation.md`; RED tests on fake pages; `pnpm check` and the database
   tests. README, PRD and `docs/deploy.md` do not list the operations: do not edit them.
7. **Live run.** With the human's ok, launch one gestión for one client from the app; fix and
   update the map with what changed. Then stacked PRs per AGENTS.md.

## Output Contract

Report: client type used (no CUIT), pages mapped, blocked clicks and stop signals seen, the map
path, open questions, and confirmation that `.recon` and `/tmp/arca-recon` were deleted.

## References

- `references/safety-rules.md` — session, pace, browser, stop signals, read-only boundary.
- `references/implementation.md` — files and rules for a new operation.
- `assets/arca-recon.ts`, `assets/rc.sh` — reconnaissance driver and its client.
- `assets/service-map.md` — template for `docs/arca/<id>.md`.
- `docs/arca-automation-research.md` — legal context, detection and behavior profile.
