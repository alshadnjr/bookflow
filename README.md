# BookFlow

Full-stack appointment booking web application for small businesses, built with React, Vite, Express, and MongoDB.

[![CI](https://github.com/alshadnjr/bookflow/actions/workflows/ci.yml/badge.svg)](https://github.com/alshadnjr/bookflow/actions/workflows/ci.yml)

## Demo

![BookFlow demo: public booking flow, owner login, dashboard, services, and availability](demo/demo.gif)

[Watch demo video](demo/demo.mp4)

60-second walkthrough recorded from the seeded local app at 1280x720 with mocked email and Stripe:
- 0-10s: public booking page (`/book/demo-studio`)
- 10-30s: service, date, and time selection, customer details, and booking confirmation
- 30-45s: owner login and dashboard showing the created booking
- 45-60s: services and weekly availability management

## Features

- **Owner authentication:** Email/password signup and login with bcrypt hashing and JWT bearer tokens.
- **Dashboard management:** Create, edit, and delete services; configure weekly availability hours and date overrides; view and cancel bookings.
- **Public booking page:** Customer booking flow at `/book/:slug` with service selection, available slot lookup, and confirmation.
- **Customer self-service:** Each booking gets a private link (`/manage/:token`) to view, reschedule, or cancel it without an account, plus an `.ics` calendar file. Only a SHA-256 hash of the link token is stored, and rescheduling uses the same lock and overlap checks as a new booking.
- **Booking validation and concurrency safety:** Validates ObjectIds, calendar dates (`YYYY-MM-DD`), 24-hour times (`HH:MM`), email format, owner-timezone past-date checks, weekly availability, and override dates. Uses an atomic per-`(owner, date)` MongoDB lease lock (`BookingLock`) plus a partial unique index on confirmed bookings to prevent double and overlapping concurrent bookings.
- **Billing integration (Stripe):** Checkout session, billing portal, and webhook routes in `server/routes/billing.js` using a server-configured `CLIENT_URL` for redirect URLs (never derived from the `Origin` header).
- **Email notifications (Nodemailer):** Booking, reschedule, and cancellation emails in `server/utils/email.js`, with `EMAIL_TRANSPORT=mock` for local development and CI.
- **Security hardening:** Generic `500` error responses, explicit CORS origin allowlist, rate limiting on `/api/auth/login`, `/api/auth/signup`, `/api/bookings/public`, and `/api/bookings/manage`, and configurable `TRUST_PROXY` so rate limiting behind nginx uses each client IP instead of one shared proxy IP.

## Quick Start

### With Docker Compose (recommended)

From a fresh clone:

```bash
git clone https://github.com/alshadnjr/bookflow.git
cd bookflow
docker compose up --build -d
docker compose exec server npm run seed
```

Open:
- App: `http://localhost:5173`
- Public booking page: `http://localhost:5173/book/demo-studio`
- Health check (local use only, bound to `127.0.0.1`): `http://127.0.0.1:5001/api/health`

Demo owner credentials created by the seed script:
- Email: `demo@bookflow.local`
- Password: `demo1234`
- Slug: `demo-studio`

Stop containers:

```bash
docker compose down
```

### Without Docker

Prerequisites: Node.js 22+ and MongoDB 7+ running on `127.0.0.1:27017`.

```bash
git clone https://github.com/alshadnjr/bookflow.git
cd bookflow
npm install
npm run install:all
cp server/.env.example server/.env
npm run seed
npm run dev
```

Set `EMAIL_TRANSPORT=mock` in `server/.env` if you do not have SMTP credentials configured.

## Architecture

```mermaid
flowchart LR
  Browser["Browser"] -->|HTTP :5173| Nginx["Client (React + Vite / Nginx)"]
  Nginx -->|/api/* + X-Forwarded-For| API["Express API (:5001)"]
  API --> Auth["Auth / JWT + Rate Limit"]
  API --> Bookings["Bookings + BookingLock"]
  API --> Billing["Stripe Billing Routes"]
  API --> Email["Email Utility (SMTP / Mock)"]
  Auth --> Mongo[("MongoDB 7")]
  Bookings --> Mongo
  Billing -.->|Webhook / Checkout| Stripe["Stripe API"]
  Email -.->|Optional SMTP| SMTP["SMTP Server"]
```

## Tech Stack

- **Frontend:** React 18, Vite 5, Tailwind CSS 3, React Router 6, Axios
- **Backend:** Node.js, Express 4, Mongoose 8, bcrypt, jsonwebtoken, express-rate-limit, cors, dotenv
- **Integrations:** Stripe SDK, Nodemailer
- **Database:** MongoDB 7
- **Testing & Tooling:** `node:test`, Supertest, Playwright, ESLint 9/10, Docker Compose, GitHub Actions

## Environment Variables (`server/.env`)

| Variable | Description | Default / Example |
| --- | --- | --- |
| `PORT` | Express server port | `5001` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://localhost:27017/bookflow` |
| `JWT_SECRET` | Secret for signing JWT tokens | `change_this_to_a_random_secret` |
| `JWT_EXPIRES_IN` | JWT expiration duration | `7d` |
| `CLIENT_URL` | Base URL for Stripe redirects and the booking links in emails | `http://localhost:5173` |
| `CORS_ORIGINS` | Comma-separated allowed CORS origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in milliseconds | `900000` |
| `AUTH_RATE_LIMIT_MAX` | Max login/signup requests per window | `20` |
| `PUBLIC_BOOKING_RATE_LIMIT_MAX` | Max public booking requests per window | `30` |
| `TRUST_PROXY` | Express `trust proxy` setting (`1` behind a single nginx proxy; port `5001` in Docker Compose is bound to `127.0.0.1` for local use only) | `false` (`1` in Docker Compose) |
| `EMAIL_TRANSPORT` | Set to `mock` to skip SMTP calls | empty |
| `SMTP_HOST` | SMTP server host | `smtp.example.com` |
| `SMTP_PORT` | SMTP server port | `587` |
| `SMTP_USER` | SMTP username | `your@email.com` |
| `SMTP_PASS` | SMTP password | `your_password` |
| `FROM_EMAIL` | Sender address for outgoing mail | `noreply@bookflow.app` |
| `STRIPE_SECRET_KEY` | Stripe secret key | `sk_test_placeholder` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | `whsec_placeholder` |
| `STRIPE_PRICE_ID` | Stripe subscription price ID | `price_placeholder` |

## Tests

With MongoDB running on `127.0.0.1:27017`:

```bash
npm run lint
npm test
npm run build
```

Playwright end-to-end checks:

```bash
npx playwright install chromium
npm run seed
# Start server on :5001 and client preview on :5173, then:
npm run test:e2e
```

CI (`.github/workflows/ci.yml`) runs lint, server tests, client production build, database seeding, and Playwright checks against a `mongo:7` service container with `EMAIL_TRANSPORT=mock` and mocked Stripe checkout routes.

## Limitations

From `REPORT.md`:

- **Remaining `npm audit` vulnerabilities (without `--force`):**
  - Root (`/`): 0 vulnerabilities after `npm audit fix`.
  - `server/`: 7 vulnerabilities (2 moderate, 2 high, 3 critical) affecting `@mapbox/node-pre-gyp`, `tar`, `express`, `qs`, `mongodb`, `mongoose` (breaking upgrade to `mongoose@9.13.6`), and `nodemailer` (breaking upgrade to `nodemailer@11.2.0`).
  - `client/`: 4 vulnerabilities (2 moderate, 1 high, 1 critical) affecting `esbuild`, `vite` (breaking upgrade to `vite@8.4.6`), `react-router`, and `react-router-dom` (breaking upgrade to `react-router-dom@7.18.8`).
- **Unverified external integrations:** Live Stripe API/CLI checkout, portal, and webhook flows and live SMTP delivery have not been tested against real credentials.
- **Production deployment hardening:** TLS termination, blocking direct external access to port `5001` when running behind nginx, matching `TRUST_PROXY` to the real proxy hop count, JWT secret rotation, and multi-replica lock contention load testing have not been verified.
- **Private booking links:** Anyone who has the link can change that booking. Links do not expire, but changes are refused once the booking starts. Bookings made before this feature have no link.
- **Single-instance concurrency test:** `BookingLock` was verified against one local MongoDB instance (10 concurrent identical and 4 overlapping requests), not across multiple server replicas.

## Roadmap

- Upgrade `mongoose`, `nodemailer`, `vite`, and `react-router-dom` across breaking major versions in dedicated PRs to clear remaining `npm audit` advisories.
- Verify Stripe Checkout, Billing Portal, and webhook flows with Stripe test mode / CLI.
- Verify SMTP delivery against a real or sandbox SMTP provider.
- Add production deployment guidance restricting direct network access to the Express port behind a reverse proxy.

## Author

- [@alshadnjr](https://github.com/alshadnjr)

## License

No `LICENSE` file is included in this repository yet.
