# BookFlow

BookFlow is a full-stack appointment booking web application built with React, Vite, Tailwind CSS, Express, and MongoDB (Mongoose).

## What It Includes

- **Business Owner Auth:** Email/password signup and login using bcrypt hashing and JWT bearer tokens.
- **Dashboard & Management:** Manage services (name, duration, price, description), weekly availability and date overrides, and view or cancel bookings.
- **Public Booking Flow:** Customer-facing booking page at `/book/:slug` with service selection, available slot lookup, and booking confirmation.
- **Booking Validation & Concurrency Protection:** Rejects invalid inputs, past dates/times, dates outside weekly availability, and unavailable override dates. Uses a per-`(owner, date)` MongoDB lock (`BookingLock`) plus a partial unique index on confirmed bookings to prevent double bookings and overlapping concurrent bookings.
- **Billing Integration (Stripe):** Checkout session, customer portal, and webhook routes in `server/routes/billing.js` using a server-configured `CLIENT_URL` for redirect URLs (never derived from the `Origin` header).
- **Email Notifications (Nodemailer):** Confirmation and owner notification helpers in `server/utils/email.js`, with `EMAIL_TRANSPORT=mock` supported for local development and CI.
- **Security Hardening:** Generic `500` error responses, explicit CORS origin allowlist, and rate limiting on `/api/auth/login`, `/api/auth/signup`, and `/api/bookings/public`.

## Quick Start with Docker Compose

From a fresh clone:

```bash
git clone https://github.com/alshadnjr/bookflow.git
cd bookflow
docker compose up --build -d
```

Seed the demo business (`demo@bookflow.local` / `demo1234`, slug `demo-studio`):

```bash
docker compose exec server npm run seed
```

Open:

- App: `http://localhost:5173`
- Public booking page: `http://localhost:5173/book/demo-studio`
- Health check: `http://localhost:5001/api/health`

Stop and remove containers:

```bash
docker compose down
```

To also remove the MongoDB volume:

```bash
docker compose down -v
```

## Local Development (Without Docker)

### Prerequisites

- Node.js 22+
- MongoDB 7+ running locally on `127.0.0.1:27017`

### Setup

```bash
git clone https://github.com/alshadnjr/bookflow.git
cd bookflow
npm install
npm run install:all
cp server/.env.example server/.env
```

Edit `server/.env` as needed (for local testing without SMTP, set `EMAIL_TRANSPORT=mock`).

Seed the demo business:

```bash
npm run seed
```

Start server and client together:

```bash
npm run dev
```

- Client: `http://localhost:5173`
- Server: `http://localhost:5001`

## Environment Variables (`server/.env`)

| Variable | Description | Default / Example |
| --- | --- | --- |
| `PORT` | Server port | `5001` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://localhost:27017/bookflow` |
| `JWT_SECRET` | Secret used to sign JWT tokens | `change_this_to_a_random_secret` |
| `JWT_EXPIRES_IN` | JWT lifetime | `7d` |
| `CLIENT_URL` | Base URL for Stripe redirect URLs | `http://localhost:5173` |
| `CORS_ORIGINS` | Comma-separated allowed CORS origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in milliseconds | `900000` |
| `AUTH_RATE_LIMIT_MAX` | Max auth login/signup requests per window | `20` |
| `PUBLIC_BOOKING_RATE_LIMIT_MAX` | Max public booking requests per window | `30` |
| `EMAIL_TRANSPORT` | Set to `mock` to disable real SMTP calls | *(empty)* |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL` | SMTP settings for Nodemailer | see `server/.env.example` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID` | Stripe credentials | see `server/.env.example` |

## Testing & Linting

With MongoDB running on `127.0.0.1:27017`:

```bash
npm run lint
npm test
npm run build
```

For Playwright end-to-end tests:

```bash
npx playwright install chromium
npm run seed
# Start server on :5001 and client preview on :5173, then:
npm run test:e2e
```

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs against a `mongo:7` service container:

1. `npm ci` in root, `server`, and `client`
2. ESLint on `server` and `client`
3. Server integration & concurrency tests (`node --test`)
4. Client Vite production build
5. Seed script + Playwright end-to-end checks (with `EMAIL_TRANSPORT=mock` and mocked Stripe checkout)

## License

No `LICENSE` file is included in this repository yet.
