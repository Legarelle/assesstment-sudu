# Deploying to Cloudflare Workers

This repository can deploy the Vue dashboard and its API together: Cloudflare serves the built frontend as static assets, routes `/api/*` to a Worker, and stores orders and accounts in D1. The existing Express/SQLite backend remains available for local development and tests.

## 1. Create a D1 database

Install the project dependencies and authenticate Wrangler:

```sh
npm install
npx wrangler login
npx wrangler d1 create sudu-orders
```

Copy the `database_id` from Wrangler's output into `wrangler.jsonc`, replacing the all-zero placeholder. Do not deploy while the placeholder remains.

## 2. Configure authentication before the first deployment

The Worker intentionally refuses API requests from non-local hosts until `AUTH_USERNAME`, `AUTH_PASSWORD_HASH`, and `JWT_SECRET` are configured. This prevents a fresh deployment from exposing order data without authentication.

Create a bcrypt hash locally:

```sh
npm run hash-password -- "choose-a-strong-password"
```

In the Cloudflare dashboard, open the Worker settings and add:

- `AUTH_USERNAME` as a variable.
- `AUTH_PASSWORD_HASH` and `JWT_SECRET` as encrypted secrets. Generate a random secret of at least 32 characters; do not reuse the password.

Alternatively, after the Worker has been created, add the values with `npx wrangler secret put AUTH_PASSWORD_HASH` and `npx wrangler secret put JWT_SECRET`, and add `AUTH_USERNAME` as a Worker variable. Set secrets in the production environment, not in this repository.

Optional bindings can be configured later:

- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` enable social sign-in. Set `OAUTH_CALLBACK_BASE_URL` to the deployed origin and register `/api/auth/oauth/google/callback` or `/api/auth/oauth/github/callback` with the provider.
- `GEMINI_API_KEY` enables document extraction.
- `CORS_ORIGIN` is a comma-separated allowlist for a separately hosted frontend. It can remain unset for the same-origin deployment.
- `JWT_TTL_SECONDS`, `BCRYPT_ROUNDS`, `GEMINI_MODEL`, and `DOCUMENT_UPLOAD_MAX_BYTES` are optional configuration values.

## 3. Apply the D1 migrations

The migrations create the schema and insert the five generic demo orders:

```sh
npm run cf:migrate:remote
```

This migration runs once per D1 database. It does not create a default user or password.

## 4. Build and deploy

For a local Worker preview using Wrangler's local D1:

```sh
npm run cf:migrate:local
npm run cf:dev
```

For a direct deployment:

```sh
npm run cf:build
npm run cf:deploy
```

Cloudflare Workers Builds can also deploy from GitHub. Connect this repository, use the repository root as the project root, set the build command to `npm run cf:build`, and the deploy command to `npm run cf:deploy`. Keep preview deployments disabled until a separate preview D1 database and its own secrets are configured.

The `assets` configuration serves the Vue single-page app, while `/api/*` always reaches the Worker. The frontend can therefore use its existing same-origin API paths without a separate API URL or CORS setup.

## Operational notes

- Cloudflare rate-limit bindings apply per-minute limits at the edge; the local Express backend uses its existing 15-minute window.
- Use a separate D1 database for preview/staging. Do not point preview builds at production data.
- For a data backup, use Wrangler's D1 export command before schema changes or major releases.
- `npm test` and `npm run typecheck` continue to cover the existing local backend and frontend. `npm run cf:dev` is the integration smoke test for the Worker and local D1 bindings.
