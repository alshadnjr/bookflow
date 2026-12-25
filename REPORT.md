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
   - Removed all usage of `req.headers.origin` when creating Stripe Checkout and Billing Portal redirect URLs; redirect URLs now come from a validated `CLIENT_URL` environment variable (`server/routes/billing.js`).
   - Added `isValidObjectId` checks on `:id` routes in `services.js` and `bookings.js`.

3. **Dependency audit (`npm audit fix` without `--force`)**:
   - Ran `npm audit fix` (without `--force`) in both `server/` and `client/`.

4. **CI, lint, tests, and Playwright E2E**:
   - Added ESLint flat configs (`server/eslint.config.js`, `client/eslint.config.js`) and `lint` scripts.
   - Added `server/tests/bookings.test.js` (12 tests) and `server/tests/security.test.js` (5 tests) using `node:test` and `supertest`.
   - Added `EMAIL_TRANSPORT=mock` support in `server/utils/email.js` and injectable Stripe client (`setStripeClient`) in `server/routes/billing.js`.
   - Added `playwright.config.js` and `e2e/booking.spec.js` (2 tests: demo owner sign-in and full public booking flow with mocked email/Stripe).
   - Added `.github/workflows/ci.yml` running against `mongo:7`.

5. **Docker Compose, seed script, and README**:
   - Added `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, and `docker-compose.yml`.
   - Added idempotent `server/scripts/seed.js` (`demo@bookflow.local` / `demo1234`, slug `demo-studio`, 2 services, Mon–Fri 09:00–17:00 UTC availability).
   - Added `README.md` with factual setup and verification instructions (no invented features, screenshots, or metrics).

## Verified

- **Failing tests before fix:** `node --test tests/bookings.test.js` failed 12/12 (invalid inputs returned `201` or `500`; 10 concurrent identical requests created 5 bookings; 4 concurrent overlapping requests created 2 bookings).
- **Tests after fix:** `npm test` passed 17/17 (12 booking validation/concurrency + 5 security hardening).
- **Lint:** `npm run lint` passed with 0 errors and 0 warnings across `server/` and `client/`.
- **Client build:** `npm run build` succeeded (`vite build`).
- **Playwright E2E:** `npm run test:e2e` passed 2/2 against the seeded app with `EMAIL_TRANSPORT=mock` and mocked Stripe checkout route.
- **Docker Compose config & smoke test:** `docker compose config --quiet` passed, and a full `docker compose up --build -d` smoke test against `mongo:7`, `server` (`node:22-alpine`), and `client` (`nginx:1.27-alpine`) succeeded after adding `server/.dockerignore` and `client/.dockerignore`. Verified `/api/health`, `docker compose exec -T server npm run seed`, and `/api/bookings/public/demo-studio` through the nginx proxy.
- **Note on `LICENSE`:** Intentionally not added per instruction.
- **Note on `dev.log`:** Left untracked and not committed per instruction.

## Unverified / Remaining Items

1. **Remaining `npm audit` vulnerabilities (require breaking major upgrades):**
   - `server/`: **7 vulnerabilities** (2 moderate, 2 high, 3 critical), including `mongodb`/`mongoose` (upgrade to `mongoose@9`), `nodemailer` (upgrade to `nodemailer@11`), and `tar` via `@mapbox/node-pre-gyp` (`bcrypt@5.1.1`).
   - `client/`: **4 vulnerabilities** (2 moderate, 1 high, 1 critical), including `esbuild`/`vite` (upgrade to `vite@8`) and `react-router`/`react-router-dom` (upgrade to `react-router-dom@7`).
   - Root dev dependencies (`@playwright/test`): `npm audit` reported 2 critical severity advisories on install; not modified with `--force`.
2. **Real Stripe integration:** Live Stripe Checkout sessions, Billing Portal sessions, and webhook signature verification were **not** tested against real Stripe API keys or Stripe CLI.
3. **Real SMTP email delivery:** Live SMTP delivery via Nodemailer was **not** tested; tests and CI use `EMAIL_TRANSPORT=mock`.
4. **Reverse-proxy / production deployment:** Express `trust proxy` configuration, HTTPS termination, production `JWT_SECRET` rotation, and production MongoDB Atlas / replica set configuration were **not** tested.
5. **Concurrent booking lock under multi-node load:** The `BookingLock` mutex was verified against a single local MongoDB instance with 10 concurrent identical and 4 overlapping requests; it has **not** been load-tested across multiple server replicas or under high contention.
6. **UI/Design changes:** No UI changes were made in this PR; therefore no `DESIGN.md` was required.
7. **Fresh-clone Docker Compose & CI status:** Tracked directly on PR creation; see Docker smoke test result and GitHub Actions check status on the PR.
