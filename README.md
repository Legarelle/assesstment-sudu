# SuDu AI Production Order Dashboard

A full-stack production-order dashboard built for the SuDu AI Full Stack Developer pre-task. It gives manufacturing managers one place to review work in progress, create orders, spot due-date risk, and move orders through completion.

**Assessment by:** Ammar Syahansyah · [amamrcastelo@gmail.com](mailto:ammarcastelo@gmail.com)<br>
**Live demo:** [assesstment-sudu.ammarcastelo.workers.dev](https://assesstment-sudu.ammarcastelo.workers.dev/)<br>
**Demo sign-in:** `manager` / `manager123`

> The sign-in is a shared demo account for assessment review only. Do not use these credentials or the example secrets for production.

## What the application does

The dashboard turns the basic production-order workflow into a clear, responsive interface:

- **Review the production queue:** see order ID, product, quantity and unit, status, due date, and a transparent priority score. The info icon beside the Priority header explains how the score is calculated.
- **Sort and filter the queue:** click any table header to sort ascending, then descending. The Sort & filter panel adds column sorting plus filters for product name, status, quantity limit with selectable units, and minimum priority score; active filters appear as removable chips.
- **See what needs attention:** summary cards show overdue and upcoming orders and provide quick filters.
- **Create orders:** enter a product, quantity, unit, and due date. Client-side feedback helps, while the API validates every request before it is saved.
- **Track work by shift:** log quantity increments while an order is In Progress, review its dated production timeline, and see completed and remaining totals. An order cannot be completed until its full quantity is recorded.
- **Advance work safely:** move orders from Pending to In Progress, then to Completed. Completion requires confirmation; invalid transitions are rejected by the backend.
- **Keep a record:** dropped orders move to a separate, paginated history view rather than disappearing.
- **Attach reference documents:** add a PDF or image to an order from the create form or by clicking the paperclip icon beside any order. Orders with a document show a highlighted icon that opens an image or PDF preview popup, where the file can be replaced or removed.
- **Use the interface on any screen:** desktop uses a table, while narrow screens use order cards. Keyboard navigation, focus handling, labels, live announcements, and reduced-motion support are included.
- **Reduce manual entry (optional):** upload a PDF or image to prefill the order form with Gemini-extracted details. A person reviews and submits each order; extraction never creates orders by itself. Every order created from the extracted list is automatically linked to the uploaded document, even when one document contains several orders.
- **Sign in (optional):** JWT login, account registration, and configurable Google/GitHub OAuth are available. Provider credentials are required for social sign-in.

The priority score is a deterministic heuristic based on order quantity and due-date proximity. It is not an AI prediction and does not account for materials, capacity, or customer importance.

### Screenshots

| Production dashboard                                            | Mobile dashboard                                           |
| --------------------------------------------------------------- | ---------------------------------------------------------- |
| ![Production dashboard showing shift progress and its timeline](docs/screenshots/dashboard-desktop.png) | ![Mobile dashboard](docs/screenshots/dashboard-mobile.png) |

| Sign-in                                       | Create-order dialog                                              |
| --------------------------------------------- | ---------------------------------------------------------------- |
| ![Sign-in screen](docs/screenshots/login.png) | ![Create-order dialog](docs/screenshots/create-order-dialog.png) |

More captured states are available in [`docs/screenshots/`](docs/screenshots/). Accessibility and visual verification reports are in [`docs/`](docs/).

## Technology and implementation

| Area          | Choice                            | Why                                                                                |
| ------------- | --------------------------------- | ---------------------------------------------------------------------------------- |
| Frontend      | Vue 3, TypeScript, Vite           | A typed single-page interface with a fast local development loop.                  |
| State and API | Pinia, typed API client           | Keeps server-backed order and authentication state in focused stores.              |
| Backend       | Node.js, Express 5, TypeScript    | A small REST API with explicit routing and testable application setup.             |
| Validation    | Zod + SQLite constraints          | Returns useful field errors and backs application rules with database constraints. |
| Persistence   | SQLite via `better-sqlite3`       | A simple, durable database for a prototype; the repository isolates SQL access.    |
| Tests         | Vitest, Supertest, Vue Test Utils | Exercises backend rules/API behavior and frontend components/stores.               |

### Architecture

```text
Vue components
      │ user actions / rendered state
      ▼
Pinia stores ── typed API client ── HTTP/JSON ── Express routes
                                                │
                                      controller → service
                                                │
                                       repository (SQL)
                                                │
                                         SQLite database
```

The backend separates HTTP handling, business rules, and persistence. The service validates order transitions and uses the repository for database operations. The repository uses parameterized SQL; order creation and ID allocation run in a transaction. The Express app is created separately from the server listener so tests can inject a temporary database, clock, and logger.

## Run locally

### Requirements

- Node.js 22 or newer (the repository `.nvmrc` selects Node 24).
- npm.

### Start the application

From the repository root:

```powershell
npm install
Copy-Item .env.example .env
npm run seed
npm run dev
```

Open the frontend at <http://localhost:5173>. The API runs at <http://localhost:3001>; in development, Vite proxies `/api` requests to it. The example environment enables the demo account. If you skip copying `.env.example`, authentication is disabled by default.

The seed command adds five generic sample orders when the orders table is empty and skips an already-populated table. To replace the existing orders with the five samples:

```powershell
npm run seed:reset
```

This reset replaces **orders only**; it does not delete registered user accounts.

### Useful commands

```powershell
npm run test            # run backend and frontend test suites
npm run test:backend
npm run test:frontend
npm run typecheck       # TypeScript and Vue type checks
npm run lint            # ESLint and Prettier checks
npm run build           # build both workspaces
npm run migrate         # apply SQLite migrations
npm run hash-password -- "your-password"
```

### Configuration

Copy `.env.example` to `.env` for local development. Keep real credentials in environment variables; never commit `.env`.

| Variable(s)                                         | Purpose                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------- |
| `PORT`, `HOST`                                      | Backend listen address (defaults to port `3001`).                               |
| `DATABASE_PATH`                                     | SQLite file path (defaults to `data/orders.db`).                                |
| `CORS_ORIGIN`                                       | Allowed frontend origin(s).                                                     |
| `AUTH_USERNAME`, `AUTH_PASSWORD_HASH`, `JWT_SECRET` | Enable demo/configured JWT authentication. All three are required together.     |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`          | Enable Google OAuth.                                                            |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`          | Enable GitHub OAuth.                                                            |
| `OAUTH_CALLBACK_BASE_URL`, `FRONTEND_URL`           | OAuth callback and post-login redirect base URLs.                               |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                    | Enable optional document extraction (default model: `gemini-3.5-flash-lite`).   |
| `DOCUMENT_UPLOAD_MAX_BYTES`                         | Upload limit for document extraction and order attachments (10 MiB by default). |
| `VITE_API_BASE_URL`                                 | Optional API base URL for a separately deployed frontend.                       |

OAuth requires a configured JWT secret and registered callback URLs. Without provider credentials, the social sign-in buttons report that the provider is unavailable. Gemini extraction is disabled when `GEMINI_API_KEY` is unset.

## API overview

When authentication is configured, order endpoints require a Bearer token. Requests and responses use JSON except for raw PDF/image uploads to the extraction and attachment endpoints.

| Method   | Endpoint                             | Purpose                                               |
| -------- | ------------------------------------ | ----------------------------------------------------- |
| `GET`    | `/api/health`                        | Health check.                                         |
| `POST`   | `/api/auth/login`                    | Sign in with the demo username or a registered email. |
| `POST`   | `/api/auth/register`                 | Create an account and sign in.                        |
| `GET`    | `/api/auth/oauth/providers`          | Report configured OAuth providers.                    |
| `GET`    | `/api/auth/oauth/:provider`          | Start Google or GitHub sign-in.                       |
| `GET`    | `/api/auth/oauth/:provider/callback` | Handle the OAuth callback.                            |
| `GET`    | `/api/orders`                        | List active orders.                                   |
| `GET`    | `/api/orders/history`                | List dropped orders for the history view.             |
| `POST`   | `/api/orders`                        | Create a Pending order.                               |
| `POST`   | `/api/orders/:id/progress`           | Record an In Progress quantity increment.             |
| `PATCH`  | `/api/orders/:id`                    | Advance an order's status.                            |
| `POST`   | `/api/orders/:id/drop`               | Move an order to history.                             |
| `POST`   | `/api/orders/extract`                | Extract order details from an uploaded document.      |
| `POST`   | `/api/orders/:id/attachment`         | Attach or replace an order's PDF/image (raw body).    |
| `GET`    | `/api/orders/:id/attachment`         | Open or download an order's attached document.        |
| `DELETE` | `/api/orders/:id/attachment`         | Remove an order's attached document.                  |

The API validates positive integer quantities, supported units, real calendar dates, progress increments that do not exceed the remaining quantity, and allowed status transitions. Orders can only move to Completed when no quantity remains. Errors use a consistent JSON shape with an error code and, for validation failures, field-level details.

Order attachments accept `application/pdf`, `image/png`, `image/jpeg`, and `image/webp` up to `DOCUMENT_UPLOAD_MAX_BYTES`. Upload raw file bytes with the document's `Content-Type` and an optional `fileName` query parameter; the response returns the updated order with its attachment metadata. Dropped orders keep their document viewable but reject attachment changes.

## Testing approach

The backend uses Vitest and Supertest against the real Express app with in-memory or temporary SQLite databases. Tests cover order creation and validation, status transitions, persistence, authentication, registration, OAuth behavior, document extraction, order attachments, and date/priority rules. External OAuth/Gemini calls are mocked in automated tests.

The frontend uses Vitest, Vue Test Utils, Pinia, and jsdom to test components, stores, form behavior, validation, sorting and filtering, accessibility-related states, and utility functions. Accessibility and responsive checks were also run in a browser; the reports are saved under `docs/`. Browser end-to-end checks are not part of `npm test`.

Run the suites with `npm test`.

## Development path and reasoning

I chose an incremental path rather than starting with every feature at once. The core order workflow had to be trustworthy first, and each new layer was added on top of something already tested and understood.

### Core workflow before automation

The first slice was the smallest end-to-end flow a plant manager could rely on: create an order, validate it on the server, move it through **Pending → In Progress → Completed**, and keep the record. This kept the backend authoritative for rules and gave later features a stable data model to build on. Authentication, OAuth, and the Cloudflare Workers/D1 deployment path followed as optional layers rather than prerequisites.

### Automated order generation: assist, do not auto-create

I added Gemini document extraction as an optional assistant instead of a fully automatic order generator. OCR and AI extraction can misread digits, units, or dates, and a wrong quantity or due date is costly on the shop floor, so the extracted values only prefill the form and a person reviews every order before it is saved. The same backend validation still applies to both manual and extracted orders, so AI output cannot bypass the rules.

When one document contains several orders, the extracted list lets the manager review, edit, skip, or create entries individually; one bad line item cannot block the rest. Every order created from that document is automatically linked to the uploaded file, which preserves provenance without asking the user to upload the same PDF or image repeatedly. Keeping extraction optional also means the app works normally without a Gemini key, with clear messages when the service is unavailable or misconfigured.

### Product orders linked to images and documents

Once orders could be created quickly, the missing context was the source document. I chose to store reference images or PDFs directly against the product order — added from the create form, the order row, or automatically from an AI import — instead of relying on shared folders or external URLs. This keeps the drawing, spec, or photo attached to the order, avoids broken links, and lets a manager open it from the paperclip icon in a preview popup.

The file is validated (PDF, PNG, JPG, or WebP, within the upload limit) and stored in chunks in the database so the same implementation works with local SQLite and Cloudflare D1 without adding another storage service. Documents are served through authenticated endpoints, can be replaced or removed while an order is active, and stay viewable (but read-only) after an order is dropped.

### Quantity, priority, status, history, activity, and updates

I treated each of these as an explicit rule rather than an implicit side effect:

- **Quantity and unit:** quantity is a validated positive whole number and the unit comes from a controlled list. Keeping them separate and structured makes comparisons, filters such as quantity ≤ 100 with units, and priority calculations reliable.
- **Priority:** the score is a transparent deterministic heuristic — 70% due-date urgency plus 30% quantity, scaled 0–100 — because there is no labeled historical dataset yet and managers need to understand why an order appears first. Completed orders have no score, and the formula is explained beside the Priority header so the number never looks like a black-box AI prediction. Sorting and filtering by minimum score (for example 50 and up) turn it into a practical triage tool.
- **Status:** transitions follow a strict server-enforced state machine. Completion asks for confirmation, invalid transitions are rejected, and the backend never lets the UI skip a step. This keeps summary counts and completed work accurate.
- **History:** dropping an order moves it to a separate, paginated history view instead of deleting it. A deleted order cannot be audited; a dropped order leaves the active queue but keeps its record, who dropped it, and its attached document.
- **Activity and updates:** creation, start, completion, and drop record the acting user and timestamp, so responsibility is visible in the Activity column and history without a separate audit log. Order identity, product, quantity, and due date stay immutable after creation to keep records stable, while status changes and attachment replacements/removals are explicit, server-validated updates; an attachment upload failure after order creation is reported without losing the created order.

### Queue controls and explainability last

Sorting, filtering, and visual refinement came last because they are most useful once the data model and workflows are stable. Clicking any table header follows the familiar spreadsheet model and toggles ascending/descending. The Sort & filter panel supports combined questions a manager actually asks — product contains “Replacement Parts”, quantity ≤ 100 in selected units such as sets or boxes, status Pending, and priority score 50 or higher — without cluttering the default view. Active filters stay visible as removable chips so rows never seem to disappear without explanation, and summary cards remain quick views whose counts reflect all loaded orders.

The standalone priority explainer box was replaced by an info icon beside the Priority header (and on mobile cards) so the explanation is one hover, focus, or tap away without taking vertical space from the queue. Responsive order cards reuse the same sort and filter controls, keeping desktop and mobile behavior consistent.

These choices favor explicit rules, visible reasoning, and reversible actions over hidden automation. The scalability section below describes how the prototype boundaries can be replaced later without changing the manager’s workflow.

## Scalability and next steps

This is a functional prototype, not a production-scale MES. The current repository/service separation provides a seam for future growth, but SQLite, global order access, and in-process rate limiting are intentionally simple.

For a larger deployment, I would:

1. Move persistence to managed PostgreSQL, add deployment-ready migrations, backups, and monitoring.
2. Add cursor pagination and server-side filtering/sorting before the order volume grows; consider table virtualization in the frontend.
3. Use a shared rate-limit/session store such as Redis when running multiple API instances behind a load balancer.
4. Add optimistic concurrency/version fields and an order status audit trail.
5. Add caching or conditional requests for frequently-read summaries, invalidated on writes.
6. If order management needs independent scaling, extract it as a service that owns its data and publishes `OrderCreated` and `OrderStatusChanged` events through a broker. Use an outbox pattern, an API gateway, and contract tests to make integrations reliable.
7. Introduce roles, per-user or per-tenant data access, and an established identity provider before exposing registration or OAuth broadly.
8. Move order attachments from database-backed chunks to object storage with signed URLs when file sizes or traffic outgrow the prototype.

These are proposed improvements, not features currently implemented.

## Assumptions and limitations

- The prototype has one shared manager role. Registered and OAuth users can currently see and change the same global orders.
- Registration is open to users who can reach the API. There is no email verification, password recovery, account deletion, or role management.
- OAuth is implemented but requires provider credentials for a live round trip. Automated tests use mocked provider requests.
- Document extraction requires a Gemini API key. Uploaded files are sent to Google for extraction and must be reviewed before order creation. Extraction itself does not save a file, but every order created from an extracted document is linked to that file automatically.
- Order attachments are limited to PDF, PNG, JPG, and WebP up to `DOCUMENT_UPLOAD_MAX_BYTES` (10 MiB by default). Each order stores its own copy of the document, including when one AI-imported file is linked to several orders.
- Order fields cannot be edited after creation, but active orders can have a reference document attached, replaced, or removed. Dropped orders keep their attached document viewable but are read-only. Invalid status transitions are rejected.
- The priority score is a heuristic, not machine learning or an AI recommendation.
- The prototype does not implement real-time synchronization, server-side pagination/search, or per-user data isolation.
- SQLite is intended for local/demo persistence and is not suitable for multi-instance production hosting on an ephemeral filesystem.

## How this supports SuDu AI's goal

Manufacturing teams often spend routine time copying order details between spreadsheets, checking status manually, and noticing due-date risk late. This dashboard centralizes those details, validates them at entry, and makes status and deadline risk visible in one place. It is a small step toward SuDu AI's goal of automating routine operations: structured order data can later support scheduling, alerts, and inventory workflows. The prototype does not claim to automate 80% of operations today; it provides a foundation for those future automations while keeping the current priority heuristic understandable to managers.

## AI Usage Log

AI was used during implementation and documentation. The entries below preserve the original prompts where available and summarize the relevant output rather than reproducing long assistant responses. Local machine paths from attached-file prompts are omitted from this public log.

<details>
<summary>1. Initial full-stack implementation</summary>

**Prompt (verbatim, with the local task-file path omitted):**

```text
Build the complete Production Order Dashboard by following AI_BUILD_GUIDELINE.md
(attached / in the repo root) exactly. Read the whole file before writing code.

Rules:
1. Implement everything marked Required: Vue 3 + Pinia frontend, Express +
   TypeScript API, SQLite persistence, backend tests, and the full README.
2. Work in the order from Section 20: backend and tests first, then list view,
   create form, status action, accessibility and responsive pass, visual
   polish, documentation, and optional features last.
3. Follow the API contract, error format, and transition rules in Sections 7 and 8
   exactly. The backend is authoritative for validation.
4. After each step, run the tests, linter, and type checker, and fix any
   failures. Don't weaken tests to make them pass.
5. Start both apps and verify the real behavior: create an order, advance it,
   restart the server, and confirm the data persists.
6. Don't invent test results, screenshots, metrics, or deployment status.
   If something wasn't run or isn't finished, say so.
7. Implement optional features (priority score, JWT auth, component test) only
   if they are complete and tested.
8. At the end, give me: the file tree, the commands to run the app and the
   tests, the actual test output, a list of assumptions you made, and anything
   unfinished.
```

**Relevant output:** Implemented the Vue/Pinia frontend, Express/TypeScript API, SQLite persistence, tests, validation, authentication, priority heuristic, and documentation. Follow-up fixes addressed type, responsive-layout, login-state, and dialog-focus issues found during testing.

**How it was used:** Used as the implementation plan and acceptance criteria; test and verification claims were documented separately from features that were not completed.

</details>

<details>
<summary>2. Continuation of the implementation</summary>

**Exact prompt:**

```text
continue from the next step in Section 20.
```

**Relevant output:** Continued the frontend implementation, testing, accessibility and responsive checks, priority feature, screenshots, and documentation.

**How it was used:** Continued the work against the original implementation plan.

</details>

<details>
<summary>3. Login page reference and design iterations</summary>

**Prompts (verbatim where available):**

```text
https://github.com/Legarelle/LoginPage USE LOGIN PAGE FROM THIS REPO
THIS IS THE CODE https://signinmockup.web.app/ THIS IS THE WEBSITE
```

```text
/impeccable generate me 5 design style for my website each complete opposite styling of each other but i still want the login page to stay the same  but instead of demo access add a github and google login button i will insert the api keys later so remove the demo access button and put the right term for login using those . on the login page for the style you only can tweak the colour following the design style for each . add a temporary button floating on all pages so that i can see the design implementation live and change it live
```

```text
1.ok i would like to use shop floor style i will tweak it later just remove all the temp stuff .
2. i would like the sign in with google or github to be shown only when use click a button that will use the animation that i created now it dont use that
```

**Relevant output:** Adapted the supplied login reference, then settled on the single Shop Floor design. Removed temporary theme-preview tooling and retained the sliding sign-in/social panels. Google and GitHub OAuth were implemented as optional server-side flows; credentials remain environment-configured.

**How it was used:** The chosen style and interaction informed the current design. Browser and accessibility checks found and helped correct focus, contrast, responsive, and panel-state issues.

</details>

<details>
<summary>4. Registration feature</summary>

**Exact prompt:**

```text
add a register function refer to https://signinmockup.web.app/
```

**Relevant output:** Added account registration with server validation, bcrypt password hashing, persistent SQLite user records, duplicate-email handling, immediate sign-in, and matching UI states/tests.

**How it was used:** The registration form followed the reference layout, while unsupported mockup controls such as password recovery and terms acceptance were omitted and documented as limitations.

</details>

<details>
<summary>5. Generic demo-order refresh</summary>

**Exact prompt:**

```text
delete the current backend data and add new generic one i want around 4/5 orders
```

**Relevant output:** Replaced the development database's existing orders with five generic seed orders and updated the seed documentation. The reset operation removes orders only; registered accounts are preserved.

**How it was used:** Updated `DEMO_ORDERS` and ran the repository's reset-seed command against the local development database.

</details>

<details>
<summary>6. Repository maintenance</summary>

**Prompts:**

```text
remove all the current commit in git and let me do it myself or if you can do it i want you to remove the copilot coauthor
```

```text
commit this new staged changes still no co author
```

**Relevant output:** Removed the co-author trailer from the existing commit and created the requested seed-data commit without adding a co-author trailer. No application behavior was changed by these Git operations.

**How it was used:** Applied only to local Git history and commit metadata.

</details>

<details>
<summary>7. Assessment-focused README revision</summary>

**Prompt:**

```text
redo the readme.md this is a assesstment i want you to highlight the feature / how i build it / and information use this
```

The prompt included the assessment brief. **Relevant output:** Reorganized this README around the implemented features, technical decisions, setup, architecture, tests, scalability, limitations, business alignment, and AI usage.

**How it was used:** Used the supplied assessment criteria as the documentation outline and checked feature claims against the repository.

</details>

<details>
<summary>8. Order document attachments and preview</summary>

**Prompt (verbatim, with the local attachment path omitted):**

```text
i want to add a input box that can update image or pdf or something that will user can refer to so if the order has image there will be an icon beside the order it when user click it will display the image, pdf popup . also when use use the ai document function it will automatically linked the document to the order even if theres multiple order
```

**Relevant output:** Added an optional reference-document input to the create-order form, upload/replace/remove attachment endpoints with SQLite and D1 migrations, a paperclip icon beside orders that opens an image/PDF preview popup, and automatic linking of an AI-imported document to every order created from that document.

**How it was used:** Implemented end to end with backend API tests, frontend component/store tests, and updated documentation. Attachments are stored in the database and served through authenticated endpoints.

</details>

<details>
<summary>9. Priority tooltip, sortable headers, and advanced filters</summary>

**Prompt (verbatim):**

```text
i want to remove this box entirely and palace the [info icon] i icon beside the priority table header so when the user hover it it display the message. the message must also be displayed in a theme similar to everything else and also i want a more advanced sorting function like when i click due date table header it will sort the date up and clicked again down , do the same for every table header i want the sort by to have advance function so iif i want to sort only replacement parts i can sort only quantitify that is 100 or less sets or pcs or boxes sort by status completed pending inprogress soft by priority score more advance will be priority score 50 and up only and collabrate with /impeccable for ui
```

**Relevant output:** Removed the standalone “How priority is scored” box, moved its explanation into a themed hover/focus tooltip beside the Priority column header, made every data column header toggle ascending/descending sort, and replaced the simple sort dropdown with a responsive Sort & filter panel supporting product, status, quantity condition with unit chips, and minimum priority score filters plus removable active-filter chips.

**How it was used:** Implemented with the Impeccable design guidance on the existing Shop Floor design tokens, covered by new utility, store, component, and App integration tests, and verified in the browser at desktop and mobile widths.

</details>

<details>
<summary>10. Development-path rationale and cleanup</summary>

**Exact prompt:**

```text
remove all the impeccable created file (helper) not the code itself and commit but without co author and in readme i want to mention why i choose specific path of developing i will mention and you can come up with reasoning automated order generate product order linking image quantity change prority status history activity update
```

**Relevant output:** Checked the repository for Impeccable helper artifacts (`.agents`, `PRODUCT.md`, `DESIGN.md`, generated scripts); none were present in the project, so no code was removed. Added the “Development path and reasoning” section above explaining the incremental choices behind automated extraction, linked order documents, quantity/priority/status/history/activity/attachment updates, and queue controls, then committed the work without a co-author trailer.

**How it was used:** The rationale section documents the decision path for assessment review; repository cleanup and Git operations changed no application behavior beyond the documentation.

</details>

### Other tools

The implementation used browser-based checks and automated tests. No Gemini, Google OAuth, or GitHub OAuth credentials are included in this repository; provider behavior is tested with mocks. AI-generated code and documentation were reviewed and corrected during implementation rather than treated as verified by default.

## Project structure

```text
backend/
  src/
    db/                 SQLite connection, schema, migrations, seed
    modules/
      auth/             login, registration, OAuth
      orders/           API, services, repositories, extraction, attachments, priority
    middleware/         request handling, rate limits, errors
  tests/                backend unit and API integration tests
frontend/
  src/
    api/                typed API clients
    components/         dashboard, forms, login, order history
    stores/             Pinia auth and order state
    utils/              date, priority, filtering, and transitions
docs/
  screenshots/          captured UI states
  *-report.json         accessibility and verification reports
```
