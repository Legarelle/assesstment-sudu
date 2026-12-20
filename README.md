# Production Order Dashboard

A manufacturing operations dashboard ("The Operations Control Room") for viewing, creating, and advancing production orders — built as the SuDu AI full-stack developer pre-task.

**Built by Muhammad Adil** · [adilm0616@gmail.com](mailto:adilm0616@gmail.com)

> **Live demo:** Not deployed. No hosting account or deployment credentials were available in the build environment, so the optional deployment item is unfinished and the URL from the guideline has **not** been claimed.

---

## Screenshots

All screenshots were captured from the running application (Vue dev server + Express API backed by SQLite, seeded with demo data) in the fixed **Shop Floor** style. Desktop captures are 1440×900 and narrow-screen captures are 390×844 at 2× device scale. The login screen keeps the sliding-card animation from the owner's LoginPage mockup restyled with the Shop Floor tokens: the **Create Account** button on the black toggle panel runs the slide animation to reveal the Create Account form (Username, Email, Password), while labelled Google and GitHub buttons sit directly on the sign-in and create-account panels (see [Assumptions and decisions](#assumptions-and-decisions)). Measurements are archived in [`docs/verification.json`](docs/verification.json), [`docs/axe-report.json`](docs/axe-report.json), and [`docs/contrast-report.json`](docs/contrast-report.json).

| Desktop dashboard (Shop Floor)                               | Narrow-screen dashboard (Shop Floor)                              |
| ------------------------------------------------------------ | ----------------------------------------------------------------- |
| ![Desktop dashboard](docs/screenshots/dashboard-desktop.png) | ![Narrow-screen dashboard](docs/screenshots/dashboard-mobile.png) |

| Login — Sign In (default)                         | Login — Create Account panel (after the slide animation)           |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| ![Login Sign In view](docs/screenshots/login.png) | ![Login Create Account panel](docs/screenshots/login-register.png) |

| Login — duplicate email error on Create Account                               | Login — Google button not configured yet                                                  |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![Login duplicate email error](docs/screenshots/login-register-duplicate.png) | ![Google sign-in not configured notice](docs/screenshots/login-social-not-configured.png) |

| Login — sign-in error                                    | Login — narrow screen, default                            |
| -------------------------------------------------------- | --------------------------------------------------------- |
| ![Login sign-in error](docs/screenshots/login-error.png) | ![Login narrow screen](docs/screenshots/login-mobile.png) |

| Login — narrow screen, Create Account panel                                       |
| --------------------------------------------------------------------------------- |
| ![Login narrow screen create account](docs/screenshots/login-register-mobile.png) |

| Create-order dialog                                              | Empty state                                      |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| ![Create-order dialog](docs/screenshots/create-order-dialog.png) | ![Empty state](docs/screenshots/empty-state.png) |

| Load error state                                      |
| ----------------------------------------------------- |
| ![Load error state](docs/screenshots/error-state.png) |

---

## Features

### Implemented and verified

- **Vue 3 + Pinia dashboard** with a desktop table and a purpose-built narrow-screen card layout (not a squeezed table).
- **Order list** showing order ID, product, quantity with its unit (for example `120 pcs` or `40 boxes`), status pill, due date with relative hint, heuristic priority score, and an action button.
- **Queue scanning** — the desktop table uses explicit column widths so product names wrap cleanly over two lines, compacts Activity to the latest event, shows priority as `NN/100`, and keeps one primary next-step action while demoting **Drop to history** to a tertiary text action. Mobile cards use title-case body typography for product names and the same action hierarchy. A **How priority is scored** disclosure near the queue explains the 70/30 heuristic and **Not AI** rule.
- **Summary strip** derived honestly from the loaded orders, ordered risk-first — Overdue, Due within 7 days, Pending, In Progress, Completed, Total — with nonzero risk emphasized in warning/danger colors, zero risk quieted, and clickable cards that quick-filter the queue (click again to clear). On narrow screens the cards become a compact horizontal scroll strip.
- **Order history** collapsed by default behind its summary row (`N orders dropped` · **Show history**), with formatted due dates matching the active queue, 8 dropped orders per page plus **Show more**, and the consequence note shown when expanded.
- **Create-order dialog** with a unit selector (`pcs`, `boxes`, `packs`, `pallets`, `sets`, `pairs`, `kg`, `g`, `L`, `mL`, `m`, `cm`, `rolls`, `sheets`, `bags`, `drums`), client-side convenience validation, backend-authoritative validation mapped back to the matching fields, focus management, a discard confirmation for dirty drafts, `Esc` to close, and a real focus trap. Manual fields come first; document import is a secondary collapsed disclosure below them.
- **AI document fill (Google Gemini, optional)** — expand **Import from a document** in the Create Order dialog, then choose a PDF, PNG, JPG, or WebP and a server-side Gemini call (`gemini-3.5-flash-lite` by default) extracts **one or more orders** from the document. If the PDF contains 2–3 orders, all are listed in the dialog, the first is loaded into the form, and after each **Create order** click the next extracted order loads automatically (the manager can also select, skip, or remove extracted orders, or clear the extracted list while keeping the form values). It **never creates orders automatically**. Uploads go to the auth-protected, rate-limited `POST /api/orders/extract` endpoint (10 MiB limit by default), are not stored in the order database, and are sent to Google Gemini only for extraction. `GEMINI_API_KEY` stays on the server; when it is not configured, the dialog explains that extraction is unavailable.
- **Keyboard shortcut** — press `N` outside an editable field to open the Create Order dialog; the header button shows the shortcut keycap on desktop and sets `aria-keyshortcuts="N"`.
- **Responsive shell** — compact mobile header (description hidden, tighter padding, inline user/logout and Create order), horizontal summary strip, and first order action visible within a 390×844 viewport.
- **Status actions** with server-confirmed updates, in-flight blocking (`disabled` + `aria-busy`), and clear error reporting:
  - `Pending` → `In Progress` (required)
  - `In Progress` → `Completed` (implemented, tested, and documented; asks for confirmation first because completion is irreversible)
  - All other transitions return `409 INVALID_TRANSITION` and the UI offers no misleading action.
- **Optional priority score (heuristic)** — deterministic, rule-based score shown as "Priority score (heuristic)" and sortable without changing the default due-date ordering.
- **Optional JWT authentication** — `POST /api/auth/login` accepts the environment demo username or a registered account's email, bcrypt-hashed credentials, short-lived signed JWT, protected `/api/orders` routes, public `/api/health`, login and registration rate limiting, a session token persisted in `sessionStorage` across page refreshes, logout control, and automatic handling of `401`/session expiry.
- **Account registration (`POST /api/auth/register`)** — users create a persistent account with **Name**, **Email**, and **Password** (bcrypt hash, SQLite `users` table, case-insensitive unique email). Registration validates every field server-side (name 1–80 chars, valid email ≤ 254 chars, password 8–72 chars / ≤ 72 bytes), strips unknown fields, rate-limits attempts (default 5 per 15 minutes per IP), returns `409 EMAIL_TAKEN` for duplicates, and on success issues the same app JWT as login so the new user enters the dashboard immediately. The login form now accepts **Username or email**, so registered users sign in with their email while the demo `manager` account keeps working.
- **Shop Floor design style (fixed)** — neo-brutalist safety-yellow halftone page, white surfaces with 2px black outlines, hard offset shadows, 0px radii, Anton display headings, Work Sans body, JetBrains Mono for order IDs and data, and a signal-orange accent with restrained green success states. Every visual value lives in the semantic custom properties in `frontend/src/styles/tokens.css` (`:root`), so the look can be tweaked in one place. The temporary five-theme preview (floating switcher, theme store, `data-theme`, `localStorage` theme, pre-paint script, other four themes, and their unused font packages) was removed at the owner's request.
- **Shop Floor login screen (slide animation preserved)** — the sign-in/create-account card now uses the same Shop Floor language as the dashboard: safety-yellow halftone background, square white card with 2px black outline and hard offset shadow, Anton headings, Work Sans body, square yellow fields with password show/hide toggles, orange primary submit, and a black dot-grid toggle panel. Only the mockup's sliding panel/toggle animation is kept (0.6s panels/toggle, 0.5s toggle container); the blurred blobs and Montserrat styling are gone. On desktop the **Create Account** button slides to the Create Account panel (Username, Email, Password), and **Sign In** on the moved panel slides back. Registration copy names email and shows visible rules before submission (username 3–30 chars with allowed characters, password 8–72 chars), wired to `aria-describedby`. Google/GitHub buttons show visible labels on wide screens ("Sign in with Google/GitHub") and compact visible provider labels on narrow screens, while keeping full accessible names. On narrow screens the toggle panel is hidden and the switch links remain. It renders as a full-screen page without the dashboard header/footer, is wired to the real `/api/auth/login` and `/api/auth/register`, and keeps "Remember me" and "Forgot your password?" absent because this app has no backend for them (the mockup's Terms & Conditions checkbox was also omitted — no terms document exists).
- **Optional Google and GitHub sign-in (OAuth 2.0 authorization code)** — `GET /api/auth/oauth/providers` tells the login screen which providers are configured; `GET /api/auth/oauth/:provider` redirects to the provider with a signed 10-minute `state` JWT bound to the provider; the callback verifies it, exchanges the code, reads the profile, issues the app's normal JWT, and redirects to the frontend with the token in the URL fragment (`#oauth_token=…`), which the app consumes and strips immediately. Unconfigured providers, cancellations, state mismatches, and provider failures return to `/?oauth_error=<code>`; alerts give managers a recovery path ("Use your username and password instead, or contact your administrator") instead of exposing server environment instructions. Covered by backend tests with a mocked provider `fetch`; a live round-trip needs real provider credentials (not present in this environment).
- **SQLite persistence** with database constraints backing API validation, idempotent migration on startup, sequential human-readable IDs (`PO-0001`), persisted user accounts (`users` table), and a demo-only seed script.
- **Backend security and operational basics**: Helmet, restrictive CORS driven by env, JSON body size limit, rate limiting, central error handler that never leaks stack traces or SQL, structured JSON request logs with request IDs.
- **Loading skeletons, empty state, and error state** with retry for initial load and dismissible errors for failed updates.
- **Accessibility** work described in [Accessibility notes](#accessibility-notes) and checked with axe-core.
- **Tests**: 153 backend tests and 78 frontend tests (including the optional component test, AI document-extraction API/UI tests, multi-order queue and skip/remove tests, dirty-draft discard tests, completion-confirmation and loading-state tests, summary filter tests, collapsible history/pagination tests, shortcut tests, labelled social-button/login/register/slide tests, unit-selection API tests, registration/OAuth API tests, session-persistence/auth store tests, and redirect/utility tests).
- **Documentation**: this README, `.env.example`, screenshots of all current states, and archived verification reports (`docs/verification.json`, `docs/axe-report.json`, `docs/login-axe-report.json`, `docs/contrast-report.json`).

### Not implemented

- Pagination, filtering (`?status=`), search, editing of product/quantity/unit/due date, deletion, and status history/audit log.
- Real-time updates (the dashboard loads once on login; other managers' changes require a refresh, and stale actions surface a conflict error).
- Multiple users, roles, or permissions: registration creates real accounts, but every account has the same single manager role and sees all orders. Google and GitHub sign-in exist and are tested against a mocked provider, but they need the owner's OAuth client credentials to run live (no credentials were available here), and every social identity maps to that same manager role too. Email verification, password reset/change, account deletion, and the mockup's "Remember me" and "Forgot your password?" controls are not implemented.
- Frontend browser E2E tests wired into `npm test` (browser checks were run with a temporary script outside the repository; see [Testing strategy](#testing-strategy)).
- Deployment / live demo URL.

---

## Quick start

### Prerequisites

- **Node.js 22 or newer** (`engines.node >= 22`, `.nvmrc` pins `24`). Everything was installed, built, and tested on **Node v26.12.0 / npm 11.20.0** on Windows.
- npm (bundled with Node).
- `better-sqlite3` requires a prebuilt binary for your Node version; if one is unavailable, a native build toolchain (Python + C++ build tools) is needed.

### Commands

```bash
# 1. Install workspace dependencies
npm install

# 2. Create local environment variables (demo auth is enabled in the example)
cp .env.example .env            # Windows PowerShell: Copy-Item .env.example .env

# 3. Optional: seed 8 clearly-labeled demo orders into data/orders.db
npm run seed                    # idempotent; refuses to duplicate existing orders
npm run seed:reset              # replace all orders with a fresh demo set

# 4. Run API (http://localhost:3001) and frontend (http://localhost:5173) together
npm run dev
```

Open <http://localhost:5173>.

If `.env` is missing, the backend still starts with safe defaults (CORS `http://localhost:5173`, `data/orders.db`, **auth disabled** because no auth variables are configured). Copying `.env.example` enables the demo JWT authentication.

### Other root scripts

```bash
npm run test            # backend (153) + frontend (62)
npm run test:backend
npm run test:frontend
npm run typecheck       # tsc (backend) + vue-tsc (frontend)
npm run lint            # ESLint + Prettier check
npm run format          # Prettier write
npm run build           # backend tsc -> backend/dist, frontend vite -> frontend/dist
npm start               # run the compiled backend (after npm run build)
npm run migrate         # idempotent SQLite schema migration
npm run hash-password -- <password>   # generate a bcrypt hash for AUTH_PASSWORD_HASH
```

`npm run seed` forwards extra arguments, so `npm run seed -- --reset` also works. The compiled backend was verified with `PORT=3101 node backend/dist/src/server.js` (`/api/health`, login, and `/api/orders` all responded).

### Environment variables

Copy `.env.example` to `.env` in the repository root. Never commit a real `.env`.

| Variable                    | Default                                                   | Purpose                                                                                                              |
| --------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                  | `development`                                             | `test` disables rate limiting and silences logs in tests.                                                            |
| `HOST`                      | `0.0.0.0`                                                 | API bind address.                                                                                                    |
| `PORT`                      | `3001`                                                    | API port.                                                                                                            |
| `DATABASE_PATH`             | `data/orders.db`                                          | SQLite file path (relative paths resolve from repo root).                                                            |
| `CORS_ORIGIN`               | `http://localhost:5173`                                   | Comma-separated allowed browser origins (`*` allows any).                                                            |
| `JSON_BODY_LIMIT`           | `16kb`                                                    | Maximum JSON request body size.                                                                                      |
| `RATE_LIMIT_DISABLED`       | `false`                                                   | Set `true` to disable rate limiting locally.                                                                         |
| `RATE_LIMIT_WINDOW_MS`      | `900000`                                                  | Rate-limit window (15 minutes).                                                                                      |
| `RATE_LIMIT_MAX`            | `300`                                                     | Requests per window per IP for `/api`.                                                                               |
| `LOGIN_RATE_LIMIT_MAX`      | `10`                                                      | Login attempts per window per IP.                                                                                    |
| `REGISTER_RATE_LIMIT_MAX`   | `5`                                                       | Registration attempts per window per IP.                                                                             |
| `EXTRACT_RATE_LIMIT_MAX`    | `20`                                                      | AI document-extraction requests per window per IP.                                                                   |
| `AUTH_USERNAME`             | `manager` (in example)                                    | Demo account username.                                                                                               |
| `AUTH_PASSWORD_HASH`        | bcrypt hash of `manager123` (in example)                  | bcrypt hash of the demo password. **Demo only.**                                                                     |
| `JWT_SECRET`                | demo placeholder (in example)                             | HMAC secret for JWTs; must be at least 32 characters.                                                                |
| `JWT_TTL_SECONDS`           | `3600`                                                    | Token lifetime in seconds.                                                                                           |
| `BCRYPT_ROUNDS`             | `10`                                                      | bcrypt cost factor (4–15) used to hash passwords created through `POST /api/auth/register`.                          |
| `ALLOW_PRODUCTION_SEED`     | unset                                                     | Must be `true` to run the seed script with `NODE_ENV=production`.                                                    |
| `GOOGLE_CLIENT_ID`          | empty                                                     | Optional. Google OAuth client ID; both Google variables are needed to enable the Google button.                      |
| `GOOGLE_CLIENT_SECRET`      | empty                                                     | Optional. Google OAuth client secret.                                                                                |
| `GITHUB_CLIENT_ID`          | empty                                                     | Optional. GitHub OAuth app client ID; both GitHub variables are needed to enable the GitHub button.                  |
| `GITHUB_CLIENT_SECRET`      | empty                                                     | Optional. GitHub OAuth app client secret.                                                                            |
| `OAUTH_CALLBACK_BASE_URL`   | `http://localhost:$PORT`                                  | Public base URL of this API used to build the OAuth redirect URIs (no trailing slash).                               |
| `FRONTEND_URL`              | first non-`*` `CORS_ORIGIN`, else `http://localhost:5173` | Where the API redirects the browser after an OAuth callback.                                                         |
| `GEMINI_API_KEY`            | empty                                                     | Optional. Google Gemini API key; enables AI document fill in the Create Order dialog.                                |
| `GEMINI_MODEL`              | `gemini-3.5-flash-lite`                                   | Gemini model used for PDF/image field extraction.                                                                    |
| `DOCUMENT_UPLOAD_MAX_BYTES` | `10485760` (10 MiB)                                       | Maximum PDF/image upload size accepted by `POST /api/orders/extract`.                                                |
| `VITE_API_BASE_URL`         | empty                                                     | Optional frontend API base URL for production builds; in development Vite proxies `/api` to `http://localhost:3001`. |

Auth is **enabled only when all three of `AUTH_USERNAME`, `AUTH_PASSWORD_HASH`, and `JWT_SECRET` are set**. Setting only some of them fails fast at startup with a clear configuration error. When auth is enabled, `POST /api/auth/login`, `POST /api/auth/register`, and the OAuth endpoints are available; when auth is disabled (all three unset), those routes are not mounted and return `404 NOT_FOUND`, and `/api/orders` is open for local development.

**Social sign-in is optional and off by default.** It activates only when JWT auth is configured _and_ a provider has both a client ID and secret; setting only one half of a pair fails fast at startup, and setting a provider without the auth variables fails fast too. Register these authorized redirect URIs with each provider:

- Google: `{OAUTH_CALLBACK_BASE_URL}/api/auth/oauth/google/callback`
- GitHub: `{OAUTH_CALLBACK_BASE_URL}/api/auth/oauth/github/callback`

With the default `.env.example` (no provider keys), both login buttons remain visible and explain that the provider is not configured yet. Add the keys, restart the API, and the buttons redirect to the real provider sign-in pages.

**AI document fill is optional and off by default.** Add `GEMINI_API_KEY` to `.env` (create one at <https://aistudio.google.com/apikey>) and restart the API to enable it. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`; `DOCUMENT_UPLOAD_MAX_BYTES` defaults to 10 MiB. The upload button stays visible without a key and shows a clear configuration notice when used; uploaded PDFs/images are sent to Google Gemini for extraction and are not saved by this app.

---

## Demo credentials

When `.env` is copied from `.env.example`, the demo account is:

| Username  | Password     |
| --------- | ------------ |
| `manager` | `manager123` |

> **Demo-only credential.** The password hash in `.env.example` is the public bcrypt hash of `manager123`. This is a prototype shortcut for reviewers only. Production would use a real identity provider, per-user accounts, roles, refresh/rotation, HTTPS-only cookies or equivalent, and secrets managed outside source control.

You can also create an account from the login screen: click **Create Account** on the black toggle panel (or "Create an account" on narrow screens), fill in Username (visible 3–30 character guidance), Email, and Password (visible 8–72 character guidance), and submit. The account is stored in the SQLite `users` table with a bcrypt password hash, the new user is signed in immediately, and afterwards they sign in through the same form using their **username or email** in the "Username or email" field. The `manager` demo account keeps working alongside registered accounts. The mockup's Terms & Conditions checkbox is not shown because this project has no terms document.

Google and GitHub sign-in buttons sit directly on the main sign-in panel and on the Create Account panel. They show visible labels on wide screens ("Sign in with Google/GitHub") and compact visible provider labels on narrow screens, with full accessible names. There is no separate Social Sign In button or panel. Without provider credentials in `.env`, clicking either provider shows a `role="alert"` recovery message telling managers to use their username and password or contact their administrator; with credentials configured, it starts the OAuth flow and signs in the manager account with the same JWT the password form issues. The demo password form works as before, and the old Demo Access panel is gone.

---

## Tech choices and justification

- **Vue 3 + Vite + TypeScript + Pinia** — small, fast SPA with strong typing; Pinia keeps all order state and server-confirmed mutations in one testable store. Trade-off: no router or SSR, which is appropriate for a single dashboard view.
- **Express 5 + TypeScript (strict)** — minimal, widely understood REST layer; an app factory (`createApp`) accepts dependencies so tests inject a fresh database and a deterministic clock. Trade-off: Express has fewer built-in conventions than NestJS, so layering is kept explicit by convention.
- **SQLite via `better-sqlite3`** — synchronous, fast, zero-ops persistence for a prototype, with real constraints and transactions. Trade-off: single-writer and local file storage; not suitable for ephemeral or multi-instance hosting (see [Scalability and next steps](#scalability-and-next-steps)).
- **Zod** — schema validation with field-level issues that map cleanly into the shared error format. Business rules (past dates, transition rules) stay in the service layer; the database constraints back them up.
- **Vitest + Supertest** — fast API-level integration tests against the real Express app and a real in-memory/temporary SQLite database (no database mocks).
- **Vitest + Vue Test Utils + jsdom** — component and store tests for the order table, server-confirmed state updates, and pure date/priority/sorting helpers.
- **`helmet`, `cors`, `express-rate-limit`** — standard, well-supported security middleware.
- **`bcryptjs` + `jsonwebtoken`** — pure-JS bcrypt implementation (no native build) and standard JWT signing for the optional demo auth, OAuth, and registered accounts (`BCRYPT_ROUNDS` controls the cost factor for new hashes).
- **Self-hosted variable fonts via Fontsource** (`Anton` and `Work Sans Variable` for the Shop Floor display/body, and `JetBrains Mono Variable` for IDs, quantities, and codes) — no third-party network requests at runtime, consistent typography across platforms, with system fallbacks. The unused preview fonts (Space Grotesk, Inter, Archivo, Fredoka, Nunito) and the retired Montserrat login font were uninstalled.
- **Design tokens over runtime CSS-in-JS** — the Shop Floor style is defined once as semantic custom properties in `frontend/src/styles/tokens.css` (`:root`). Components only reference tokens, so palette, fonts, radii, shadows, border widths, and casing can be retuned in one file with no extra dependencies. The login slide animation is plain CSS (`0.6s ease-in-out` transforms, mirroring the owner's LoginPage mockup) driven by one `is-social` card class.
- **Server-driven OAuth 2.0 authorization code flow** — Google and GitHub both support the standard code flow; the backend uses Node's built-in `fetch`, signs its own short-lived `state` JWT with the existing `JWT_SECRET`, and issues the app's existing JWT, so no session store or OAuth library is added.
- **TypeScript is pinned to `~6.0.3`** in the workspaces because `typescript-eslint` 8.75 (used by ESLint) declares peer support `<6.1.0`; TypeScript 7 was released recently and is not yet covered by that peer range.

---

## Architecture overview

```text
┌─────────────────────────────┐        HTTP/JSON        ┌───────────────────────────────────────┐
│  Frontend (Vue 3 + Pinia)   │  ───────────────────▶   │  Backend (Express + TypeScript)       │
│  localhost:5173 / static    │  /api/orders, /api/auth │  localhost:3001                       │
│                             │                         │                                       │
│  App.vue / components       │                         │  routes → controller → service        │
│        │ props/events       │                         │                       │               │
│        ▼                    │                         │                       ▼               │
│  Pinia stores (orders, auth)│                         │  order.repository (parameterized SQL) │
│        │                    │                         │                       │               │
│        ▼                    │                         │                       ▼               │
│  api/orders.ts + client.ts  │                         │  SQLite file (data/orders.db)         │
└─────────────────────────────┘                         └───────────────────────────────────────┘
```

- **Backend layers:** `order.routes.ts` (routing only) → `order.controller.ts` (HTTP mapping) → `order.service.ts` (validation entry, business rules, transitions, past-date check) → `order.repository.ts` (all SQL; ID sequence + insert in one transaction; conditional status update). `order.schema.ts` holds validation schemas and shared types; `priority.ts` is a pure heuristic function. The auth slice mirrors this: `auth.routes.ts` → `auth.controller.ts` (Zod schemas for login and registration with friendly field messages) → `auth.service.ts` (environment demo account + registered users, bcrypt compare/hash, JWT sign/verify) → `user.repository.ts` (all `users` SQL; a unique-constraint race is mapped to `EMAIL_TAKEN`).
- **App factory:** `createApp({ db, config, clock, logger, oauthFetch? })` builds the Express app without listening; it also wires the user repository and clock into the auth service. Tests inject an in-memory or temporary SQLite database, a fixed clock, a silent logger, and (for OAuth) a fake provider `fetch`.
- **Central errors:** typed `AppError` subclasses are converted by one error handler into the single error shape; unexpected errors are logged and returned as `500 INTERNAL_ERROR` without stack traces or SQL.
- **Middleware decisions (one line each):**
  - `helmet()` — sets standard security headers on API responses.
  - `cors(...)` — only allows the comma-separated origins in `CORS_ORIGIN` (no `Access-Control-Allow-Origin` for others).
  - `express-rate-limit` — 300 requests / 15 min per IP across `/api`, plus 10 login attempts / 15 min and 5 registration attempts / 15 min (all configurable); 429 responses use the shared error shape.
  - `express.json({ limit: '16kb' })` — rejects oversized bodies before routing; malformed JSON becomes `400 BAD_REQUEST`.
  - Request logger — one JSON line per completed request with `requestId`, method, path, status, and duration; request bodies, credentials, and tokens are never logged.
- **Frontend data flow:** components receive props and emit intents; the Pinia `orders` store calls the typed API client; local order state changes only from server responses. The `auth` store keeps the JWT in memory (password login or email login, `register` which also stores the returned display name, or `completeOAuth(token)` after a social redirect). `register` maps `422` field details and `409 EMAIL_TAKEN` to per-field errors and returns a discriminated outcome; `LoginView.vue` renders the errors next to Name/Email/Password. A watcher in `App.vue` loads orders after login; a `401` moves the app to the login view. `App.vue` also reads `#oauth_token` / `?oauth_error` on mount and cleans the URL.
- **Styling:** the fixed Shop Floor style lives in `styles/tokens.css` (`:root`); every component style references tokens only. There is no theme store, switcher, `data-theme` attribute, or stored theme preference. `LoginView.vue` keeps the mockup's sliding-panel state (`is-register` / `is-social`), `inert` management, and CSS transitions between the password form, the Create Account form, and the social panel.
- **OAuth backend layers:** `oauth.routes.ts` → `oauth.controller.ts` (redirects and callback mapping) → `oauth.service.ts` (authorize URL, signed state, token exchange, profile normalisation, provider-specific details). `createApp({ ..., oauthFetch })` lets tests inject a fake provider `fetch`; the controller reuses `AuthService.issueToken()` so social and password logins produce identical JWTs.
- **Shared types:** `frontend/src/types/order.ts` mirrors the backend types (types only, no business rules). A shared package or generated types would be the next cleanup step.

---

## API reference

All endpoints live under `/api`, accept and return `application/json`, and use the shared error format. When auth is configured, all `/api/orders` routes require `Authorization: Bearer <token>`; `/api/health` remains public.

### `GET /api/health`

Public deployment check.

```json
{ "status": "ok" }
```

### `POST /api/auth/login` (only when auth is configured)

The `username` field accepts the configured demo username (`manager`) **or** a registered account's email (case-insensitive, trimmed).

Request:

```json
{ "username": "manager", "password": "manager123" }
```

Response `200 OK`:

```json
{
  "data": {
    "token": "<signed JWT>",
    "tokenType": "Bearer",
    "expiresIn": 3600
  }
}
```

Errors: `401 UNAUTHORIZED` with the generic message `Invalid username or password.` for wrong credentials or an unknown account, `422 VALIDATION_ERROR` for a missing/empty field, `429 RATE_LIMITED` when the login limiter is exceeded. Tokens issued to registered users carry their lowercased email in `sub` (the demo account uses `manager`; OAuth users use their provider email or `google:<sub>` / `github:<login>`).

### `POST /api/auth/register` (only when auth is configured)

Creates a persistent user account and signs it in with the same JWT shape as login. Unknown fields (for example `role`) are ignored.

Request:

```json
{ "name": "Jane Doe", "email": "jane.doe@example.com", "password": "strong-pass-123" }
```

Validation rules (authoritative on the server):

- `name`: string, trimmed, 1–80 characters.
- `email`: string, trimmed, lowercased, valid email format, at most 254 characters, unique across registered users (case-insensitive) and not equal to the configured demo username.
- `password`: string, 8–72 characters and at most 72 UTF-8 bytes (bcrypt limit). Stored only as a bcrypt hash using `BCRYPT_ROUNDS`.

Response `201 Created`:

```json
{
  "data": {
    "token": "<signed JWT>",
    "tokenType": "Bearer",
    "expiresIn": 3600,
    "user": { "name": "Jane Doe", "email": "jane.doe@example.com" }
  }
}
```

Errors: `409 EMAIL_TAKEN` (`An account with this email already exists.`), `422 VALIDATION_ERROR` with field-level `details` for `name`, `email`, and/or `password`, `400 BAD_REQUEST` for malformed JSON, `429 RATE_LIMITED` when the registration limiter (default 5 per 15 minutes per IP) is exceeded. The frontend maps field errors and `EMAIL_TAKEN` back onto the matching Create Account fields.

### OAuth sign-in (only when a provider is configured)

Three endpoints drive the Google and GitHub buttons. They exist even when auth is disabled (so the frontend can ask), but a provider only becomes usable when JWT auth is configured **and** that provider has both a client ID and secret.

#### `GET /api/auth/oauth/providers`

Public. Returns which providers are ready to use:

```json
{ "data": { "google": false, "github": false } }
```

#### `GET /api/auth/oauth/:provider`

`:provider` is `google` or `github`; any other value returns `404 NOT_FOUND` in the shared error shape.

- **Configured:** `302` to the provider's authorize URL with `client_id`, `redirect_uri` (`{OAUTH_CALLBACK_BASE_URL}/api/auth/oauth/:provider/callback`), `response_type=code`, `scope` (`openid email profile` for Google; `read:user user:email` for GitHub), and a signed `state` JWT (10-minute expiry, audience `sudu-oauth-state`, bound to the provider).
- **Not configured:** `302` to `{FRONTEND_URL}/?oauth_error=<provider>_unavailable`.

#### `GET /api/auth/oauth/:provider/callback`

Handles the provider redirect:

- Missing/invalid/mismatched `state` → `302 {FRONTEND_URL}/?oauth_error=state_mismatch`.
- Provider `?error=access_denied` → `oauth_error=access_denied`; any other provider `?error=` → `oauth_error=oauth_denied`.
- Missing code → `missing_code`; token endpoint failure → `token_exchange_failed`; profile failure → `profile_failed`; malformed provider JSON → `invalid_provider_response`; network failure → `provider_unreachable`.
- **Success:** exchanges the code server-side (client secret never reaches the browser), reads the Google userinfo or GitHub `/user` (+ `/user/emails` when the public email is hidden), issues the same JWT as `POST /api/auth/login` with `sub` set to the verified email (or `google:<sub>` / `github:<login>` when no email exists), and redirects to `{FRONTEND_URL}/#oauth_token=<url-encoded JWT>`. The frontend reads the fragment, removes it with `history.replaceState`, and enters the dashboard. A fragment is used so the token is never sent to a server or written to server access logs.

All error redirects land on the login screen, which displays the message from `oauthErrorMessage()`. Provider HTTP calls use a 10-second timeout; tests inject a mocked `fetch` and never contact Google or GitHub.

Every social identity maps to the **single manager role** — there is no allow-list, role assignment, or domain restriction, and OAuth identities are not stored in the `users` table (see [Known limitations](#known-limitations)).

### `GET /api/orders`

Response `200 OK`:

```json
{
  "data": [
    {
      "id": "PO-0001",
      "productName": "Widget A",
      "quantity": 120,
      "unit": "pcs",
      "status": "Pending",
      "dueDate": "2026-05-20",
      "createdAt": "2026-05-01T09:30:00.000Z",
      "updatedAt": "2026-05-01T09:30:00.000Z"
    }
  ],
  "meta": { "total": 1 }
}
```

- Sorting is always `dueDate` ascending, then `createdAt` ascending, then `id`.
- `dueDate` is a calendar date (`YYYY-MM-DD`, no time zone); timestamps are UTC ISO-8601.
- `meta.total` equals the number of returned orders. **No query parameters, filtering, or pagination are implemented**; the `{ data, meta }` envelope leaves room for them later.
- `401 UNAUTHORIZED` if auth is enabled and the token is missing/invalid/expired.

### `POST /api/orders`

Request:

```json
{ "productName": "Widget A", "quantity": 120, "unit": "boxes", "dueDate": "2026-05-20" }
```

Validation rules (authoritative on the server):

- `productName`: string, trimmed, 1–120 characters after trimming.
- `quantity`: positive integer (`1`–`1,000,000`); decimals, zero, negatives, numeric strings, and non-numbers are rejected.
- `unit`: optional for backward compatibility (defaults to `pcs`); when provided it must be one of `pcs`, `boxes`, `packs`, `pallets`, `sets`, `pairs`, `kg`, `g`, `L`, `mL`, `m`, `cm`, `rolls`, `sheets`, `bags`, `drums`.
- `dueDate`: real calendar date in `YYYY-MM-DD` (rejects `2026-02-30`, non-padded dates, etc.). **Past dates are rejected**, comparing calendar dates only against the server clock's UTC date; the current date is allowed.
- Unknown fields are ignored/stripped, including `id`, `status`, and timestamps. New orders always start as `Pending`.

Response `201 Created` with `Location: /api/orders/{id}`:

```json
{
  "data": {
    "id": "PO-0002",
    "productName": "Widget A",
    "quantity": 120,
    "unit": "boxes",
    "status": "Pending",
    "dueDate": "2026-05-20",
    "createdAt": "2026-05-01T09:30:00.000Z",
    "updatedAt": "2026-05-01T09:30:00.000Z"
  }
}
```

Errors: `400 BAD_REQUEST` for malformed JSON, `422 VALIDATION_ERROR` with field-level `details`, `401 UNAUTHORIZED` if auth is enabled.

### `POST /api/orders/extract`

Uploads one PDF or image and returns the extracted orders (one or more) in document order. **It never creates orders** — the frontend only prefills the Create Order form for review, one order at a time.

Request: raw binary body with `Content-Type: application/pdf`, `image/png`, `image/jpeg`, or `image/webp`, up to `DOCUMENT_UPLOAD_MAX_BYTES` (10 MiB default). Protected by the same auth as the other `/api/orders` routes and limited to `EXTRACT_RATE_LIMIT_MAX` requests per window per IP.

Response `200 OK`:

```json
{
  "data": {
    "orders": [
      {
        "productName": "Hydraulic Valve Assembly",
        "quantity": 80,
        "unit": "boxes",
        "dueDate": "2026-05-20"
      },
      {
        "productName": "Safety Guard Panel",
        "quantity": 160,
        "unit": "sheets",
        "dueDate": "2026-05-27"
      }
    ]
  }
}
```

- The backend sends the file to Gemini with a strict extraction prompt and JSON schema, then normalizes quantity digits, supported units, and `YYYY-MM-DD` dates. Any field that is missing, ambiguous, or invalid becomes `null` rather than a guess; empty entries are dropped. A document with multiple order sections or product line items returns one entry per order/line item (up to 25); the dialog lists all of them, loads the first, and after each **Create order** click loads the next remaining entry while keeping later orders for review. The manager can also select any listed order directly before creating it.
- `415 UNSUPPORTED_MEDIA_TYPE` for other content types, `422 VALIDATION_ERROR` for empty uploads, `503 EXTRACTION_UNAVAILABLE` when `GEMINI_API_KEY` is not configured, `502 EXTRACTION_FAILED` when Gemini rejects the key/request, is unreachable, or returns unreadable output, and `401 UNAUTHORIZED` if auth is enabled and the token is invalid.

### `PATCH /api/orders/:id`

Request:

```json
{ "status": "In Progress" }
```

Transition rules (enforced in the service and guarded by a single conditional `UPDATE`):

| From          | To            | Allowed                       |
| ------------- | ------------- | ----------------------------- |
| `Pending`     | `In Progress` | Yes                           |
| `In Progress` | `Completed`   | Yes (implemented and tested)  |
| Any           | Same status   | No — `409 INVALID_TRANSITION` |
| `Pending`     | `Completed`   | No — `409 INVALID_TRANSITION` |
| `Completed`   | Any           | No — `409 INVALID_TRANSITION` |
| `In Progress` | `Pending`     | No — `409 INVALID_TRANSITION` |

Responses:

- `200 OK` with `{ "data": <updated order> }`; `updatedAt` is refreshed, `createdAt` is unchanged.
- `404 NOT_FOUND` for an unknown order ID.
- `422 VALIDATION_ERROR` for a missing or invalid `status` value (`Pending`, `In Progress`, `Completed` — case-sensitive). Body validation runs before the existence check, so an invalid status with an unknown ID returns `422`.
- `409 INVALID_TRANSITION` for a disallowed transition; the message names both the current and requested status, e.g. `Invalid status transition for order PO-0003: cannot change from "In Progress" to "In Progress".`
- `401 UNAUTHORIZED` if auth is enabled and the token is invalid.

The transition check and update are atomic: the service reads the order, then executes `UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?`. If no row changes (another request won the race), it re-reads the order and returns `409` (or `404` if it disappeared). Two simultaneous identical transitions therefore produce one `200` and one `409`.

### Error format

Every error response uses one shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [{ "field": "quantity", "message": "Quantity must be a positive whole number." }]
  }
}
```

`details` is present for `422 VALIDATION_ERROR`; other errors include only `code` and `message`.

| HTTP | `code`                   | When                                                                |
| ---- | ------------------------ | ------------------------------------------------------------------- |
| 400  | `BAD_REQUEST`            | Malformed JSON or oversized body                                    |
| 401  | `UNAUTHORIZED`           | Missing/invalid/expired token, bad login credentials                |
| 404  | `NOT_FOUND`              | Unknown order ID or route                                           |
| 409  | `INVALID_TRANSITION`     | Disallowed status change                                            |
| 409  | `EMAIL_TAKEN`            | Registering an email that already has an account                    |
| 415  | `UNSUPPORTED_MEDIA_TYPE` | Document extraction upload is not a PDF, PNG, JPG, or WebP          |
| 422  | `VALIDATION_ERROR`       | Invalid or missing field values                                     |
| 429  | `RATE_LIMITED`           | Rate limit exceeded (prototype addition beyond the required codes)  |
| 500  | `INTERNAL_ERROR`         | Unexpected failure; never leaks stack traces or SQL                 |
| 502  | `EXTRACTION_FAILED`      | Gemini rejected/failed or returned unreadable extraction output     |
| 503  | `EXTRACTION_UNAVAILABLE` | AI document extraction is not configured (`GEMINI_API_KEY` missing) |

---

## Data model and persistence

SQLite schema (idempotent, applied on startup and by `npm run migrate`; WAL mode and a 5 s busy timeout for file databases):

```sql
CREATE TABLE IF NOT EXISTS orders (
  id           TEXT PRIMARY KEY,
  product_name TEXT NOT NULL CHECK (length(trim(product_name)) > 0),
  quantity     INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
  unit         TEXT NOT NULL DEFAULT 'pcs'
               CHECK (unit IN ('pcs', 'boxes', 'packs', 'pallets', 'sets', 'pairs', 'kg', 'g', 'L', 'mL', 'm', 'cm', 'rolls', 'sheets', 'bags', 'drums')),
  status       TEXT NOT NULL DEFAULT 'Pending'
               CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  due_date     TEXT NOT NULL CHECK (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status_due ON orders (status, due_date);
CREATE INDEX IF NOT EXISTS idx_orders_due_created ON orders (due_date, created_at);

CREATE TABLE IF NOT EXISTS sequences (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL CHECK (value >= 0)
);

INSERT OR IGNORE INTO sequences (name, value) VALUES ('orders', 0);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  email         TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);
```

- **Constraints back up validation** (never replace it): non-empty trimmed product name, positive bounded quantity, supported quantity-unit enum, valid status enum, `YYYY-MM-DD`-shaped due date, primary key uniqueness; users have a non-empty name, a case-insensitive unique email, and a bcrypt hash.
- **Parameterized SQL only.** All order SQL lives in `src/modules/orders/order.repository.ts` and all user SQL lives in `src/modules/auth/user.repository.ts`; there is no string-concatenated SQL.
- **Users and orders are not yet linked.** Orders stay global to the dashboard; registered accounts, OAuth users, and the demo manager all see the same order table because everyone shares the single manager role. Registered users are stored in the same SQLite file (`data/orders.db`) and survive restarts; the idempotent migration adds the `users` table to existing databases on startup.
- **ID generation:** inside one `db.transaction`, the repository runs `UPDATE sequences SET value = value + 1 WHERE name = 'orders' RETURNING value` and formats the result as `PO-0001`, `PO-0002`, … (padding grows naturally past `PO-9999`). The increment and insert commit together. `better-sqlite3` transactions are synchronous and serialized within the process; SQLite write transactions serialize across processes, so two concurrent inserts receive distinct IDs. The `TEXT PRIMARY KEY` constraint is the final backstop.
- **Seed data:** `npm run seed` inserts **8 clearly-labeled demo orders** covering all three statuses and a mix of due dates (overdue, today, 2–21 days out, and far future), created through the real service with a controlled clock so timestamps look realistic. Seeding is manual and idempotent (it skips when orders already exist); `npm run seed:reset` replaces all orders. With `NODE_ENV=production` it refuses to run unless `ALLOW_PRODUCTION_SEED=true`. The seed does not run automatically at startup.
- **Test databases:** integration tests use `:memory:` SQLite or a temporary directory, never the development database.
- **Hosting caveat:** SQLite on ephemeral hosting (many free tiers) can lose data between deploys or restarts. For deployment, use a managed PostgreSQL database and keep the repository layer so the swap is contained.

---

## Testing strategy

### Automated suites

| Suite    | Tooling                                          | Files | Tests | Focus                                                                                                                                                                |
| -------- | ------------------------------------------------ | ----- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend  | Vitest + Supertest + real `:memory:`/temp SQLite | 14    | 153   | Contract, validation, sorting, transitions, atomicity, persistence, auth, registration, OAuth, AI extraction, rate limiting, config, dates, priority                 |
| Frontend | Vitest + Vue Test Utils + Pinia + jsdom          | 8     | 62    | `OrdersTable`, `CreateOrderForm` (AI document fill + multi-order queue), and `LoginView`, orders/auth stores, date helpers, priority/sorting, OAuth redirect helpers |

- **Test pyramid:** fast unit tests for pure rules (date helpers, priority heuristic, sorting, OAuth redirect parsing, JWT subject decoding), API integration tests through `createApp()` against a real SQLite database (no database mocks; OAuth provider HTTP calls are injected fakes), and a small number of component/store tests.
- **Deterministic clock:** backend tests inject a fixed clock (`2026-05-01T09:30:00.000Z`); frontend store tests use fake timers. No test depends on the real current date.
- **Backend coverage highlights:** create success + sequential IDs + trimming + `Location` header + ignored client fields; every invalid field case (empty/whitespace/long name, 0/negative/decimal/string/oversized quantity, missing/non-padded/impossible/past due date, non-object body); malformed JSON `400`; `404` unknown route; documented list shape and three-level sort; status transitions incl. completion, all invalid/same transitions (`409` with both status names), unknown ID (`404`), invalid status (`422`), unknown fields ignored, two simultaneous transitions (one `200`, one `409`); SQLite constraints rejecting invalid rows; persistence across closing and reopening a file database (including the ID sequence); auth (public health, missing/invalid/expired token `401`, valid login and authorized create `200`/`201`, wrong password/unknown user `401`, missing password `422`, login rate limit `429`); **OAuth** (providers status configured/unconfigured; Google and GitHub authorize redirects with every expected query parameter and a signed `state`; Google callback token+userinfo exchange, issued JWT verified and accepted by `GET /api/orders`, exact token-request fields; GitHub callback using the verified primary email and fallback `github:<login>`; missing/invalid state and cross-provider state → `state_mismatch`; provider cancellation → `access_denied`; token endpoint failure → `token_exchange_failed`; profile failure → `profile_failed`; network failure → `provider_unreachable`; unconfigured provider start → `<provider>_unavailable`; unknown provider → `404`); **AI document extraction** (auth required, 503 when unconfigured, unsupported media/empty upload rejection, upload limit, exact Gemini URL/header/inline-data/schema request, successful normalized fields, multiple orders from one document in order, null for invalid values with empty entries dropped, one automatic retry on temporary Gemini 5xx, no order created, and clear 502 mappings for bad key/network/unreadable output); config validation incl. Gemini defaults/key parsing, upload limit, OAuth defaults, partial-pair rejection, OAuth-without-auth rejection, BCRYPT_ROUNDS range, and REGISTER/EXTRACT_RATE_LIMIT_MAX; **registration** (successful create + trimmed/lowercased input + token accepted by `GET`/`POST /api/orders` + `user` payload; bcrypt hash stored and plaintext never persisted; registered-email login case-insensitive + wrong password `401`; env demo account still works; duplicate email case-insensitive → `409 EMAIL_TAKEN`; registration cannot shadow the configured demo username; 422 details for blank name, invalid email, short password, overlong fields, missing fields, and non-object bodies; unknown fields ignored; `404` when auth is disabled; registration rate limit → `429`; registered user survives reopening a file database); date and priority boundary tests.
- **Frontend coverage highlights:** the order-table component test renders from mocked store data and asserts columns, status pills, quantity with its unit, action buttons only for `Pending`/`In Progress`, accessible names, busy state, emitted transitions, due-date urgency text, and skeleton rows; the `CreateOrderForm` tests verify that AI document extraction prefills all four fields without calling `createOrder`, partial extraction only fills returned fields, multiple extracted orders are listed with switching that preserves edits, creating one order loads the next and closes after the last, backend configuration errors are shown in an alert, and unsupported file types never call the API; the `LoginView` tests cover the password form first with the create-account panel hidden behind its trigger (no `is-register` class, register panel and left toggle panel `inert`), labelled Google/GitHub buttons on the sign-in and create-account panels (and no separate Social Sign In button or panel), the slide to the Create Account panel (focus moved to Username, visible username/password rules and `aria-describedby` hints, Username/Email/Password labels, password eye toggle on `register-password`, no terms checkbox) and slides back with focus returning to the username field, switching between the sign-in and create-account panels with the narrow-screen switches, sign-in required-field validation with `aria-invalid`/`aria-describedby` and focus on the first invalid field, the sign-in password toggle, client-side registration validation (required fields, invalid email, short and overlong passwords) with focus on the first invalid field, successful registration with trimmed values (store authenticated, username set to the returned username, token stored), a duplicate-email `EMAIL_TAKEN` mapped onto the email field without a general alert, a general alert for failures without field details, starting OAuth for a configured provider, user-facing recovery copy for an unconfigured provider and a provider-status load failure in `role="alert"`, submitting trimmed sign-in credentials, showing a server `401` error, clearing it on input, and the successful authenticated state; store tests verify optimistic-free behavior (local state changes only after the server confirms), duplicate-submission blocking (including the selected unit in the create payload), error handling without state change, summary/getter derivation, default vs. priority sorting, `completeOAuth` token storage/subject decoding, logout/session-expiry clearing, and `register` success, field-error mapping, `EMAIL_TAKEN`, and generic failure handling; unit tests cover calendar-date parsing/formatting/urgency buckets, the priority formula mirror, and OAuth redirect parsing/error messages/JWT subject decoding.

### How to run

```bash
npm test              # both workspaces
npm run test:backend  # Vitest + Supertest
npm run test:frontend # Vitest + Vue Test Utils
```

Actual result of the final `npm test` run (after adding account registration):

```text
> sudu-production-order-dashboard@1.0.0 test
> npm run test --workspaces --if-present


> @sudu/backend@1.0.0 test
> vitest run


 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/backend


 Test Files  10 passed (10)
      Tests  111 passed (111)
   Start at  22:19:00
   Duration  1.08s (import 68%, tests 25%, transform 4%, worker 2%)


> @sudu/frontend@1.0.0 test
> vitest run


 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/frontend


 Test Files  7 passed (7)
      Tests  56 passed (56)
   Start at  22:19:02
   Duration  1.65s (environment 88%, import 5%, tests 4%, worker 2%, transform 1%)
```

`npm run lint`, `npm run typecheck`, and `npm run build` also passed after the final changes.

### Real-app verification performed (not part of `npm test`)

Both apps were started with `npm run dev` against `data/orders.db` and exercised over real HTTP and in headless Microsoft Edge (via temporary Playwright tooling outside the repo):

- **API flow:** health `200 {"status":"ok"}`; `/api/orders` without token `401`; login with demo credentials `200` (Bearer, 3600 s); `GET /api/orders` returned 8 seeded orders sorted by due date; `POST /api/orders` returned `201` with `Location: /api/orders/PO-0010` and trimmed product name; invalid input returned `422` with field details for `quantity` and `dueDate`; a past date returned `422` with `"Due date cannot be in the past."`; `PATCH` moved an order `Pending` → `In Progress` (`200`, `updatedAt` refreshed); repeating the same status returned `409`; an invalid status returned `422`.
- **Persistence:** after stopping and restarting both servers, the created order was still present with status `In Progress`, readable through both `http://localhost:3001` and the Vite proxy at `http://localhost:5173`.
- **Browser UI:** logged in through the real login view; created `PO-0011` through the dialog (client validation errors shown and first invalid field focused; successful create closed the dialog, showed the toast, announced via the live region, updated the summary, and returned focus to the trigger); observed the in-flight button as disabled with `aria-busy="true"` and "Starting…"; advanced it `Pending` → `In Progress` → `Completed`; verified the database state afterwards. Also verified priority sorting changes the order and switching back restores due-date order, a stale action caused by an external update shows the conflict banner and leaves local state unchanged, logout returns to the login view, and re-login loads fresh server state.
- **Empty and error states:** with an empty database, the dashboard showed zero summary counts, the empty-state illustration, and a working "Create your first order" action. With the API deliberately offline, the load error banner and "Try again" button appeared and the live region announced the failure.
- **Compiled build:** `npm run build` succeeded and the compiled backend (`node backend/dist/src/server.js` on port 3101) served health, login, and orders.
- **Shop Floor style, login slide panels, social sign-in, and account registration (re-verified against the running app):** with both dev servers running, a fresh desktop session (1440×900) loaded the login page with no switcher element, no `data-theme` attribute, and no stored theme key; computed body background was `rgb(255, 214, 10)`, card radius `35px`, title font `Montserrat Variable` with `text-transform: none`, and panel transition `0.6s`. The card started with only the `login-card` class: sign-in was active, the Create Account panel, social panel, and left toggle panel were `inert` (both secondary panels opacity `0`), the right gradient panel showed two triggers ("Create Account", "Social Sign In"), and the narrow-screen switches existed as "Create an account" and "Sign in with Google or GitHub". A 14-Tab walk from the top (`skip link → Username or email → Password → Show password → Sign In → Create Account → Social Sign In → …`) never reached the hidden register fields or social buttons (`hiddenPanelsReachableOnOpen: false`). Clicking **Social Sign In** added `is-social`, swapped the `inert` states, focused the Google button, moved the card with `matrix(1, 0, 0, 1, 480, 0)` / `matrix(1, 0, 0, 1, -480, 0)` transforms and the `0px 180px 120px 0px` radius, ran the `login-panel-move` animation, and showed "Sign in with Google" and "Sign in with GitHub"; clicking Google with the default env showed the `role="alert"` notice "Google sign-in is not configured yet. Add the Google OAuth client ID and secret to the API environment, then restart the server." Clicking **Create Account** added `is-register` (sign-in, social, and right toggle `inert`; register panel and left toggle active), focused `register-name`, used the same transforms/radius/animation, and showed the Create Account panel with title "Create Account", labels Name/Email/Password, submit "Create Account", no terms checkbox, and "Back to sign in"; an in-panel Tab walk reached only the register fields, password toggle, submit, and left "Sign In" toggle before cycling (`hiddenPanelsReachableOnRegister: false`). Submitting the empty form produced "Name is required." / "Email is required." / "Password is required." with `aria-invalid="true"`, `aria-describedby="register-name-error"`, and focus on `register-name`. Registering **Jane Doe** with a generated email (`e2e.<timestamp>@example.com`, `StrongPass123`) through the UI landed on the dashboard with heading "Production Orders", user chip "Jane Doe", yellow Shop Floor background, the orders table loaded, and the login panel removed. Logging out and submitting the same email (uppercased) on Create Account showed "An account with this email already exists." under the email field with `aria-invalid="true"`, focus on `register-email`, no general alert, and stayed on the register panel. Sliding back and signing in with the registered email and password opened the dashboard with the user chip showing the email and orders loaded; after logging out, a wrong manager password showed "Invalid username or password." and `manager` / `manager123` opened the Anton uppercase "PRODUCTION ORDERS" dashboard (no switcher, no `data-theme`, no horizontal overflow). The create-order dialog, empty state (intercepted empty list), and load error state (intercepted `500`) rendered and were captured. At 390×844 the gradient panel was `display: none`; the sign-in panel showed both switches, "Create an account" swapped to the register panel (Name, Email, Password, eye toggle, Create Account, Back to sign in; focus on Name), "Back to sign in" returned, the social switch still opened the Google/GitHub panel, and none of the login/dashboard views had horizontal overflow. Measurements are archived in [`docs/verification.json`](docs/verification.json); screenshots are in `docs/screenshots/`. **Not exercised live:** an actual round-trip to Google or GitHub, because no OAuth client credentials exist in this environment; the authorize URLs, callback exchanges, and error paths are covered by the backend tests with a mocked provider `fetch`. Registration itself was exercised live against the real SQLite-backed API, including bcrypt hashing, duplicate detection, and signing back in with the registered email.

### Deliberately not covered / next testing steps

- No browser end-to-end suite is committed (`npm test` does not start servers or a browser). Next: port the Playwright checks into a `tests/e2e` suite (login, register and social slides, create, transitions, conflict, persistence).
- **No live OAuth round-trip** against Google or GitHub — requires the owner's client IDs/secrets and registered redirect URIs. The provider HTTP calls are mocked in `backend/tests/oauth.test.ts`; add a manual or staging check once credentials exist.
- **Registration follow-ups not built:** email verification, password reset/change, account deletion, CAPTCHA or invite-only restrictions, and per-user data ownership. Registration is protected only by the per-IP rate limiter and duplicate-email check; anyone who can reach the API can create an account with the shared manager role.
- No visual regression or load/concurrency testing beyond the two-simultaneous-PATCH test.
- No real screen-reader testing and no automated keyboard-only E2E suite beyond scripted Tab/Esc/focus checks.
- No contract tests between separately deployed frontend/backend (types are duplicated, not generated).

---

## Accessibility notes

### Implemented

- **Semantic HTML:** real `<table>` with visually hidden `<caption>` and `<th scope="col">`, real `<button>`, `<form>`, `<label>`, headings in order, `<time datetime>` for due dates, `<dl>` for summary metrics.
- **Labels and required fields:** every input has a visible associated `<label>`; required fields are marked with visible "Required" text, not color alone.
- **Keyboard and focus:** every action is reachable in logical tab order. Focus uses one unified treatment: a 2px `--color-focus` (`#0047ff`) outline with 2px offset across buttons, inputs, selects, and date controls — no stacked border accent or glow (verified computed style: `2px solid rgb(0, 71, 255)`, offset `2px`, `box-shadow: none`). On the black login toggle panel the ring switches to `--login-on-panel` (`#ffd60a`) for contrast. A skip link jumps to the main content ("Skip to sign in" on the login page, "Skip to production orders" on the dashboard).
- **Login screen:** rendered as a `<main>` landmark whose `aria-labelledby` follows the active panel — `<h1>Sign In</h1>` / `<h1>Create Account</h1>` alongside the toggle panel headings. Every input has a visible label; passwords have real `<button type="button">` 44×44 eye toggles with `aria-label` "Show password"/"Hide password" and `aria-controls` (`login-password`, `register-password`); server errors and social-login notices appear in per-panel `role="alert"` boxes with manager-facing recovery copy ("Use your username and password instead, or contact your administrator"); field errors use `aria-describedby` + `aria-invalid` with focus moved to the first invalid field, and Create Account shows visible username (3–30 characters) and password (8–72 characters) rules before submission. **Off-screen panels are `inert`:** initially the Create Account panel and left toggle panel cannot be focused or read. Activating **Create Account** plays the slide animation, makes the register panel and left "Sign In" toggle active, marks the sign-in panel and right toggle `inert`, and moves focus to the Username field; activating **Sign In** / "Back to sign in" slides back and returns focus to the username field. Google and GitHub buttons are present on both panels with full accessible names, visible full labels on wide screens, and compact visible provider labels (Google/GitHub) on narrow screens; decorative logos are hidden from assistive tech. On narrow screens the toggle container is hidden and the switch links perform the same transitions. Social buttons have 44px touch height and the sign-in/create-account switches are 44px tall.
- **Create dialog:** native `<dialog>` opened with `showModal()` plus `aria-modal="true"`, `aria-labelledby`, and `aria-describedby`. It closes on `Esc` and backdrop click (with a dirty-draft confirmation first), loops Tab/Shift+Tab inside the dialog with an explicit keydown trap, and returns focus to the triggering button on close (falling back to the header Create order button if the trigger was removed, e.g. after creating the first order from the empty state). Close, extracted-order Skip/Remove, and footer controls are at least 44px tall on phone layouts.
- **Validation:** errors are associated with inputs via `aria-describedby`, inputs get `aria-invalid="true"`, the first invalid field receives focus after a failed submit, and server `422` details are mapped onto the matching fields.
- **Async announcements:** a persistent polite `role="status" aria-live="polite"` region announces order creation, status changes, load failures, and update failures. Status buttons use specific accessible names such as `Start order PO-0002 (move to In Progress)` and set `disabled` + `aria-busy="true"` while the request is in flight.
- **Not color alone:** status pills always include text plus an LED shape (hollow ring / solid dot / green dot); overdue and due-soon indicators use an icon plus text ("2 days overdue", "Due today", "Due in 3 days"); priority is shown numerically with a visible label and footnote.
- **Motion:** the motion is a subtle LED pulse, dialog entrance, toast transition, skeleton shimmer, button press, and the login mockup's slide between panels (`0.6s ease-in-out` panels and toggle, `0.5s` toggle container, `login-panel-move` z-index/opacity keyframe); all transitions/animations are reduced to `0.01ms` under `prefers-reduced-motion: reduce`. The blurred background blob animation was removed when the login page moved to the Shop Floor design.
- **Responsive layout and touch targets:** below 860px the dashboard table is hidden and a stacked card layout is shown with full-width 48px action buttons; the login card becomes a single 480px-max column, the toggle container is hidden, and the Create Account panel stays `display: none` until its in-form switch is used, returning focus correctly ("Back to sign in" focuses the username field; "Create an account" focuses Username). At 390×844 all visible interactive controls measure at least 44×44 (header Log out, Create order, summary cards, sort select, Priority info summary, card actions, Show history, login password toggle, social buttons, sign-in/create-account switches, dialog close, import toggle, and extracted-order controls were measured with zero undersized controls). No horizontal overflow on the sign-in, Create Account, or dashboard views; the summary strip uses contained horizontal scroll with a themed scrollbar.

### Color contrast (WCAG 2.1 AA)

Ratios were computed with the standard WCAG relative-luminance formula from the tokens in `frontend/src/styles/tokens.css`; the full machine-readable record is [`docs/contrast-report.json`](docs/contrast-report.json) — **34/34 token pairs pass** (normal text ≥ 4.5:1, UI components/borders ≥ 3:1):

| Pair (token foreground on background)       | Tokens                             | Ratio             |
| ------------------------------------------- | ---------------------------------- | ----------------- |
| Primary text on surface                     | `#111111` on `#ffffff`             | 18.88:1           |
| Primary text on page background             | `#111111` on `#ffd60a`             | 13.38:1           |
| Muted text on surface                       | `#332e1f` on `#ffffff`             | 13.54:1           |
| Faint text on surface                       | `#4a4230` on `#ffffff`             | 9.94:1            |
| Accent ink on accent button / hover         | `#111111` on `#ff4d1f` / `#ff6a38` | 5.69:1 / 6.63:1   |
| Success text on surface                     | `#0b7a3d` on `#ffffff`             | 5.43:1            |
| Danger text on surface                      | `#b31515` on `#ffffff`             | 6.92:1            |
| Warning text on surface / warning soft      | `#6f3d00` on `#ffffff` / `#fff1a8` | 8.96:1 / 7.85:1   |
| Warning border on surface (UI)              | `#8a4b00` on `#ffffff`             | 6.80:1            |
| Focus ring on surface / page (UI)           | `#0047ff` on `#ffffff` / `#ffd60a` | 6.28:1 / 4.45:1   |
| Strong border on surface / page (UI)        | `#111111` on `#ffffff` / `#ffd60a` | 18.88:1 / 13.38:1 |
| Login ink on login surface / field          | `#111111` on `#ffffff` / `#fff3b0` | 18.88:1 / 16.81:1 |
| Login muted ink on surface / field          | `#332e1f` on `#ffffff` / `#fff3b0` | 13.54:1 / 12.05:1 |
| Panel text on black dot-grid panel          | `#ffd60a` on `#111111`             | 13.38:1           |
| Submit ink on submit button / hover         | `#111111` on `#ff4d1f` / `#ff6a38` | 5.69:1 / 6.63:1   |
| Social button ink on button / hover         | `#111111` on `#ffffff` / `#fff0a6` | 18.88:1 / 16.43:1 |
| Error text on error surface / login surface | `#b31515` on `#ffe3e0` / `#ffffff` | 5.71:1 / 6.92:1   |
| Login field border on surface / field (UI)  | `#111111` on `#ffffff` / `#fff3b0` | 18.88:1 / 16.81:1 |
| Social border on social button (UI)         | `#111111` on `#ffffff`             | 18.88:1           |
| Login focus ring on surface / focus bg (UI) | `#0047ff` on `#ffffff`             | 6.28:1            |

The Shop Floor login reuses the mockup's slide animation and panel structure but uses the Shop Floor palette/type/radius tokens (`--login-*` in `frontend/src/styles/tokens.css`); if the owner tweaks any colour, rerun the same pair check and refresh `docs/contrast-report.json` before shipping.

### Automated check (axe-core)

axe-core 4.14.1 was run in headless Microsoft Edge via a temporary Playwright script on the real Shop Floor app (desktop 1440×900, mobile 390×844):

| View                                                                                                                                                                                                                          | Passes | Violations | Incomplete (`color-contrast` nodes) |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- | ----------------------------------- |
| Login — Sign In (desktop)                                                                                                                                                                                                     | 36     | **0**      | 4                                   |
| Login — Create Account panel (desktop)                                                                                                                                                                                        | 36     | **0**      | 6                                   |
| Login — Create Account validation (desktop)                                                                                                                                                                                   | 36     | **0**      | 6                                   |
| Login — duplicate email error (desktop)                                                                                                                                                                                       | 36     | **0**      | 6                                   |
| Login — Social Sign In panel (desktop)                                                                                                                                                                                        | 32     | **0**      | 3                                   |
| Dashboard (desktop)                                                                                                                                                                                                           | 47     | **0**      | 9                                   |
| Create-order dialog                                                                                                                                                                                                           | 26     | **0**      | 0                                   |
| Empty state                                                                                                                                                                                                                   | 38     | **0**      | 5                                   |
| Load error state                                                                                                                                                                                                              | 36     | **0**      | 5                                   |
| Login — Sign In (mobile 390×844)                                                                                                                                                                                              | 36     | **0**      | 0                                   |
| Login — Create Account panel (mobile)                                                                                                                                                                                         | 36     | **0**      | 0                                   |
| Login — Social Sign In panel (mobile)                                                                                                                                                                                         | 32     | **0**      | 0                                   |
| Dashboard (mobile 390×844)                                                                                                                                                                                                    | 44     | **0**      | 17                                  |
| All views are archived in [`docs/axe-report.json`](docs/axe-report.json); the login views are also in [`docs/login-axe-report.json`](docs/login-axe-report.json). Pass counts vary slightly with the number of rows rendered. |

**Incomplete items reviewed honestly:** axe could not automatically decide contrast for text sitting on the yellow halftone dotted background, CSS gradients (the black "Hello, Manager!"/"Welcome Back!" panel and its outlined buttons, dialog backdrop, tinted table rows/cards), or short numeric content; those checks are reported as `incomplete`, not violations. The numeric token report above covers the palette pairs, including both gradient stops of the black login panel (`12.33:1` → `14.88:1` for yellow text). Axe did not flag any of them as violations, but it could not machine-verify them either.

**Not verified:** real screen-reader sessions (NVDA/VoiceOver), OS-level 200% browser zoom (approximated in an earlier run with a 720×500 CSS viewport — no horizontal overflow; not re-run on Shop Floor), Windows High Contrast mode, and physical mobile devices. Automated checks used desktop 1440×900 and mobile 390×844 viewports; the red raw `401`, `409` (deliberate duplicate registration), and intercepted `500` console messages in `docs/verification.json` are the expected unauthenticated/rejected/simulated-error responses, not page errors.

---

## Scalability and next steps

**Implemented now (prototype):** repository layer isolating SQL, parameterized queries, `{ data, meta }` response envelope, consistent sorting with supporting indexes `(due_date, created_at)` and `(status, due_date)`, conditional status update for concurrency safety, request IDs and structured JSON logs, `/api/health`, rate limiting, restrictive CORS, and environment-driven configuration.

**Future work (documented, not built):**

- **Pagination and querying:** cursor-based pagination on `(due_date, created_at, id)` with opaque cursors, server-side `status` and date-range filters, and server-side sorting. The `meta` object can add `pageSize`, `nextCursor`, etc. without breaking clients. The frontend would debounce filters and paginate or virtualize the table.
- **Database:** move from SQLite to PostgreSQL for concurrent writers, replication, backups, and richer constraints. Because all SQL is in the repository layer, the change is contained. Adopt a migration tool (Drizzle, Knex, or Prisma Migrate), keep the two indexes, and add an index for each new filter/sort combination. Use a version column for optimistic concurrency and an `order_status_history` audit table.
- **Concurrency and idempotency:** keep conditional updates (or a version column with `If-Match`/`WHERE version = ?`), accept `Idempotency-Key` on `POST` to make retries safe, and record every status change with actor and timestamp.
- **Caching:** HTTP `ETag`/`If-None-Match` on list responses (Express already generates an ETag; add explicit cache-control semantics), and a Redis cache for summary counts invalidated on writes. Avoid caching per-user data without user-specific keys.
- **Stateless API and horizontal scaling:** no in-process state except the rate limiter (which would move to a shared Redis store); multiple API instances behind a load balancer; signed, short-lived tokens; shared session/rate-limit storage.
- **Real-time updates:** Server-Sent Events or WebSockets via a message broker so multiple managers see creations and status changes without polling; optimistic UI updates only with conflict handling.
- **Microservice extraction:** if order management grows into its own service, keep ownership of its data store, publish domain events (`OrderCreated`, `OrderStatusChanged`) through a broker (RabbitMQ, Kafka, or NATS) using the outbox pattern for reliable delivery, and let inventory, scheduling, notifications, and analytics subscribe. Put an API gateway in front for routing and authentication, version the APIs, and add contract tests between services.
- **Observability and operations:** ship structured logs with request IDs to a log aggregator, add metrics (request rate, latency, error rate, queue/status counts), distributed tracing, readiness/liveness checks, backup and restore drills, alerting, and CI/CD with migrations applied as a release step.
- **Frontend at scale:** virtualized or paginated tables, debounced search/filter controls, route-level code splitting, and server-driven filtering/sorting.
- **Identity at scale:** replace the single manager account with a real identity provider (OIDC), per-user records and roles, an allow-list or domain restriction for Google/GitHub sign-in, refresh-token rotation or secure server-side sessions, and removal of the shared demo credentials.

---

## Assumptions and decisions

- **Single tenant, one role.** There is one shared manager account and no per-user ownership, roles, or permissions. All data is visible to any authenticated manager.
- **Completion is implemented.** `In Progress` → `Completed` is allowed, tested, documented, and offered in the UI. No other transitions are allowed; completed orders cannot be reopened; `Pending` cannot skip directly to `Completed`; setting the same status is always `409`.
- **No deletion or editing.** Orders cannot be deleted, and product name, quantity, unit, and due date cannot be edited after creation. Only status can change.
- **Due dates are calendar dates without time zones.** The UI parses `YYYY-MM-DD` as a local calendar date (never `new Date("YYYY-MM-DD")`) and formats with `Intl.DateTimeFormat` in the browser locale. The server compares date strings and validates real calendar dates with timezone-independent arithmetic.
- **Past dates are rejected on creation.** The server compares against the UTC calendar date of its injected clock; the current server date is allowed. The UI's date picker uses the browser's local date for convenience, and the server remains authoritative. Caveat: in time zones behind UTC, late-evening local dates can already be "yesterday" in UTC and be rejected (documented limitation).
- **Unknown fields are ignored (stripped), not rejected.** Clients cannot set `id`, `status`, or timestamps; unknown fields on create or patch have no effect.
- **Validation order on `PATCH`:** body validation (`422`) happens before the existence check (`404`), then the transition check (`409`).
- **Validation messages are friendly, field-level, and in English.** All invalid fields are returned together in `details`.
- **IDs are sequential and human-readable** (`PO-0001`), generated by a transactional counter row in SQLite. This is safe for concurrent inserts within SQLite's single-writer model (see [Data model and persistence](#data-model-and-persistence)); a distributed system would use UUIDs/ULIDs or a database sequence.
- **Auth is optional and environment-driven.** With all three auth variables set, `/api/orders` requires a Bearer token, and login, registration, and OAuth are available. With none set, the API runs without authentication for local development (the auth routes are not mounted and `/api/auth/register` returns `404 NOT_FOUND`). `.env.example` enables demo auth so reviewers get the documented `manager` / `manager123` login. Login returns `{ data: { token, tokenType, expiresIn } }`; tokens are short-lived (default 1 hour) and persisted in `sessionStorage` on the frontend so a page refresh keeps the session, while logout or session expiry clears it. Registered users, OAuth users, and the demo manager all use the same token type and session storage.
- **Registration decisions.** `POST /api/auth/register` takes Name, Email, and Password — modelled on the mockup's Sign Up form (its Terms & Conditions checkbox was omitted because no terms document exists; "Remember me" and "Forgot your password?" remain absent with no backend for them). Email is normalised to lowercase and is the login identifier (`POST /api/auth/login`'s `username` field accepts either a registered email or the demo username, case-insensitively). A successful registration hashes the password with bcrypt at `BCRYPT_ROUNDS` (default 10), persists the user in SQLite, and returns the same JWT as login so the user enters the dashboard immediately; the response also includes `{ user: { name, email } }` so the header can show the display name for that session (signing in again by email shows the email in the header). Duplicate emails return `409 EMAIL_TAKEN`; validation details name the `name`, `email`, or `password` field; unknown fields are stripped; registration cannot shadow the configured demo username; attempts are rate-limited (default 5 per 15 minutes per IP); and **every registered account has the same single manager role**, so any account can see and change all orders.
- **Login page design adapted from the owner's LoginPage mockup.** The sliding login screen follows the owner's LoginPage repo (`github.com/Legarelle/LoginPage`, live at `signinmockup.web.app`) for the **slide animation between its panels**, fields, and password eye toggles, ported into `LoginView.vue` and restyled entirely with the Shop Floor tokens (square card with 2px black border and hard offset shadow, safety-yellow halftone background, Anton headings, Work Sans body, square yellow fields, orange submit, black dot-grid toggle panel). The sign-in form takes **Username or email**, and the mockup's Sign Up form became the working **Create Account** panel (Username with visible 3–30 character rules, Email, Password with visible 8–72 character rules). The card has two panels driven by the preserved mockup animation — Sign In (default) and Create Account (`is-register`); pressing a trigger runs the `0.6s ease-in-out` panel/toggle transforms, the `0.5s` toggle-container translate, and the `login-panel-move` z-index/opacity keyframe. Google and GitHub buttons show visible labels on wide screens and compact provider labels on narrow screens, with full accessible names; there is no separate Social Sign In button or panel. Only the slide animation/structure and eye toggles were retained from the mockup; the Firebase configuration was not copied — social sign-in is a separate server-side OAuth implementation gated on the owner's own provider credentials, and registration is a separate backend flow. The login page renders as a full-screen page without the dashboard header/footer.
- **Shop Floor style chosen and fixed; preview scaffolding removed.** After previewing five radically different styles, the owner chose **Shop Floor** and asked for all temporary preview pieces to be removed: the floating `ThemeSwitcher.vue`, the Pinia theme store and its test, the `data-theme` attribute, `localStorage['sudu-theme']` persistence, the `index.html` pre-paint script, the other four theme blocks, and their unused font packages (Archivo, Fredoka, Inter, Nunito, Space Grotesk). Dashboard and login now render Shop Floor directly from the semantic tokens in `frontend/src/styles/tokens.css` (`:root`), which remains the single place to tweak colours, fonts, radii, shadows, border width, and casing later.
- **OAuth decisions and caveats.** Social sign-in is a server-driven authorization-code flow; tokens are delivered in the URL fragment (`#oauth_token=`) and stripped with `history.replaceState` before the dashboard renders, so the token is not sent in HTTP requests or server logs but is briefly present in the browser's address bar. `state` is a short-lived signed JWT bound to the provider. **Any** Google or GitHub identity that completes the flow receives the single manager role — there is no allow-list, role assignment, or domain restriction, and OAuth identities are not stored in the `users` table, so enabling OAuth is equivalent to allowing any provider account to manage orders until that is added. Unconfigured providers are surfaced to the user rather than failing silently.
- **Extra error codes `429 RATE_LIMITED` and `409 EMAIL_TAKEN`** are used for rate limiting and duplicate registration with the same error envelope; they are not in the guideline's required code table.
- **Priority score is a heuristic, not AI.** Formula: `urgency = clamp(1 - daysUntilDue / 30, 0, 1)` (overdue = 1), `size = clamp(quantity / 1000, 0, 1)`, `score = round(100 * (0.7 * urgency + 0.3 * size))`; completed orders have no score. The same pure formula exists in `backend/src/modules/orders/priority.ts` (unit-tested) and as a small mirrored copy in `frontend/src/utils/priority.ts` for display and client-side sorting; the API contract is unchanged. Default ordering remains due date, then creation time, then ID; the sort control offers heuristic score descending (completed last) without changing the default.
- **No pagination/filtering in the prototype.** `GET /api/orders` returns all orders and `meta.total` reflects that count.
- **Rate limiting is in-memory per API process** and resets on restart; it is not shared across instances and does not configure `trust proxy` (needed if deployed behind a reverse proxy).
- **Timezone/clock in tests:** the backend service takes an injectable `clock`; seed data and tests supply explicit clocks.
- **Git ignore hygiene:** `.env`, `data/`, `dist/`, `coverage/`, and `node_modules/` are git-ignored; only `.env.example` is tracked. The repository was initialized locally with small commits; pushing to GitHub was not performed in this environment.

---

## Business alignment

For a manufacturing manager, this dashboard replaces the routine spreadsheet-and-message work of tracking production orders: orders are entered once in a structured place, current status is visible at a glance, and due-date risk is surfaced automatically instead of being noticed only when a deadline slips. That shortens the time between "what is at risk?" and a decision about what to start or chase next. This prototype does not automate 80% of anything by itself — it is a foundation. Structured, validated order data is the prerequisite for later automation such as scheduling, due-date alerts, priority recommendations, and inventory or procurement triggers. The priority score included here is deliberately a simple, transparent, rule-based heuristic (due-date proximity and quantity only); it is a stepping stone toward AI-assisted planning, not an AI system, and it does not yet account for capacity, lead times, materials, customer importance, or product complexity.

---

## Known limitations

- **No deployment or live demo.** The optional Vercel/Render deployment was not attempted because no hosting credentials were available.
- **Single-role authentication with demo credentials.** The environment demo account (`manager` / `manager123`) is public in `.env.example`, registered accounts live in the SQLite `users` table with bcrypt hashes, and optional Google/GitHub sign-in is gated on owner-supplied keys. Every account shares the same manager role, so any registered or OAuth user can see and change all orders; there are no refresh tokens/rotation, no HTTPS-only cookies, and the JWT lives only in memory (refresh signs out).
- **SQLite single-writer and local file persistence.** Not suitable for ephemeral disks, multiple instances, or high write concurrency; use PostgreSQL for production.
- **Rate limiting resets on restart and is per process**; reverse-proxy deployments need `trust proxy` configuration plus a shared store.
- **No pagination, filtering, search, editing, deletion, or audit history.** The full list is loaded on login and must be refreshed to see other managers' changes; stale actions surface a clear `409` error and leave local state unchanged.
- **Timezone edge case:** server "today" for past-date validation is the UTC date while the UI uses the local date.
- **Priority heuristic limitations:** ignores production capacity, lead times, materials, customer importance, and product complexity; weights and caps (30-day window, 1000-unit cap, 70/30 split) are arbitrary and should be tuned with real data.
- **Social sign-in needs the owner's keys and is not live-tested.** Google and GitHub buttons show a "not configured yet" notice until `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` or `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` are added and the redirect URIs registered; the provider round-trip was only tested with a mocked provider `fetch`. Once enabled, **any** Google/GitHub account maps to the single manager role (no allow-list or roles; OAuth identities are not stored), and the issued JWT lives only in memory.
- **AI document fill needs a Gemini API key and requires human review.** Without `GEMINI_API_KEY`, the upload button shows a configuration notice; automated tests mock the provider `fetch` (the owner's Gemini key was used for manual verification during development). Uploaded PDFs/images are sent to Google Gemini, so documents must be appropriate to share with that provider; extracted values can still be wrong or incomplete, which is why they only prefill the form and only `Create order` submits each order. One file at a time is supported, up to 10 MiB by default, with PDF/PNG/JPG/WebP input; a file may contain multiple orders (up to 25 extracted entries), which are reviewed and created one at a time.
- **Registration is open to anyone who can reach the API.** Anyone who can reach `/api/auth/register` can create an account and then view/modify all orders (the account is rate-limited to 5 attempts per 15 minutes per IP, but there is no email verification, invite list, CAPTCHA, password reset/change, account deletion, or terms acceptance). Passwords are protected only by a minimum length of 8 characters (maximum 72 bytes); registered users sign in with email while the header shows their display name until the next sign-in. "Remember me" and "Forgot your password?" remain absent from the login mockup.
- **One fixed visual style.** Shop Floor is now the only theme; there is no theme switcher or saved style preference (removed at the owner's request). Tweaks go through the tokens in `frontend/src/styles/tokens.css`. Shop Floor was verified with axe (0 violations), the numeric contrast report, and desktop/mobile browser checks, but not with real screen readers, Windows High Contrast, or visual regression tooling.
- **The login slide animation is desktop-first.** The sliding card runs above 860px; on narrower screens the gradient panel is hidden and the two panels swap via display state (with the same focus and `inert` handling), so there is no spatial slide on mobile.
- **Automated accessibility scope:** axe reports zero violations on the tested views, but gradient-background contrast items are "incomplete" in axe and were manually verified numerically; no real screen-reader testing was done, and zoom was emulated with a 720×500 viewport rather than OS-level zoom.
- **Browser E2E checks are not committed** to `npm test`; they were run with temporary tooling. No visual regression, performance, or load tests.
- **Types are duplicated** between backend and frontend (intentional, no shared package or code generation).
- **TypeScript pinned to 6.0.x** due to the current `typescript-eslint` peer range.

---

## AI Usage Log

This log records AI usage while producing this repository. Nothing here is reconstructed or tidied after the fact: prompts are copied as they appeared, and unavailable prompts are marked unavailable.

### Entry 1 — Build guideline document (`AI_BUILD_GUIDELINE.md`)

1. **Tool and context:** Unknown. `AI_BUILD_GUIDELINE.md` was supplied in the repository as the task specification; it may have been produced with an AI tool, but that authoring happened outside this session.
2. **Exact prompt:** **Unavailable.** The prompt used to create the guideline is not present in the workspace and has deliberately not been reconstructed.
3. **Output:** The 21-section guideline file in the repository root (`AI_BUILD_GUIDELINE.md`), used as the specification.
4. **How it was used:** Read in full before writing code and followed as the build specification. Because its authoring prompt/response are lost, they cannot be logged verbatim here; this is stated plainly rather than invented.

### Entry 2 — Implementation session (GitHub Copilot coding agent in VS Code / Copilot SDK)

1. **Tool and context:** AI coding assistant running in VS Code through the Copilot SDK (the session did not expose a model identifier). Context: build the complete full-stack Production Order Dashboard in an empty workspace containing only `AI_BUILD_GUIDELINE.md`.
2. **Exact prompt (verbatim):**

```text
[AI_BUILD_GUIDELINE.md](file:///c%3A/Users/Ammar/Desktop/Code/sudu/AI_BUILD_GUIDELINE.md) Build the complete Production Order Dashboard by following AI_BUILD_GUIDELINE.md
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

3. **Output (long output — summarized, with key parts verbatim):**
   - **Summary (clearly marked as a summary):** The complete repository: npm workspaces root, Express 5 + TypeScript + `better-sqlite3` backend (layered routes → controller → service → repository, Zod validation, shared error format, Helmet/CORS/rate limit/JSON limit, structured logging, optional JWT auth, seed/migration scripts), Vue 3 + Pinia + Vite frontend (typed API client, stores, table/card list, create dialog, status actions, summary strip, login view, empty/error/loading states, design tokens, accessible styling), 79 backend tests, 30 frontend tests, ESLint/Prettier configuration, screenshots, axe report, and this README. Optional features implemented: priority score heuristic, JWT auth, and frontend component/store tests. Deployment was not attempted (no credentials/hosting). Local git commits were created for the backend slice and the frontend slice.
   - **Key outputs verbatim** (actual final run):

```text
> @sudu/backend@1.0.0 test
> vitest run

 Test Files  8 passed (8)
      Tests  79 passed (79)
   Start at  20:23:59
   Duration  1.03s (import 71%, tests 22%, transform 6%, worker 2%)

> @sudu/frontend@1.0.0 test
> vitest run

 Test Files  4 passed (4)
      Tests  30 passed (30)
   Start at  20:24:00
   Duration  1.19s (environment 88%, import 6%, tests 3%, transform 2%, worker 1%)
```

```text
AXE [login-view]: passes=41 violations=0 incomplete=1
AXE [dashboard-desktop]: passes=48 violations=0 incomplete=1
AXE [create-order-dialog]: passes=27 violations=0 incomplete=0
AXE [dashboard-mobile]: passes=45 violations=0 incomplete=1
DIALOG {"focusEscapes":0,"dialogClosedByEsc":true,"focusedAfterEsc":"Create order"}
REDUCED_MOTION {"animationDuration":"1e-05s","transitionDuration":"1e-05s"}
```

4. **How it was used (accepted, modified, rejected; bugs found and fixed):**
   - **Accepted:** the full implementation, tests, and documentation described above.
   - **Modified/fixed during the session (bugs in AI-generated output):**
     - Express 5 types surfaced `req.params.id` as `string | string[]`; normalized in the controller.
     - `express-rate-limit` default export produced a deprecation warning; switched to the named `rateLimit` export.
     - Local npm config (`min-release-age=3`) rejected the newest package versions (e.g. `vue@3.5.48`); dependency ranges were chosen so installs resolve cleanly, and TypeScript was pinned to `~6.0.3` for `typescript-eslint` compatibility.
     - A frontend unit test wrongly assumed insertion order instead of the documented due-date sort; the test was corrected to find rows by order ID without weakening assertions.
     - **Login race:** `LoginView` emitted `authenticated` after `auth.login()` changed auth state, so the view unmounted before the parent listener ran and orders never loaded; fixed by watching `auth.status` in `App.vue`.
     - **Responsive overlap:** component-scoped `display: flex` overrode the utility `.mobile-only { display: none }`, rendering both the table and cards on desktop; fixed with wrapper elements around each layout and verified with real visibility checks (`tableVisible: true, cardsVisible: false` at 1440px).
     - **Dialog focus trap:** the scripted Tab test found 2 escapes at the native dialog edges; added an explicit Tab/Shift+Tab loop (now 0 escapes over 18 presses) while keeping native `showModal()`, `Esc` close, and focus return.
     - Removed unused `unauthorizedHandler` plumbing from the API client after moving `401` handling into the stores, and added a focus fallback to the header Create button when the dialog trigger was removed (empty-state first order).
     - A Playwright route-interception experiment in the verification tooling stalled a PATCH request; this was a harness artifact (no PATCH reached the API), so the check was repeated without interception and the real flow passed.
   - **Rejected/deferred:** deployment/live demo was deferred (no hosting credentials); the guideline's example Vercel URL was not claimed. No generated feature was dropped for quality/time reasons; all three optional features in scope were completed and tested.
   - **Human involvement:** within this session the developer did not hand-edit the generated code afterwards; the repository owner should review the code and this log before submission. No secrets or tokens are included in this log.

### Entry 3 — Continuation prompt

1. **Tool and context:** Same AI assistant and session; the previous response was interrupted, and the user asked to continue.
2. **Exact prompt (verbatim):**

```text
continue from the next step in Section 20.
```

3. **Output (summary):** Continued the frontend slice from where it stopped (styles, components, App shell, tests), then committed, ran the real-app verification, accessibility/responsive fixes, priority feature, screenshots, and documentation.
4. **How it was used:** Accepted; no changes in scope.

### Entry 4 — Login page adapted from the owner's LoginPage repo

1. **Tool and context:** Same AI assistant and session (Copilot SDK in VS Code), with the Impeccable design skill loaded per the user's setup. Context: replace the dashboard's login screen with the login page from the owner's LoginPage repo (`github.com/Legarelle/LoginPage`; files read from `C:\Users\Ammar\Desktop\Code\LoginPage\public\index.html`, `script.js`, `style.css`, `404.html`; live site `https://signinmockup.web.app/`).
2. **Exact prompt (verbatim; the four LoginPage files and the browser-pages note were attached to the message):**

```text
https://github.com/Legarelle/LoginPage USE LOGIN PAGE FROM THIS REPO [index.html](file:///c%3A/Users/Ammar/Desktop/Code/LoginPage/public/index.html) [script.js](file:///c%3A/Users/Ammar/Desktop/Code/LoginPage/public/script.js) [style.css](file:///c%3A/Users/Ammar/Desktop/Code/LoginPage/public/style.css) [404.html](file:///c%3A/Users/Ammar/Desktop/Code/LoginPage/public/404.html)  THIS IS THE CODE https://signinmockup.web.app/ THIS IS THE WEBSITE
```

3. **Output (long output — summarized, with key results verbatim):**
   - **Summary (clearly marked as a summary):** Read the LoginPage source and visited the live site. Rebuilt `frontend/src/components/LoginView.vue` around the mockup's warm two-panel sliding card (cream/sage gradient with blurred blobs, 960×600 rounded white card, Montserrat, cream fields with password eye toggle, brown primary button, curved brown gradient panel with the mockup's slide transition), wired to the existing real JWT login. Because this app has no sign-up, social, or password-recovery backend, those mockup controls were omitted and the sliding panel instead opens a working **Demo Access** panel that shows `manager` / `manager123` and fills them into the form. Added `@fontsource-variable/montserrat`, `--login-*` tokens, `clearError()` on the auth store, a full-screen login shell in `App.vue` (no dashboard header/footer while signed out), skip-link text for the login view, four darkened AA-compliant palette tones, a mobile single-column layout with a Demo access switch, `LoginView.spec.ts` (5 tests), axe re-runs, screenshots, and README updates. No Firebase configuration from the mockup repo was copied.
   - **Key outputs verbatim** (final `npm test` run after the change):

```text
> @sudu/backend@1.0.0 test
> vitest run

 Test Files  8 passed (8)
      Tests  79 passed (79)
   Start at  21:30:29
   Duration  1.17s (import 69%, tests 24%, transform 6%, worker 1%)

> @sudu/frontend@1.0.0 test
> vitest run

 Test Files  5 passed (5)
      Tests  35 passed (35)
   Start at  21:30:31
   Duration  1.57s (environment 89%, import 5%, tests 4%, transform 1%, worker 1%)
```

```text
AXE [login-signin-desktop]: passes=37 violations=0 incomplete=1
AXE [login-demo-panel]: passes=35 violations=0 incomplete=1
AXE [login-signin-error]: passes=37 violations=0 incomplete=1
AXE [login-signin-mobile]: passes=37 violations=0 incomplete=0
AXE [login-demo-mobile]: passes=35 violations=0 incomplete=0
AFTER_LOGIN {"heading":"Production Orders","rows":8,"headerCount":1,"loginCount":0}
LOGOUT_RETURNS_TO_LOGIN true
MOBILE_LAYOUT {"scrollWidth":390,"innerWidth":390,"card":{"x":16,"y":168,"w":358,"h":508}}
REDUCED_MOTION {"toggleTransition":"1e-05s","blobAnimation":"1e-05s"}
PAGE_ERRORS {"errors":[],"merrors":[]}
```

- The first axe pass flagged things in the AI-generated output that were fixed: a missing `<main>` landmark on the login root, and no visible `<h1>` when the Demo Access panel was active (`page-has-heading-one`). The first visual capture also exposed two AI-introduced CSS bugs, both fixed: `.login-page h2` overrode the gradient panel's cream heading color (titles were dark-on-brown), and the sliding demo panel had no background so the sign-in form showed through it (the mockup puts the card background on each form). A test assertion caught Vue writing `inert="false"` in jsdom (which would still mean inert in a real browser), so the bindings were changed to `true | undefined`. ESLint also started failing on Impeccable's installed skill scripts in `.github/`, so `.github/**` and `.impeccable/**` were excluded from lint/Prettier.

4. **How it was used:** Accepted the adapted login design and tests; the mockup's sign-up, social-login, remember-me, and forgot-password controls were rejected as non-functional here and replaced with the Demo Access panel. All app behavior and the backend remained unchanged; an earlier `npm run test`, `npm run lint`, `npm run typecheck`, and `npm run build` passed after the fixes.

### Entry 5 — Five design styles, live theme switcher, and Google/GitHub social sign-in

1. **Tool and context:** Same AI assistant and session (Copilot SDK in VS Code), with the Impeccable design skill loaded (`.github/skills/impeccable`, its `generate` playbook and `craft-floor` guidance read before UI edits). Context: the owner wants five radically opposite dashboard design styles, a temporary floating live switcher on every page, the login page layout unchanged (colours only per style), and the Demo Access button/panel replaced by Google and GitHub sign-in buttons whose API keys the owner will insert later.
2. **Exact prompt (verbatim; sent as the `/impeccable` skill invocation with these arguments):**

```text
/impeccable generate me 5 design style for my website each complete opposite styling of each other but i still want the login page to stay the same  but instead of demo access add a github and google login button i will insert the api keys later so remove the demo access button and put the right term for login using those . on the login page for the style you only can tweak the colour following the design style for each . add a temporary button floating on all pages so that i can see the design implementation live and change it live
```

3. **Output (long output — summarized, with key results verbatim):**
   - **Summary (clearly marked as a summary):** Rebuilt the frontend styling around one semantic token contract with five theme blocks in `frontend/src/styles/tokens.css` — Control Room (unchanged default), Shop Floor (`brutalist`), Swiss Dispatch (`swiss`), Phosphor Terminal (`terminal`), and Studio Pastel (`pastel`) — each with its own palette, display/body fonts (self-hosted Fontsource: Anton, Work Sans, Archivo, Fredoka, Nunito, JetBrains Mono), radii, border widths, shadows, and heading/button casing. Converted every component stylesheet to the new tokens and added a Pinia `theme` store (persists `sudu-theme`, sets `data-theme` and `theme-color`, plus a pre-paint inline script in `index.html`) and a temporary floating `ThemeSwitcher.vue` pill mounted on every page including login (panel with swatches, `aria-pressed` options, Esc/outside-click close, focus return, `TEMP` badge). Rewrote `LoginView.vue`: removed the Demo Access panel/slide/inert logic; the gradient panel (desktop) and an inline "or continue with" block (mobile) now host `LoginSocialButtons.vue` ("Sign in with Google", "Sign in with GitHub"); layout, Montserrat, 35px card radius, and structure stay identical across themes and only `--login-*` colours change (added explicit login heading overrides so brutalist/terminal heading tokens cannot change it). Added real backend OAuth support: config (`GOOGLE_*`/`GITHUB_*`, `OAUTH_CALLBACK_BASE_URL`, `FRONTEND_URL`), `oauth.service.ts`/`oauth.controller.ts`/`oauth.routes.ts` (`GET /api/auth/oauth/providers`, authorize redirect with signed `state`, callback with token exchange/profile fetch/JWT issue, fragment redirect), frontend helpers (`oauthRedirect.ts`, `jwt.ts`, `beginOAuth`, `fetchOAuthProviders`, `completeOAuth`), and `App.vue` redirect handling. Buttons for unconfigured providers stay visible and explain which env variables to add. Added backend `oauth.test.ts` (18 tests) and extended config tests; rewrote `LoginView.spec.ts` and added auth-store, theme-store, and OAuth-redirect tests. Re-ran browser verification across all five themes, refreshed screenshots, removed the obsolete Demo Access screenshots, and added contrast/verification/axe reports.
   - **Key outputs verbatim** (final `npm test` run after the change):

```text
> @sudu/backend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/backend

 Test Files  9 passed (9)
      Tests  97 passed (97)
   Start at  21:51:31
   Duration  1.13s (import 69%, tests 24%, transform 6%, worker 1%)

> @sudu/frontend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/frontend

 Test Files  8 passed (8)
      Tests  51 passed (51)
   Start at  21:51:33
   Duration  2.00s (environment 91%, import 5%, tests 2%, transform 1%, worker 1%)
```

```text
control-room: 30/30 passed
brutalist: 30/30 passed
swiss: 30/30 passed
terminal: 30/30 passed
pastel: 30/30 passed

axe violations (violations-only pass, headless Edge 1440x900):
login:     control-room 0, brutalist 0, swiss 0, terminal 0, pastel 0
dashboard: control-room 0, brutalist 0, swiss 0, terminal 0, pastel 0

unconfiguredGoogleNotice: "Google sign-in is not configured yet. Add the Google OAuth client ID and secret to the API environment, then restart the server."
loginH1Fonts: ["Montserrat Variable"]   loginCardRadii: ["35px"]   loginH1Transforms: ["none"]
dashBackgrounds: 5 distinct   dashH1Fonts: 5 distinct   dashboardOverflowX: all false   mobileDashboardOverflowX: all false
themeAfterReload: { expected: "pastel", actual: "pastel", stored: "pastel", fabVisible: true }
switcherOpenFocus: "Close design styles"   switcherCloseFocus: "theme-switcher__fab"   switcherOutsideClickCloses: true
```

4. **How it was used (accepted, modified, rejected; bugs found and fixed):**
   - **Accepted:** the five themes, the temporary floating switcher, the social-button login without Demo Access, the backend OAuth flow with tests, and the documentation/report updates.
   - **Modified/fixed during the session (issues in AI-generated output):**
     - **Login structure had to be pinned against the new type tokens:** brutalist and terminal set global heading casing/leading tokens (`text-transform: uppercase` etc.), which initially would have restyled the login headings; explicit `.login-page h1, .login-page h2` overrides restore Montserrat's normal-case/line-height so login only changes colour, verified across all five themes.
     - **Dark-theme login submit contrast:** the original submit button used login-ink as background with panel text as foreground; under themes where login ink is light (terminal) that would be light-on-light. Dedicated `--login-submit-bg/ink/hover`, `--login-social-*`, `--login-field-focus-bg` tokens were introduced and checked.
     - **Pastel palette failed early contrast checks:** the Studio Pastel tones were adjusted until the full token-pair script passed (final `30/30`; see `docs/theme-contrast-report.json`).
     - **Stale tests:** `LoginView.spec.ts` still asserted the removed Demo Access panel/`inert` behaviour and failed; it was rewritten for the new social buttons, unconfigured-provider notice, provider-status failure, and login flow, and new store/util specs were added (no assertions were weakened).
     - **Screenshot bookkeeping:** the first mobile dashboard capture ended on the last selected theme (`pastel`) while its filename implied the default; it was replaced with the Control Room capture. The old `login-demo-panel.png`/`login-mobile-demo.png` (which showed removed UI) were deleted and `login-error.png` was re-captured from the current login page. The theme run also rewrote `dashboard-desktop.png`/`login.png`/`login-mobile.png` so they match the current UI (with the temporary pill visible).
     - **Build sanity:** after the token rename, `npm run lint`, `npm run typecheck`, and `npm run build` were run and passed; `npm run build` emits the additional Fontsource font files (the CSS bundle grew to 66.99 kB / 14.03 kB gzip; JS 137.59 kB / 48.05 kB gzip).
   - **Rejected/deferred:** a live OAuth round-trip against Google/GitHub was not attempted because the owner will supply API keys later; the Impeccable setup files (`.github/`, `.impeccable/`, `frontend/PRODUCT.md`) were left uncommitted as before. The four new themes are complete; no placeholder visual was left in.
   - **Human involvement:** the owner supplied the brief only; all theme definitions, OAuth code, tests, and screenshots were produced by the assistant in this session. The owner should review the theme directions and add real OAuth credentials before enabling social login.

### Entry 6 — Fix Shop Floor, remove preview scaffolding, restore the login slide for social sign-in

1. **Tool and context:** Same AI assistant and session (Copilot SDK in VS Code) with the Impeccable skill loaded (`reference/craft-floor.md` was read again before the UI edits). Context: the owner chose the **Shop Floor** style from the five previews, asked to remove all temporary preview tooling, and asked that the Google/GitHub sign-in buttons only appear after clicking a button that plays the owner's original LoginPage slide animation (the owner attached the shared browser page `Login Page — https://signinmockup.web.app/`; the mockup's `index.html`, `style.css`, and `script.js` were re-read from `C:\Users\Ammar\Desktop\Code\LoginPage\public` and the earlier sliding-panel implementation from commit `b9c4fa4` was used as the starting point).
2. **Exact prompt (verbatim):**

```text
1.ok i would like to use shop floor style i will tweak it later just remove all the temp stuff .
2. i would like the sign in with google or github to be shown only when use click a button that will use the animation that i created now it dont use that
```

(The message also carried the shared browser page `Login Page (https://signinmockup.web.app/)` as an attachment.)

3. **Output (long output — summarized, with key results verbatim):**
   - **Summary (clearly marked as a summary):** Collapsed `frontend/src/styles/tokens.css` to one `:root` token block containing the Shop Floor palette, typography, spacing, and login colours, and deleted all `[data-theme]` blocks. Removed the temporary preview infrastructure completely: `ThemeSwitcher.vue`, `stores/theme.ts`, `stores/__tests__/theme.spec.ts`, the `<ThemeSwitcher />` mount in `App.vue`, the `index.html` pre-paint theme script and `data-theme` usage, `useThemeStore` from `main.ts`, and the five unused Fontsource packages (`archivo`, `fredoka`, `inter`, `nunito`, `space-grotesk`); `index.html` now declares `color-scheme: light` and `theme-color: #ffd60a`. Rebuilt `LoginView.vue` around the mockup's actual sliding structure: a `.login-card` carrying an `is-social` class holds a `.login-panel--signin` password form, a `.login-panel--social` social panel (hidden/inert initially), and the `.login-toggle-wrap`/`.login-toggle` gradient overlay with "Hello, Manager! / **Social Sign In**" (right) and "Welcome Back! / Sign In" (left) toggle panels. The CSS is the mockup's animation (panels and toggle `transition: all 0.6s ease-in-out`, toggle container `0.5s` with radius flip `180px 0 0 120px` → `0 180px 120px 0` and `translateX(-100%)`, the `login-panel-move` z-index/opacity keyframe, `translateX(±100%)` panel slides); `inert` is applied to inactive panels and focus moves to the first social button on reveal and back to the username field on return. On narrow screens the gradient panel is hidden, the social panel is `display: none` until the in-form "Sign in with Google or GitHub" switch is clicked, and "Back to sign in" swaps back. The OAuth buttons live only in the social panel (`LoginSocialButtons.vue`), keeping the earlier `role="alert"` notices for unconfigured/unavailable providers and the real backend OAuth flow unchanged. Rewrote the `LoginView` tests for the hidden-first/slide behaviour (8 tests in that file) and removed the theme-store tests. Re-ran the full headless-Edge verification and refreshed every screenshot; regenerated `docs/axe-report.json`, `docs/login-axe-report.json`, `docs/verification.json`, and a new `docs/contrast-report.json`; deleted the obsolete theme reports and `docs/screenshots/themes/`.
   - **Key outputs verbatim** (final `npm test` run after the change):

```text
> @sudu/backend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/backend

 Test Files  9 passed (9)
      Tests  97 passed (97)
   Start at  22:04:14
   Duration  1.05s (import 63%, transform 19%, tests 17%, worker 1%)

> @sudu/frontend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/frontend

 Test Files  7 passed (7)
      Tests  48 passed (48)
   Start at  22:04:16
   Duration  1.70s (environment 89%, import 4%, tests 3%, transform 3%, worker 2%)
```

```text
contrast: {"pairs":31,"passed":31,"failed":0,"skipped":0}

axe (passes / violations / incomplete):
login 36/0/color-contrast:3   loginSocial 32/0/color-contrast:3   dashboard 47/0/color-contrast:9
createOrderDialog 26/0/-      emptyState 38/0/color-contrast:5    errorState 36/0/color-contrast:5
loginMobile 36/0/-            loginSocialMobile 32/0/-            dashboardMobile 44/0/color-contrast:17

noSwitcherOnLogin: true   noDataThemeAttribute: true   noThemeStorage: null
initialPanel: { socialActive: false, signinInert: false, socialInert: true, socialOpacity: "0", toggleLeftInert: true, toggleRightInert: false, triggerText: "Social Sign In", socialButtonsInDom: 2, socialButtonsInsideSignin: 0 }
loginOpenTabWalk: skip-link → login-username → login-password → login-field__toggle → login-submit → login-toggle-button ("Social Sign In") → body
socialButtonsReachableWhenHidden: false   hiddenSignInReachableInSocial: false
afterSlide: { socialActive: true, signinInert: true, socialInert: false, toggleLeftInert: false, toggleRightInert: true, socialOpacity: "1", socialZIndex: "5", socialTransform: "matrix(1, 0, 0, 1, 480, 0)", signinTransform: "matrix(1, 0, 0, 1, 480, 0)", toggleWrapTransform: "matrix(1, 0, 0, 1, -480, 0)", toggleWrapRadius: "0px 180px 120px 0px", toggleTransform: "matrix(1, 0, 0, 1, 480, 0)", socialAnimation: "login-panel-move-dca9db2b", focusedClass: "social-btn", focusedText: "Sign in with Google" }
unconfiguredGoogleNotice: "Google sign-in is not configured yet. Add the Google OAuth client ID and secret to the API environment, then restart the server."
afterSlideBack: { socialActive: false, signinInert: false, socialInert: true, signinTransform: "none", socialOpacity: "0", focusedId: "login-username" }
mobileLogin: { signinDisplay: "flex", socialDisplay: "none", toggleWrapDisplay: "none", switchVisible: true, switchText: "Sign in with Google or GitHub", socialButtonsVisible: 0, overflowX: false }
mobileSocial: { signinDisplay: "none", socialDisplay: "flex", buttons: ["Sign in with Google", "Sign in with GitHub"], overflowX: false }
dashboard: { heading: "PRODUCTION ORDERS", bodyBg: "rgb(255, 214, 10)", h1Font: "Anton", h1Transform: "uppercase", hasSwitcher: false, hasDataTheme: false, overflowX: false }
```

4. **How it was used (accepted, modified, rejected; bugs found and fixed):**
   - **Accepted:** Shop Floor as the single fixed style, removal of every temporary preview element, the "Social Sign In" trigger and the mockup slide animation revealing the Google/GitHub buttons, and the narrow-screen switch behaviour.
   - **Modified/fixed during the session (issues in AI-generated output):**
     - **Buttons touching in the first capture:** the first social-panel screenshot showed the Google and GitHub buttons stacked with no gap because `LoginSocialButtons.vue` renders two sibling buttons and `.login-social` was a plain block; added `display: flex; flex-direction: column; gap: 0.6rem` to `.login-social`, then re-ran the full browser pass and re-captured the screenshots.
     - **Verification harness mistakes (temp script, not app code):** the first run passed `login-error` without `.png` to Playwright's screenshot (unsupported MIME) and the next assumed intercepted empty/error reloads would return to the login page; with `/api/orders` mocked to return `200`/`500` the app correctly renders the empty state or error banner directly on load (`auth.setNotRequired()` / load error while checking), so the script was corrected to wait for those states instead of signing in. Also stopped two stale dev-server processes (old Vite PID 30412 and API PID 828) that survived the previous session's detached stop before starting a clean `npm run dev`.
     - **Login typography under Shop Floor headings:** the global heading token now uppercases headings (Anton/uppercase), so the existing `.login-page h1, .login-page h2` override (Montserrat, normal casing, 1.15 line-height) was kept to hold the login layout unchanged while only colours follow Shop Floor.
     - **Stale tests removed/updated:** the theme-store test file was deleted with the store; `LoginView.spec.ts` was rewritten around the sliding state machine (initial hidden/inert social panel, class + inert swaps, focus moves, Tab reachability, narrow-screen switches) instead of the previous always-visible buttons.
     - **Docs cleanup:** the first rewrite of the project tree accidentally duplicated a test row; the tree and reports were corrected to the final file set (old theme screenshots and theme JSON reports deleted; new `docs/verification.json` and `docs/contrast-report.json` added; `docs/axe-report.json` and `docs/login-axe-report.json` regenerated from the current Shop Floor runs).
   - **Rejected/deferred:** keeping any theme switcher or saved preference was rejected per the request (all removed). The mobile breakpoint uses display swapping rather than the spatial slide (documented limitation). A live Google/GitHub round-trip is still deferred until the owner supplies OAuth keys; the backend flow remains tested with a mocked provider `fetch`.
   - **Human involvement:** the owner chose Shop Floor and provided the original LoginPage animation reference via the shared browser page; all code, tests, verification, screenshots, and docs were produced by the assistant in this session. The owner should review/tweak the Shop Floor tokens and add OAuth credentials before enabling social login.

### Entry 7 — Account registration (Create Account) referring to the LoginPage mockup

1. **Tool and context:** Same AI assistant and session (Copilot SDK in VS Code) with the Impeccable skill loaded. Context: the owner asked to add a register function referring to `https://signinmockup.web.app/` (the owner's LoginPage mockup, whose Sign Up panel has Name, Email, Password, an eye toggle, a Terms & Conditions checkbox, and a "Sign Up" button, revealed by the same slide animation). The attachment note said no browser pages were currently shared, so the mockup source in `C:\Users\Ammar\Desktop\Code\LoginPage\public` (`index.html`, `style.css`, `script.js`) was re-read for the Sign Up structure and the existing Shop Floor / sliding-panel build was extended.
2. **Exact prompt (verbatim):**

```text
add a register function refer to https://signinmockup.web.app/
```

(The message carried a Browser Pages attachment stating "No browser pages are currently shared with you.")

3. **Output (long output — summarized, with key results verbatim):**
   - **Summary (clearly marked as a summary):** Built registration end to end. **Backend:** added a `users` table to the idempotent schema (`id`, `name`, case-insensitive unique `email` via `COLLATE NOCASE`, `password_hash`, `created_at`), a `user.repository.ts` (parameterized SQL, unique-constraint race → null), `EmailTakenError` (`409 EMAIL_TAKEN`), `createAuthService({ config, users, clock })` with `register()` (trims name, lowercases email, rejects the configured demo username, hashes with bcrypt at `BCRYPT_ROUNDS` default 10, inserts, returns `{ token, tokenType, expiresIn, user }`) and email-aware `login()` (demo username or registered email). Added `POST /api/auth/register` with Zod validation and friendly per-field messages (name 1–80 chars; email format ≤ 254; password 8–72 chars and ≤ 72 UTF-8 bytes), unknown fields stripped, a `REGISTER_RATE_LIMIT_MAX` (default 5) limiter, and the endpoint only mounted when auth is configured. Config gained `BCRYPT_ROUNDS` (4–15) and `REGISTER_RATE_LIMIT_MAX`; `.env.example` documents both. **Frontend:** added `registerRequest`, an `auth.register` store action with `isRegistering` and a discriminated outcome that maps `422` details and `409 EMAIL_TAKEN` onto Name/Email/Password fields; rebuilt `LoginView.vue` as a three-panel sliding card (`signin` default, `register`, `social`) using the same mockup animation. The gradient panel now offers **Create Account** and **Social Sign In**; clicking **Create Account** slides to the **Create Account** panel (title "Create Account", fields Name / Email / Password with an eye toggle for both password fields, submit "Create Account", client-side validation, server field errors, "Back to sign in"), and the moved black panel / mobile switches return to Sign In. The sign-in label is now "Username or email". Only the active panel is interactive; the other two and the inactive toggle panel are `inert`, and focus moves to `register-name`, the first social button, or `login-username` on each transition. The mockup's Terms & Conditions checkbox was omitted (no terms page) and "Remember me" / "Forgot your password?" remain absent. **Tests and docs:** added `backend/tests/register.test.ts` (14 tests) and two config tests; rewrote/extended `LoginView.spec.ts` (now 13 tests) and `auth.spec.ts` (now 7 tests); ran the full headless-Edge verification with a live registration, duplicate-email conflict, registered-email login, manager login, mobile register panel, refreshed screenshots, and regenerated `docs/axe-report.json`, `docs/login-axe-report.json`, and `docs/verification.json`.
   - **Key outputs verbatim** (final `npm test` run after the change):

```text
> @sudu/backend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/backend

 Test Files  10 passed (10)
      Tests  111 passed (111)
   Start at  22:19:00
   Duration  1.08s (import 68%, tests 25%, transform 4%, worker 2%)

> @sudu/frontend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/Ammar/Desktop/Code/sudu/frontend

 Test Files  7 passed (7)
      Tests  56 passed (56)
   Start at  22:19:02
   Duration  1.65s (environment 88%, import 5%, tests 4%, worker 2%, transform 1%)
```

```text
axe (passes / violations / incomplete nodes):
login 36/0/4   loginSocial 32/0/3   loginRegister 36/0/6   loginRegisterValidation 36/0/6   loginRegisterDuplicate 36/0/6
dashboard 47/0/9   createOrderDialog 26/0/0   emptyState 38/0/5   errorState 36/0/5
loginMobile 36/0/0   loginRegisterMobile 36/0/0   loginSocialMobile 32/0/0   dashboardMobile 44/0/17

initialPanel: { classes: ["login-card"], signinInert: false, registerInert: true, socialInert: true, toggleLeftInert: true, toggleRightInert: false, registerOpacity: "0", socialOpacity: "0" }
initialToggleButtons: ["Create Account", "Social Sign In"]
initialMobileActions: ["Create an account", "Sign in with Google or GitHub"]
hiddenPanelsReachableOnOpen: false   hiddenPanelsReachableOnRegister: false
registerPanelState: { signinInert: true, registerInert: false, socialInert: true, toggleLeftInert: false, toggleRightInert: true, registerOpacity: "1", socialOpacity: "0", signinTransform: "matrix(1, 0, 0, 1, 480, 0)", toggleWrapTransform: "matrix(1, 0, 0, 1, -480, 0)", toggleWrapRadius: "0px 180px 120px 0px", focusedId: "register-name" }
registerLabels: { title: "Create Account", name: "Name", email: "Email", password: "Password", submit: "Create Account", hasTermsCheckbox: false, hasBackSwitch: "Back to sign in" }
registerValidation: { nameError: "Name is required.", emailError: "Email is required.", passwordError: "Password is required.", nameInvalid: "true", nameDescribedBy: "register-name-error", focusedId: "register-name" }
registeredAndSignedIn: { heading: "Production Orders", userChip: "Jane Doe", bodyBg: "rgb(255, 214, 10)", tableVisible: true, registerPanelGone: true }
duplicateEmail: { emailError: "An account with this email already exists.", emailInvalid: "true", focusedId: "register-email", alertShown: false, stillOnRegister: true }
registeredEmailLogin: { heading: "Production Orders", userChip: "e2e.<timestamp>@example.com", ordersLoaded: true }
mobileRegister: { signinDisplay: "none", registerDisplay: "flex", focusedId: "register-name", overflowX: false }
```

4. **How it was used (accepted, modified, rejected; bugs found and fixed):**
   - **Accepted:** the three-panel slide (Sign In ↔ Create Account ↔ Social Sign In), the Create Account form modelled on the mockup, auto sign-in after registration, email-or-username login, bcrypt-hashed persisted accounts, and field-level error mapping.
   - **Modified/fixed during the session:**
     - **TypeScript/oxc build failure:** `RegisterResult` was first declared as `interface RegisterResult extends LoginResponse['data']`, which TypeScript rejected with `TS2499` and Vite's oxc transform failed to parse (`An interface can only extend an identifier/qualified-name with optional type arguments`); changed to a type alias intersection `LoginResponse['data'] & { user: { name: string; email: string } }`, after which typecheck, tests, and build passed.
     - **Terms checkbox omitted:** the mockup's "I agree to the Terms & Conditions" checkbox was not ported because the project has no terms document or page; the omission is recorded in the README rather than faking a link.
     - **Login wording:** the sign-in field label, placeholder, and client validation message changed from "Username" to "Username or email" so registered users know their email works; the API request field stays `username` for contract compatibility.
     - **Dev-server check:** the long-running dev API was probed with an empty `POST /api/auth/register` before browser verification to confirm the new route and validation were live (returned `422` with the three field details), and the browser run's live registration then confirmed migration, hashing, duplicate detection, and email login against the real SQLite database.
     - **Screenshot/report refresh:** `login.png`, `login-social.png`, `login-error.png`, `login-mobile.png`, `login-social-mobile.png`, dashboard, dialog, empty, and error screenshots were re-captured because the sign-in screen's overlay and mobile switches changed; new `login-register*.png` screenshots were added; `docs/axe-report.json`, `docs/login-axe-report.json`, and `docs/verification.json` were regenerated. `docs/contrast-report.json` is unchanged because no colour tokens changed.
   - **Rejected/deferred:** email verification, password reset/change, account deletion, CAPTCHA, invite-only access, roles/per-user data ownership, and Terms acceptance were not built (documented as limitations). The mobile breakpoint still swaps panels via display state rather than the spatial slide. A live Google/GitHub round-trip remains deferred until OAuth keys exist.
   - **Human involvement:** the owner supplied the registration request and mockup reference only; all backend, frontend, tests, verification, screenshots, and docs changes were produced by the assistant in this session. The owner should review the registration rules (especially that registration is open and every account has the manager role) before exposing the API publicly.

### Other tools

- Temporary Playwright-core + axe-core scripts were written by the assistant in the system temp directory (not committed): `verify-register.mjs` (login/social/register slide states, `inert` + Tab walks, client validation, live registration, duplicate-email conflict, registered-email login, manager login, dashboard/dialog/empty/error states, mobile sign-in/register/social panels, screenshots, and axe runs). `contrast-shopfloor.mjs` from the previous session produced `docs/contrast-report.json` (unchanged tokens this round). No other AI tools or external AI services were used for any part of this repository during this session.
- The Impeccable design skill setup files were removed from the workspace after the design work was completed; no coding-agent helper files remain in the repository.

---

## Project structure

```text
/
├── README.md
├── .env.example
├── .gitignore
├── .nvmrc
├── .prettierignore
├── .prettierrc.json
├── eslint.config.mjs
├── package.json
├── package-lock.json
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── src/
│   │   ├── app.ts
│   │   ├── server.ts
│   │   ├── config.ts
│   │   ├── errors.ts
│   │   ├── logger.ts
│   │   ├── db/
│   │   │   ├── connection.ts
│   │   │   ├── migrate.ts
│   │   │   ├── schema.ts
│   │   │   └── seed.ts
│   │   ├── lib/
│   │   │   └── calendarDate.ts
│   │   ├── middleware/
│   │   │   ├── errorHandler.ts
│   │   │   ├── notFound.ts
│   │   │   ├── rateLimit.ts
│   │   │   └── requestLogger.ts
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   │   ├── auth.controller.ts
│   │   │   │   ├── auth.middleware.ts
│   │   │   │   ├── auth.routes.ts
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── oauth.controller.ts
│   │   │   │   ├── oauth.routes.ts
│   │   │   │   ├── oauth.service.ts
│   │   │   │   └── user.repository.ts
│   │   │   └── orders/
│   │   │       ├── order.controller.ts
│   │   │       ├── order.repository.ts
│   │   │       ├── order.routes.ts
│   │   │       ├── order.schema.ts
│   │   │       ├── order.service.ts
│   │   │       └── priority.ts
│   │   └── scripts/
│   │       └── hashPassword.ts
│   └── tests/
│       ├── auth.test.ts
│       ├── calendarDate.test.ts
│       ├── config.test.ts
│       ├── helpers.ts
│       ├── oauth.test.ts
│       ├── orders.create.test.ts
│       ├── orders.list.test.ts
│       ├── orders.update.test.ts
│       ├── persistence.test.ts
│       ├── priority.test.ts
│       └── register.test.ts
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── public/
│   │   └── favicon.svg
│   └── src/
│       ├── App.vue
│       ├── main.ts
│       ├── api/
│       │   ├── auth.ts
│       │   ├── client.ts
│       │   └── orders.ts
│       ├── components/
│       │   ├── AppHeader.vue
│       │   ├── CreateOrderForm.vue
│       │   ├── DueDate.vue
│       │   ├── EmptyState.vue
│       │   ├── ErrorBanner.vue
│       │   ├── LoginSocialButtons.vue
│       │   ├── LoginView.vue
│       │   ├── OrderCardList.vue
│       │   ├── OrdersTable.vue
│       │   ├── StatusPill.vue
│       │   ├── SummaryStrip.vue
│       │   └── __tests__/
│       │       ├── LoginView.spec.ts
│       │       └── OrdersTable.spec.ts
│       ├── stores/
│       │   ├── auth.ts
│       │   ├── orders.ts
│       │   └── __tests__/
│       │       ├── auth.spec.ts
│       │       └── orders.spec.ts
│       ├── styles/
│       │   ├── base.css
│       │   └── tokens.css
│       ├── types/
│       │   └── order.ts
│       ├── utils/
│       │   ├── calendarDate.ts
│       │   ├── jwt.ts
│       │   ├── oauthRedirect.ts
│       │   ├── priority.ts
│       │   ├── sorting.ts
│       │   ├── transitions.ts
│       │   └── __tests__/
│       │       ├── calendarDate.spec.ts
│       │       ├── oauthRedirect.spec.ts
│       │       └── priority.spec.ts
└── docs/
    ├── axe-report.json
    ├── contrast-report.json
    ├── login-axe-report.json
    ├── verification.json
    └── screenshots/
        ├── create-order-dialog.png
        ├── dashboard-desktop.png
        ├── dashboard-mobile.png
        ├── empty-state.png
        ├── error-state.png
        ├── login-error.png
        ├── login-mobile.png
        ├── login-register-duplicate.png
        ├── login-register-mobile.png
        ├── login-register-validation.png
        ├── login-register.png
        ├── login-social-mobile.png
        ├── login-social-not-configured.png
        ├── login-social.png
        └── login.png
```

Generated or local-only paths are not committed: `node_modules/`, `dist/`, `coverage/`, `data/` (SQLite files), `.env`, and temporary verification files. Coding-agent helper files and AI artifact helpers were removed from the workspace; `README.md` is the only remaining Markdown file.
