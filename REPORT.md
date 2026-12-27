# BookFlow Verification Report

Branch: `chore/pro-readme`

## Summary of Changes

1. **Booking validation & concurrency protection** (failing tests written first, then fixed):
   - Added `server/utils/validation.js` with strict validation for ObjectIds, real calendar dates (`YYYY-MM-DD`), 24-hour times (`HH:MM`), email format, timezone-aware past date/time checks, and weekday lookup.
   - Added `server/models/BookingLock.js` implementing a per-`(owner, date)` lease lock via atomic `findOneAndUpdate` and unique index `{ owner: 1, date: 1 }`. Works on standalone MongoDB as well as replica sets.
   - Added partial unique index `{ owner: 1, date: 1, startTime: 1 }` (`status: 'confirmed'`) on `server/models/Booking.js` for database-level defense-in-depth against exact-slot duplicates.
   - Updated `server/routes/bookings.js` to validate all inputs, reject bookings outside business availability, reject unavailable override dates, reject past bookings, and acquire the lock before checking overlap and creating a booking.
   - Extracted `server/app.js` from `server/server.js` for testability without changing runtime startup behavior.

2. **Security hardening**:
   - Replaced all `res.status(500).json({ error: err.message })` responses with generic `{ error: 'Internal server error' }` while logging details server-side, and added a global Express error handler.
   - Restricted CORS in `server/app.js` to origins listed in `CORS_ORIGINS` / `CLIENT_URL` (defaulting to `http://localhost:5173` and `http://127.0.0.1:5173`).
   - Added `express-rate-limit` on `/api/auth/login`, `/api/auth/signup` (`AUTH_RATE_LIMIT_MAX`, default 20/15min), and `/api/bookings/public` (`PUBLIC_BOOKING_RATE_LIMIT_MAX`, default 30/15min).
   - Added configurable `TRUST_PROXY` support in `server/app.js` (default `false`; kept at `1` in `docker-compose.yml` because nginx-proxied users share the proxy IP when `TRUST_PROXY` is `0`/`false`). Bound Docker Compose server port to `127.0.0.1:5001:5001` for local use only so external clients cannot bypass nginx and spoof `X-Forwarded-For`.
   - Removed all usage of `req.headers.origin` when creating Stripe Checkout and Billing Portal redirect URLs; redirect URLs now come from a validated `CLIENT_URL` environment variable (`server/routes/billing.js`).
   - Added `isValidObjectId` checks on `:id` routes in `services.js` and `bookings.js`.

3. **Dependency audit (`npm audit fix` without `--force`)**:
   - Ran `npm audit fix` (without `--force`) in root (`/`), `server/`, and `client/`.

4. **CI, lint, tests, and Playwright E2E**:
   - Added ESLint flat configs (`server/eslint.config.js`, `client/eslint.config.js`) and `lint` scripts.
   - Added `server/tests/bookings.test.js` (12 tests) and `server/tests/security.test.js` (7 tests, including 2 `TRUST_PROXY` rate-limiting tests) using `node:test` and `supertest`.
   - Added `EMAIL_TRANSPORT=mock` support in `server/utils/email.js` and injectable Stripe client (`setStripeClient`) in `server/routes/billing.js`.
   - Added `playwright.config.js` and `e2e/booking.spec.js` (2 tests: demo owner sign-in and full public booking flow with mocked email/Stripe).
   - Added `.github/workflows/ci.yml` running against `mongo:7`.

5. **Docker Compose, seed script, demo video, and README**:
   - Added `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, `.dockerignore` files, and `docker-compose.yml`.
   - Added idempotent `server/scripts/seed.js` (`demo@bookflow.local` / `demo1234`, slug `demo-studio`, 2 services, Mon–Fri 09:00–17:00 UTC availability).
   - Recorded `demo/demo.mp4` (~60s, 1280x720, under 10 MB) from the seeded app using Playwright with mocked email and Stripe.
   - Restructured `README.md` with CI badge, demo video, features, quick start, Mermaid architecture diagram, tech stack, environment variables, tests, limitations, roadmap, author, and license statement.

## Verified

- **Failing tests before fix:** `node --test tests/bookings.test.js` failed 12/12 (invalid inputs returned `201` or `500`; 10 concurrent identical requests created 5 bookings; 4 concurrent overlapping requests created 2 bookings).
- **Tests after fix:** `npm test` passed 19/19 (12 booking validation/concurrency + 7 security hardening including `TRUST_PROXY=1` per-IP rate limiting and disabled `TRUST_PROXY` spoof protection).
- **Lint:** `npm run lint` passed with 0 errors and 0 warnings across `server/` and `client/`.
- **Client build:** `npm run build` succeeded (`vite build`).
- **Playwright E2E:** `npm run test:e2e` passed 2/2 against the seeded app with `EMAIL_TRANSPORT=mock` and mocked Stripe checkout route.
- **Root `npm audit fix`:** Resolved to 0 vulnerabilities (`found 0 vulnerabilities`).
- **Docker Compose config & smoke test:** Verified `docker compose config --quiet`, `docker compose up --build -d`, `/api/health`, `docker compose exec -T server npm run seed`, and `/api/bookings/public/demo-studio` through nginx proxy.
- **Note on `LICENSE`:** Intentionally not added per instruction.
- **Note on `dev.log`:** Left untracked and not committed per instruction.

## Unverified / Remaining Items

1. **Remaining `npm audit` vulnerabilities (without `--force`):**
   - **Root (`/`):** **0 vulnerabilities** after running `npm audit fix`.
   - **`server/`:** **7 vulnerabilities** (2 moderate, 2 high, 3 critical):
     - `@mapbox/node-pre-gyp` (high, transitive via `bcrypt@5.1.1`)
     - `tar` (critical, transitive via `@mapbox/node-pre-gyp`)
     - `express` (moderate, direct)
     - `qs` (moderate, transitive via `express`)
     - `mongodb` (critical, transitive via `mongoose`; fix requires breaking upgrade to `mongoose@9.13.6`)
     - `mongoose` (critical, direct; fix requires breaking upgrade to `mongoose@9.13.6`)
     - `nodemailer` (high, direct; fix requires breaking upgrade to `nodemailer@11.2.0`)
   - **`client/`:** **4 vulnerabilities** (2 moderate, 1 high, 1 critical):
     - `esbuild` (moderate, transitive via `vite`; fix requires breaking upgrade to `vite@8.4.6`)
     - `vite` (critical, direct; fix requires breaking upgrade to `vite@8.4.6`)
     - `react-router` (high, transitive via `react-router-dom`; fix requires breaking upgrade to `react-router-dom@7.18.8`)
     - `react-router-dom` (moderate, direct; fix requires breaking upgrade to `react-router-dom@7.18.8`)
2. **Real Stripe integration:** Live Stripe Checkout sessions, Billing Portal sessions, and webhook signature verification were **not** tested against real Stripe API keys or Stripe CLI.
3. **Real SMTP email delivery:** Live SMTP delivery via Nodemailer was **not** tested; tests and CI use `EMAIL_TRANSPORT=mock`.
4. **Reverse-proxy / production deployment:** HTTPS termination, blocking direct external access to port `5001` behind nginx (so clients cannot spoof `X-Forwarded-For` directly to Express), matching `TRUST_PROXY` to the production proxy hop count, production `JWT_SECRET` rotation, and production MongoDB Atlas / replica set configuration were **not** tested.
5. **Concurrent booking lock under multi-node load:** The `BookingLock` mutex was verified against a single local MongoDB instance with 10 concurrent identical and 4 overlapping requests; it has **not** been load-tested across multiple server replicas or under high contention.
6. **UI/Design changes:** No UI changes were made in this PR; therefore no `DESIGN.md` was required.

---

# Customer self-service links

Branch: `feat/customer-self-service`

## Changes

- Private link per booking to view, reschedule, or cancel; `.ics` calendar download and email attachment.
- Emails to both sides when a booking is rescheduled or cancelled by the customer, and to the customer when the owner cancels.
- Fixed: customer names were placed in emails without HTML escaping.
- Fixed: a non-text `customerEmail` returned 500 instead of 400.
- Fixed: the earliest selectable date used UTC instead of the business timezone.
- Moved slot, availability, and lock code into shared helpers so new bookings and rescheduling follow the same rules.

## How it was checked

- `server/tests/manage.test.js` and `server/tests/calendar.test.js` were pushed first and failed in CI, then the feature was added.
- CI runs lint, server tests against MongoDB 7, the client build, and the Playwright flows.
- The new page was viewed at 360px and 1280px wide with mocked API data.

## Unverified

- Real email delivery, and how each email app shows the calendar attachment.
- Importing the calendar file into Google Calendar, Apple Calendar, or Outlook.
- Behaviour with several server copies under load.
- The demo video was recorded before this feature and does not show it.
