---
name: write-docs
description: "Trigger: update the docs, write documentation, documentar, actualizar la documentación, docs after an implementation, audit the docs, doc inconsistency, contradicción en los docs, stale doc. Update the documentation after an approved change and report where the request, the code and the docs disagree. Never edits code."
license: Apache-2.0
metadata:
  author: "joaquinvesapa"
  version: "1.0"
---

# Write docs

Use this skill in two cases:

| Case               | When                                                               | Result                                     |
| ------------------ | ------------------------------------------------------------------ | ------------------------------------------ |
| **After a change** | An implementation was approved and its PR is open or about to open | The docs it affects, updated in that PR    |
| **Audit**          | Someone asks whether the request, the code and the docs agree      | A report of findings. No edits until asked |

Every doc is read by a person and by an agent. Follow the six rules in
[`AGENTS.md`](../../../AGENTS.md#documentation) and write with the
[`natural-writing`](../natural-writing/SKILL.md) skill.

## What you may touch

- **Yes:** `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/`, `odd/tasks/`, `design/system.md` and
  the `SKILL.md` files under `.agents/skills/`.
- **Never:** code, tests, configuration, migrations, workflows, or UI copy inside the code. Not even
  a comment or a one-line fix.
- If a doc can only be right after a code change, report it and stop. Someone else makes that change.
- Never read `.env` files or other secrets. Variable names come from `env.example`.
- The repository is public: no real CUITs, names or amounts, and nothing from the private task board.

## Which doc owns a topic

The table in [`AGENTS.md`](../../../AGENTS.md#documentation) says which doc owns each topic. Write a
fact in the doc that owns it and link to it from the others. Do not copy it.

## After a change

1. **Read what was asked**: the issue and its acceptance criteria.
2. **Read what was done**: `git diff origin/development...HEAD --stat`, then the files that changed
   behavior, a command, a path, a name or a flow.
3. **Find the docs that mention them**: search the old names and commands with `grep -rn` over the
   Markdown files. A renamed script usually appears in three or four docs.
4. **Update each doc** that the change makes wrong or incomplete. Leave the rest alone.
5. **Check every command, path and name you wrote**: the script is in `package.json`, the file is
   where the doc says, the link opens.
6. **Run `pnpm check`** and commit with `docs(<scope>): <description>`.

Work in the worktree and branch of the change, after its author has finished, so the docs go in the
same PR. If that PR is already merged, open an issue and use your own `docs/<topic>` branch.

A change does not need a doc edit when it alters no behavior, command, name or flow. Say so in one
line instead of adding text.

## Audit

Compare three sources. Each one is the truth for a different question:

| Source                              | Truth for                   |
| ----------------------------------- | --------------------------- |
| The request (issue, card, criteria) | what the owner wanted       |
| The code on `development`           | what the system does today  |
| The docs                            | what we tell people it does |

Put each finding in one of four kinds:

| Kind                | What it is                                                                        | What you do                                    |
| ------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------- |
| **Stale**           | The doc describes something the code no longer does, and nobody disputes the code | Fix the doc                                    |
| **Missing**         | The code or the workflow has something no doc explains                            | Add it to the doc that owns the topic          |
| **Contradiction**   | The request says one thing and the code or another doc says the opposite          | Ask the owner which one holds. Do not edit     |
| **Paradigm change** | The request changes a rule or a decision that the docs state on purpose           | Tell the owner before you rewrite. Do not edit |

When you cannot tell a stale doc from a contradiction, treat it as a contradiction.

Report with one row per finding:

```markdown
| #   | Kind | Doc and line | What the doc says | What the request or the code says | Proposed change |
| --- | ---- | ------------ | ----------------- | --------------------------------- | --------------- |
```

After the table, say what you did not check and why.

## Shape of a doc

1. First paragraph: what the doc covers and who it is for.
2. The usual path first. Details, edge cases and references after.
3. Short sections. A table or a checklist where the reader compares or ticks.
4. Real commands and paths, written so they can be run or opened as they are.
5. Docs in English. UI copy quoted from the app stays in Spanish, with an English gloss when it
   helps.

## Before you say it is done

- [ ] Only documentation files changed: `git diff --name-only origin/development...HEAD`.
- [ ] Every command, path and link was checked.
- [ ] No fact is written in two docs.
- [ ] The text passes the last pass of `natural-writing`.
- [ ] `pnpm check` passes.
- [ ] Contradictions and paradigm changes are reported to the owner, not resolved by you.
