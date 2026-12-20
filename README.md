# SuDu AI Production Order Dashboard

A full-stack production-order dashboard built for the SuDu AI Full Stack Developer pre-task. It gives manufacturing managers one place to review work in progress, create orders, spot due-date risk, and move orders through completion.

**Assessment by:** Ammar Syahansyah · [amamrcastelo@gmail.com](mailto:ammarcastelo@gmail.com)<br>
**Deployment:** [Deploy your own instance to Cloudflare Workers](docs/cloudflare-deploy.md)<br>
**Demo sign-in:** `manager` / `manager123`

> The sign-in is a shared demo account for assessment review only. Do not use these credentials or the example secrets for production.

## What the application does

The dashboard turns the basic production-order workflow into a clear, responsive interface:

- **Review the production queue:** see order ID, product, quantity and unit, status, due date, and a transparent priority score.
- **See what needs attention:** summary cards show overdue and upcoming orders and provide quick filters. Managers can also sort by priority.
- **Create orders:** enter a product, quantity, unit, and due date. Client-side feedback helps, while the API validates every request before it is saved.
- **Advance work safely:** move orders from Pending to In Progress, then to Completed. Completion requires confirmation; invalid transitions are rejected by the backend.
- **Keep a record:** dropped orders move to a separate, paginated history view rather than disappearing.
- **Use the interface on any screen:** desktop uses a table, while narrow screens use order cards. Keyboard navigation, focus handling, labels, live announcements, and reduced-motion support are included.
- **Reduce manual entry (optional):** upload a PDF or image to prefill the order form with Gemini-extracted details. A person reviews and submits each order; extraction never creates orders by itself.
- **Sign in (optional):** JWT login, account registration, and configurable Google/GitHub OAuth are available. Provider credentials are required for social sign-in.

The priority score is a deterministic heuristic based on order quantity and due-date proximity. It is not an AI prediction and does not account for materials, capacity, or customer importance.

### Screenshots

| Production dashboard                                            | Mobile dashboard                                           |
| --------------------------------------------------------------- | ---------------------------------------------------------- |
| ![Production dashboard](docs/screenshots/dashboard-desktop.png) | ![Mobile dashboard](docs/screenshots/dashboard-mobile.png) |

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

| Variable(s)                                         | Purpose                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| `PORT`, `HOST`                                      | Backend listen address (defaults to port `3001`).                             |
| `DATABASE_PATH`                                     | SQLite file path (defaults to `data/orders.db`).                              |
| `CORS_ORIGIN`                                       | Allowed frontend origin(s).                                                   |
| `AUTH_USERNAME`, `AUTH_PASSWORD_HASH`, `JWT_SECRET` | Enable demo/configured JWT authentication. All three are required together.   |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`          | Enable Google OAuth.                                                          |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`          | Enable GitHub OAuth.                                                          |
| `OAUTH_CALLBACK_BASE_URL`, `FRONTEND_URL`           | OAuth callback and post-login redirect base URLs.                             |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                    | Enable optional document extraction (default model: `gemini-3.5-flash-lite`). |
| `DOCUMENT_UPLOAD_MAX_BYTES`                         | Upload limit for document extraction (10 MiB by default).                     |
| `VITE_API_BASE_URL`                                 | Optional API base URL for a separately deployed frontend.                     |

OAuth requires a configured JWT secret and registered callback URLs. Without provider credentials, the social sign-in buttons report that the provider is unavailable. Gemini extraction is disabled when `GEMINI_API_KEY` is unset.

## API overview

When authentication is configured, order endpoints require a Bearer token. Requests and responses use JSON except for raw PDF/image uploads to the extraction endpoint.

| Method  | Endpoint                             | Purpose                                               |
| ------- | ------------------------------------ | ----------------------------------------------------- |
| `GET`   | `/api/health`                        | Health check.                                         |
| `POST`  | `/api/auth/login`                    | Sign in with the demo username or a registered email. |
| `POST`  | `/api/auth/register`                 | Create an account and sign in.                        |
| `GET`   | `/api/auth/oauth/providers`          | Report configured OAuth providers.                    |
| `GET`   | `/api/auth/oauth/:provider`          | Start Google or GitHub sign-in.                       |
| `GET`   | `/api/auth/oauth/:provider/callback` | Handle the OAuth callback.                            |
| `GET`   | `/api/orders`                        | List active orders.                                   |
| `GET`   | `/api/orders/history`                | List dropped orders for the history view.             |
| `POST`  | `/api/orders`                        | Create a Pending order.                               |
| `PATCH` | `/api/orders/:id`                    | Advance an order's status.                            |
| `POST`  | `/api/orders/:id/drop`               | Move an order to history.                             |
| `POST`  | `/api/orders/extract`                | Extract order details from an uploaded document.      |

The API validates positive integer quantities, supported units, real calendar dates, and allowed status transitions. Errors use a consistent JSON shape with an error code and, for validation failures, field-level details.

## Testing approach

The backend uses Vitest and Supertest against the real Express app with in-memory or temporary SQLite databases. Tests cover order creation and validation, status transitions, persistence, authentication, registration, OAuth behavior, document extraction, and date/priority rules. External OAuth/Gemini calls are mocked in automated tests.

The frontend uses Vitest, Vue Test Utils, Pinia, and jsdom to test components, stores, form behavior, validation, accessibility-related states, and utility functions. Accessibility and responsive checks were also run in a browser; the reports are saved under `docs/`. Browser end-to-end checks are not part of `npm test`.

Run the suites with `npm test`.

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

These are proposed improvements, not features currently implemented.

## Assumptions and limitations

- The prototype has one shared manager role. Registered and OAuth users can currently see and change the same global orders.
- Registration is open to users who can reach the API. There is no email verification, password recovery, account deletion, or role management.
- OAuth is implemented but requires provider credentials for a live round trip. Automated tests use mocked provider requests.
- Document extraction requires a Gemini API key. Uploaded files are sent to Google for extraction, are not stored by the application, and must be reviewed before order creation.
- Order dates are calendar dates. Past due dates are rejected by the API; the backend compares against its UTC calendar date.
- Orders cannot be edited after creation. Invalid status transitions are rejected. Dropped orders are retained in history.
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

### Other tools

The implementation used browser-based checks and automated tests. No Gemini, Google OAuth, or GitHub OAuth credentials are included in this repository; provider behavior is tested with mocks. AI-generated code and documentation were reviewed and corrected during implementation rather than treated as verified by default.

## Project structure

```text
backend/
  src/
    db/                 SQLite connection, schema, migrations, seed
    modules/
      auth/             login, registration, OAuth
      orders/           API, services, repositories, extraction, priority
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
