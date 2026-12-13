# stacked-prs

Evaluate GitHub's native stacked pull requests (GA 2026-10-06) for chained PRs into `development`, against our rulesets, `pr-policy` and the CI receipts.
Test first, report, and only then decide whether to change CONTRIBUTING.md and AGENTS.md. This file is itself delivered through a 3-layer test stack.

## Specs

- S1 Question. User: "cuando hacemos PR's encadenadas tenemos por ahi 6 o 7 PR's y son muchos CI que correr. Eso esta bien? Deberia ser asi? podemos investigar que mejores practicas hay para esto?"
- S2 Order. User: "no tendrias que probar y vemos que se hace?" Docs change only after the test and the user's decision.
- S3 Verify. User: "estaria bueno verificar lo que falta verificar". Open points:
  - S3a `ci` and `pr-policy` (`pull_request_target`) run and pass on mid-stack PRs whose base is another branch.
  - S3b After merging part of the stack and then the rest (squash, strict up-to-date, linear history), the push run on `development` verifies the receipt or falls back to full CI, and never fails.
  - S3c Auto-merge on a stack is available or not.
- S4 Adopt. Asked "Con estos resultados, ¿adoptamos los stacked PRs nativos para las cadenas?", the user chose: "Sí, adoptarlos" ("Ajustamos pr-policy y el flujo, y documentamos en CONTRIBUTING.md y AGENTS.md").
- S5 One issue per feature. Asked "Si adoptamos stacks, ¿cómo manejamos los issues de cada capa?", the user chose: "Un issue por feature" ("Hay que cambiar pr-policy: las capas intermedias referencian el issue sin cerrarlo y solo la de arriba lo cierra"). Rules for `pr-policy`:
  - S5a A PR in a stack below the top (`stack.position < stack.size`) must reference an open issue of this repository with `Refs #N` and must not use a closing keyword. Errors: "Este PR es la capa {position} de {size} de un stack: no cierres el issue acá, se cerraría al mergear esta capa. Usá `Refs #<número>`; solo la capa de arriba lleva `Closes`." and "Las capas intermedias de un stack referencian el issue de la feature con `Refs #<número>`."
  - S5b The top PR of a stack, and any PR outside a stack, keeps today's rule: it closes an open issue (`Closes`, `Fixes` or `Resolves #N`).
  - S5c Stack membership is read from the REST API when the check runs (`GET /repos/{repo}/pulls/{number}`, field `stack`), not from the event payload, so re-running the check sees the current stack. If it cannot be read, the check fails.
- S6 Docs. CONTRIBUTING.md and AGENTS.md describe the stack flow: create and update stacks with `gh stack`, merge with `gh stack merge` (no auto-merge for stacks), and re-trigger `pr-policy` after PRs join a stack (it does not run on that event).

## Tasks

- T1 S3 Build a 3-layer stack into `development` (this file), link it with `gh stack link`, and watch `ci` and `pr-policy` on every layer. Inline.
- T2 S3b Merge only the bottom layer, watch the automatic rebase, the reruns and the push run; then merge the remaining two together and watch the push run again. Inline.
- T3 S3c Try auto-merge on the stack. Inline.
- T4 S1-S2 Report the results to the user; update CONTRIBUTING.md and AGENTS.md only if the user adopts stacks. Done: results in L4, decisions in L5.
- T5 S5 Stack-aware issue rule in `.github/scripts/pr-policy.mjs` (+ tests) and `.github/workflows/pr-policy.yml`. Worker. Risk: item 5 (merge guard in CI) -> independent verification. Done: PR #93 (squash c2362af; fixes from L6 in the same PR).
- T6 S4, S6 Document the stack flow in CONTRIBUTING.md and AGENTS.md. Inline. Done: stack #97 (PRs #95, #96, issue #94).
- T7 S5-S6 Deliver T6 as a 2-layer stack once T5 is in `development` (pr-policy runs from the base branch) and check the new rule live. Done: evidence in L7.

## Log

- L1 User, 2026-12-04: "Quiero analizar un poco como manejos el workflow para cuando tenemos que hacer el CI, porque nosotros definimos que cada PR tiene que tener el CI en verde par apoder mergearlo y todo eso, pero lo que pasa es que cuando hacemos PR's encadenadas tenemos por ahi 6 o 7 PR's y son muchos CI que correr. Eso esta bien? Deberia ser asi? podemos investigar que mejores practicas hay para esto? no me des la razon, busca informacion bien"
- L2 Research, 2026-12-04: today each chained PR gets one full CI run (about 2 minutes, free on a public repo) and push runs reuse the receipt; upstack PRs get no CI until retargeted, so failures show up late and merges are serialized (#80-#84: 5 PRs in 18 minutes). Merge queue is not available (repo owned by a personal account). Native stacked PRs run CI on every layer as if it targeted `development` and merge a contiguous group in one operation.
- L3 User, 2026-12-04: "Para como probarias y actualizarias ya el contributing y agents, no tendrias que probar y vemos que se hace? no entendi. Ademas estaria bueno verificar lo que falta verificar"
- L4 Live test, 2026-12-04, stack #91 (PRs #88-#90, issue #87):
  - Before linking, the chained PRs #89 and #90 had no checks at all.
  - After `gh stack link`, `ci` ran and passed on every layer; `pr-policy` (`pull_request_target`) did not run on #89 and #90, so they were blocked. Editing the PR description ran it and it passed: the check is stack-aware, only the "joined a stack" event (`stacked`, not an Actions activity type) does not trigger it.
  - Merging only #88 (squash) closed #87 (every layer said `Closes #87`); after the automatic rebase `pr-policy` failed on #89 and #90 until #87 was reopened.
  - Push run after the partial merge (6902da3): receipt verified, no full CI. Merging #89 and #90 together left 2 squash commits and one push run (288d005), receipt verified against #90's run.
  - Auto-merge: "Auto-merge is not supported for stacked pull requests." (GraphQL); `gh pr merge` fails, `gh stack merge` works.
  - 5 full CI runs for 3 PRs (link and rebase re-run the upper layers), in parallel.
- L5 User, 2026-12-04: "Sí, adoptarlos" and "Un issue por feature" (S4, S5).
- L6 Independent verification of T5 (ead93c4): S5b and S5c met; S5a blocked: a layer below the top passed with `Closes owner/repo#N` or an issue URL (GitHub honors both), and with a closing keyword hidden after inline triple backticks, an unclosed inline `<!--` or escaped backticks. Also a malformed `stack` fell back to the old rule. Fixed: below the top, any closing keyword followed by `#N`, `owner/repo#N` or an issue URL fails, checked on the raw body; a `stack` without a valid integer position and size fails the check. Second pass: also reject `GH-N`, `www.github.com` URLs, Markdown emphasis or links around the keyword or reference, and `Closes:#N`. Advisory kept for T6: a PR that joins a stack keeps its previous `pr-policy` result until the check runs again.
- L7 Live check of T5-T6, 2026-12-04, stack #97 (PRs #95, #96, issue #94), built with the documented flow (`gh stack init`, `gh stack submit --auto --open`, `gh pr edit`):
  - `gh stack submit --auto` fills the PR template, so both layers start with `Closes #` and fail `pr-policy` until edited. `pr-policy` did run on the top layer (#96) at creation this time.
  - After `gh pr edit`, #95 (`Refs #94`, layer 1 of 2) passed. The first edit of #96 did not start a `pr-policy` run; a second edit did, and it passed with `Closes #94`.
  - Negative check: #95 edited to `Closes #94` failed with "Este PR es la capa 1 de 2 de un stack: no cierres el issue acá, se cerraría al mergear esta capa. Usá `Refs #<número>`; solo la capa de arriba lleva `Closes`." and was blocked; back to `Refs #94`, it passed again.
  - `gh stack rebase` refuses to run with untracked files in the worktree (including a `node_modules` symlink).
