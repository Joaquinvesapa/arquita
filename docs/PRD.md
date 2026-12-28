# PRD-001: Arquita — Bulk ARCA operations for accounting firms

> Status: **draft v0**. Contains only what was explicitly requested. Before
> implementing features, run it through the audit loop (skill `create-prd`):
> NFRs marked `[to be defined]` need an agreed number.

## Context and Problem

An accountant manages many clients (taxpayers) in ARCA, Argentina's tax
management system. Today they have to log in client by client with each
client's clave fiscal (ARCA tax password) and repeat the same operations by
hand, for example downloading receipts from "Mis Comprobantes". With many
clients, this work is repetitive, slow, and error-prone.

**Personas**

- **Accountant:** has their own account in the system. Adds their clients with
  their ARCA credentials and wants to run operations on many clients at once,
  without logging in to ARCA one by one.
- **Interested accountant (landing page visitor):** not a user yet. Wants to
  understand what the system can do before signing up.

## Goals

- An accountant can run an ARCA operation on many clients with a single action
  (bulk operation), with no manual intervention per client.
- Each accountant can access only their own account, clients, and bulk
  operations.
- The landing page explains what the system does, to attract accountants who
  want to hire the service.
- Adding a new ARCA operation does not require redesigning the system:
  operations will be built one at a time, as we go.

## Functional Requirements

**Accountant account**

- FR-01: The system must let an accountant create an account with email and password.
- FR-02: The system must let an accountant log in with their email and password.
- FR-03: The system must let an accountant log out.

**Clients**

- FR-04: The system must let the accountant register a client with their CUIT (11 digits, valid check digit), name or business name, and VAT status (Monotributista or Responsable Inscripto). VAT status is optional: it can be left unselected («No aplica»).
- FR-05: The system must let the accountant store a client's ARCA clave fiscal.
- FR-06: The system must let the accountant view the list of their clients.
- FR-07: The system must let the accountant edit a client's data and clave fiscal, and activate or deactivate the client (inactive clients are kept, but are not offered when building a bulk operation).

**Bulk operations**

- FR-08: The system must let the accountant launch an ARCA operation on several selected clients at once.
- FR-09: The system must run each ARCA operation automatically and headless, using each client's clave fiscal.
- FR-10: The system must show the status of each client within a bulk operation (queued, running, completed, failed).
- FR-11: The system must let the accountant download the files a bulk operation produced.
- FR-12: The system must offer the operation "Descargar Mis Comprobantes" (Download Mis Comprobantes) as the first operation.
- FR-15 (addendum, [`odd/tasks/constancia-inscripcion.md`](../odd/tasks/constancia-inscripcion.md)): The system must offer the operation "Constancia de inscripción": ARCA's official constancia (with vigencia and verificador) printed to PDF from Sistema Registral for each chosen person; monotributistas also get the "Opción - Monotributo" constancia.
- FR-16 (addendum, [`odd/tasks/datos-registrales.md`](../odd/tasks/datos-registrales.md)): The system must offer the operation "Datos registrales": the report ARCA exports from Sistema Registral → Consulta → Datos registrales, stored exactly as ARCA returns it, one PDF per chosen person, kept 183 days after the download.
- FR-17 (addendum, [`odd/tasks/ccma.md`](../odd/tasks/ccma.md)): The system must offer the operation "CCMA" (cuenta corriente de monotributistas y autónomos): for a chosen period in months (MM/AAAA, at most 48 months, from 04/2000), ARCA's debt calculated on the day the job runs, delivered per chosen person as our Excel, ARCA's printed «Última deuda calculada» page as PDF, or both, kept 183 days after the download.
- Newer operations are not listed here. Each one has its requirement and its acceptance criteria in its addendum, `odd/tasks/<operation>.md`.

**Landing page**

- FR-13: The system must have a public landing page, on a different domain than the app, that describes the available operations.
- FR-14: The landing page must have a link to the app's login.

## Non-Functional Requirements

- NFR-01 (security): 100% of clave fiscal values are stored encrypted (AES-256-GCM). Zero plaintext keys in the DB, in logs, or in responses to the browser.
- NFR-02 (security): 100% of the app's pages and actions validate the accountant's session on the server.
- NFR-03 (scalability): a bulk operation must accept `[to be defined]` clients per run, with `[to be defined]` clients processed in parallel per worker (configurable with `WORKER_CONCURRENCY`).
- NFR-04 (resilience): a transient ARCA failure is retried up to 2 times with backoff. A key rejected by ARCA is not retried.
- NFR-05 (operations): daily DB backup, retained for 14 days.
- NFR-06 (performance): `[to be defined]` (for example, maximum time per client in "Mis Comprobantes").
- NFR-07 (tooling): all dependencies are managed with pnpm. npm and yarn are blocked.

## Acceptance Criteria

- AC-01 (FR-01): Given an unregistered email, when the accountant signs up with a password of 10 or more characters, then they are logged in and see their dashboard.
- AC-02 (FR-02): Given a registered accountant, when they log in with a wrong password, then they get an error and no session is created.
- AC-03 (FR-03): Given a logged-in accountant, when they log out, then going back to `/` redirects them to `/login`.
- AC-04 (FR-04): Given a logged-in accountant, when they register a CUIT they already have, then the system rejects it and does not create a duplicate.
- AC-05 (FR-05, NFR-01): Given a client with a stored key, when the `arca_credential` table is inspected, then the key column does not contain the original text.
- AC-06 (FR-06): Given accountant A with clients, when accountant B lists their clients, then B sees none of A's clients (access control).
- AC-07 (FR-07): Given an existing client, when the accountant changes their clave fiscal, then the next bulk operation uses the new key.
- AC-08 (FR-08, FR-10): Given an accountant with 3 selected clients, when they launch a bulk operation, then one job is created per client and person (target CUIT) and each shows its status.
- AC-09 (FR-09): Given a queued job, when the worker processes it, then it logs in to ARCA with that client's key without manual intervention.
- AC-10 (FR-10, NFR-04): Given a client whose key was rejected by ARCA, when its job finishes, then it ends as "failed" with a message that does not include the key, and the rest of the bulk operation continues.
- AC-11 (FR-11): Given a completed job with files, when the accountant downloads them, then they receive the file. A different accountant gets an access error.
- AC-12 (FR-12): Given a client with a valid key and a period, when "Descargar Mis Comprobantes" runs, then the bulk operation makes that period's receipts available.
- AC-15 (FR-15): Given a client whose person holds the "Sistema registral" service, when "Constancia de inscripción" runs, then the gestión stores one PDF per constancia with its vigencia and verificador, and the client view shows until when it is valid ("Vence pronto" 7 days or fewer before it ends).
- AC-16 (FR-16): Given a client whose person holds the "Sistema registral" service, when "Datos registrales" runs, then the gestión stores that person's `resumen_<CUIT>.pdf` exactly as ARCA exported it, and a report that belongs to another CUIT fails the job without storing a file.
- AC-17 (FR-17): Given a client and a period of at most 48 months with at least one output, when "CCMA" runs, then the gestión stores `CCMA_<CUIT>_<AAAA-MM>_<AAAA-MM>.xlsx` and/or `.pdf` for each person; a period longer than 48 months or no output is rejected before anything is launched, and a person ARCA shows no cuenta corriente for ends as «Sin CCMA» without files.
- AC-13 (FR-13, FR-14): Given a visitor on the landing page, when they click "Ingresar" (Log in), then they reach the app's login on its own domain.

## Out of Scope

- Accounting firms with multiple users or organizations. For now it is one accountant per account.
- Operating in ARCA with the accountant's own key and delegated relationships. For now each client's clave fiscal is used.
- Billing and subscriptions (payments, plans, invoicing for the service).
- ARCA operations without an addendum in [`odd/tasks/`](../odd/tasks/). They are added one at a time.
- Brand (logo) and final product name. The palette and typography are already defined in [`docs/design-system.md`](design-system.md).
- Password recovery by email and email verification.
- Mobile app.

## Risks and Dependencies

| Risk                                                           | Impact                                          | Mitigation                                                                                                                                                                                          |
| -------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ARCA changes its interface**                                 | Automations break                               | Each operation is an isolated module (`packages/arca`), with typed errors (`UNEXPECTED_PAGE`) that show up in the bulk operation.                                                                   |
| **ARCA prohibits automating its portal** (Disposición 74/2022) | ARCA can reset or block a client's clave fiscal | Risk accepted by the owner for the four gestiones, with a conservative behavior profile. Legal opinion pending. See [`arca-automation-research.md`](arca-automation-research.md#1-legal-framework). |
| **ARCA slow or down**                                          | Failed jobs                                     | Queue with retries and backoff (pg-boss) and limited concurrency.                                                                                                                                   |
| **Clave fiscal leak**                                          | Very high legal and trust impact                | AES-256-GCM encryption with the key kept outside the DB; keys are never logged or returned to the browser; the DB is not exposed to the internet.                                                   |
| **Loss of the encryption key**                                 | All keys become unreadable                      | Store the key separately from the DB backup.                                                                                                                                                        |
| **Server resources**                                           | Chromium uses a lot of memory                   | VPS with at least 4 GB of RAM and configurable concurrency.                                                                                                                                         |

**Dependencies:** ARCA (external service with no API for "Mis Comprobantes"), DonWeb Cloud Server, two domains with DNS pointing to the server.
