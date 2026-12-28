---
name: natural-writing
description: "Trigger: write or edit a doc, README, PR description, issue, commit body, card, message or reply; redactar, escribir un mensaje, documentar; text that sounds generic or AI-made, AI slop. Writing rules so the text says something specific and reads like a person wrote it, in English and in Spanish."
license: Apache-2.0
metadata:
  author: "joaquinvesapa"
  version: "1.0"
---

# Natural writing

Use this skill for any text a person will read: docs, PR descriptions, issues, cards and messages.
It applies in English and in Spanish.

The goal is a text that says something specific. A generic text with its tics removed is still
generic, so fix the content first and the style after.

## Before you write

Answer these three. If you cannot, you are not ready to write.

1. Who reads this, and what do they already know?
2. What must they know or do when they finish?
3. What is the one sentence they must not miss? That sentence goes first.

## Content

| Rule                        | How                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| Say the specific thing      | Numbers, names, commands, file paths, dates. "The worker retries twice" beats "robust retry logic". |
| Delete what fits anywhere   | A sentence that could sit in the docs of any project says nothing about this one.                   |
| Write only what you checked | Run the command, open the file. If you could not check it, say so in the text.                      |
| Claims need a source        | "Experts say" and "it is widely known" are not sources. Name who, or drop the claim.                |
| No inflated importance      | Skip "crucial", "key", "pivotal", "plays a vital role". If it matters, say what breaks without it.  |
| No selling                  | Skip "powerful", "seamless", "robust", "comprehensive", "cutting-edge". Describe what it does.      |
| One idea per sentence       | Two ideas that can be read apart are two sentences.                                                 |
| Stop when it is said        | No closing paragraph that repeats the text, no "in summary", no "overall".                          |

## Sentences

- **Plain verbs.** "is", "has", "uses". Not "serves as", "stands as", "boasts", "features", "leverages".
  In Spanish: "es", "tiene", "usa". Not "sirve como", "cuenta con", "permite llevar a cabo".
- **Active voice with a subject.** "The worker stores the file", not "the file is stored".
- **Second person for instructions.** "Run `pnpm check`." In Spanish for the owner: voseo, "corré".
- **No setup phrases.** Delete "it is important to note that", "it is worth mentioning", "keep in mind
  that", "es importante destacar", "cabe mencionar", "vale la pena señalar". Start with the fact.
- **No contrast formula.** "It is not X, it is Y" and "not just X, but Y" go out. Say Y.
- **No tail that explains the obvious.** Cut endings like "ensuring a smooth experience",
  "highlighting its importance", "garantizando la consistencia".
- **No rhetorical questions.** "The result?" and "¿El problema?" go out. Say the result.
- **Lists have the length of their content.** Not three items by habit. If there are two things,
  write two.
- **Vary the length** of sentences the way speech does. A text where every sentence has the same
  shape reads as a template.
- **One word for one thing.** If it is a "run" in the first paragraph, it is a "run" in the last.
- **No hedging on what you know.** "may potentially" and "could possibly" hide a fact you can check.
  Keep "may" for real uncertainty and say what it depends on.

## Words to replace

They are not forbidden. They are a sign that the sentence is empty: check whether it still says
something without them.

| English                                                                                | Spanish                                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| delve, leverage, utilize, streamline, foster, enhance, showcase, underscore, highlight | potenciar, optimizar, robusto, integral, fundamental, clave, sólido |
| crucial, pivotal, vital, comprehensive, robust, seamless, intricate, vibrant           | sin fisuras, de vanguardia, en el panorama actual, a medida         |
| additionally, furthermore, moreover (at the start of a sentence)                       | además, asimismo, por otro lado (al inicio de cada párrafo)         |
| landscape, tapestry, testament, journey, realm                                         | un antes y un después, pieza clave, abanico de posibilidades        |

## Punctuation and format

- **No em dash** (the long dash) and no dash used as a pause. Use a period, a comma, a colon or
  parentheses.
- **Straight quotes** (`"` and `'`), not curly ones.
- **Sentence case in headings**: "How a run flows", not "How A Run Flows".
- **Bold only for what the reader must find** when they scan. Never whole sentences, never as
  decoration.
- **No emojis** in docs, commits, PRs or issues.
- **A table when there are two or more things to compare** across the same fields. Otherwise prose
  or a list.
- **A numbered list only for steps in order.** Bullets for the rest.
- **No bullet that is a bold title plus a colon plus one sentence** when a plain sentence does it.
- **Code format** for commands, paths, names and values the reader would type: `pnpm check`.
- **Headings name the content.** Not "Overview", "Introduction" or "Conclusion" when a specific
  title exists.

## Messages and replies

- Open with the answer or the result. No "Sure!", "Great question", "¡Claro!", "¡Por supuesto!".
- No closing offer: "let me know if", "I hope this helps", "espero que te sirva", "quedo atento".
- Do not announce what you are going to say. Say it.
- Say what you did, what you did not do and what failed, in that order.
- Match the reader: short and direct with the owner, in Rioplatense Spanish.

## Examples

| Before                                                                                                       | After                                                               |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| This module serves as a robust solution that plays a crucial role in ensuring secure credential storage.     | `@arquita/crypto` encrypts each clave fiscal with AES-256-GCM.      |
| It is important to note that the worker is not just a queue consumer, but a complete automation engine.      | The worker takes a job from the queue, logs into ARCA and runs it.  |
| Additionally, the system leverages retries, enhancing reliability and delivering a seamless experience.      | A job that fails for a transient reason is retried up to two times. |
| ¡Claro! Es importante destacar que el deploy cuenta con un mecanismo robusto de rollback. ¡Espero que sirva! | Si el deploy falla, vuelve solo a la versión anterior.              |

## Last pass

Read the text once more before you send it.

- [ ] The first sentence is the one the reader needs most.
- [ ] Every sentence would be missed if it were deleted.
- [ ] Every command, path and name exists as written.
- [ ] No em dash, no emoji, no setup phrase, no closing recap or offer.
- [ ] No sentence could be pasted into the docs of another project unchanged.
- [ ] It is shorter than the first draft.
