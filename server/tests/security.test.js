import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import User from '../models/User.js';
import { setStripeClient } from '../routes/billing.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
const TEST_MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/bookflow_security_test';
process.env.CLIENT_URL = 'https://app.bookflow.test';
process.env.CORS_ORIGINS = 'https://app.bookflow.test';
process.env.RATE_LIMIT_WINDOW_MS = '60000';
process.env.AUTH_RATE_LIMIT_MAX = '3';
process.env.PUBLIC_BOOKING_RATE_LIMIT_MAX = '3';
process.env.EMAIL_TRANSPORT = 'mock';

describe('Security hardening', () => {
  let app;
  let user;
  let token;

  before(async () => {
    await mongoose.connect(TEST_MONGODB_URI);
    app = createApp();
  });

  after(async () => {
    setStripeClient(null);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    user = await User.create({
      email: 'sec@test.com',
      password: 'password123',
      businessName: 'Sec Studio',
      timezone: 'UTC',
      slug: 'sec-studio',
      subscriptionActive: true,
      stripeCustomerId: 'cus_test_123',
    });
    token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
  });

  it('allows configured CORS origin and omits header for disallowed origins', async () => {
    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://app.bookflow.test');
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers['access-control-allow-origin'], 'https://app.bookflow.test');

    const disallowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example');
    assert.equal(disallowed.status, 200);
    assert.equal(disallowed.headers['access-control-allow-origin'], undefined);
  });

  it('does not build Stripe checkout redirect URLs from Origin header', async () => {
    let capturedParams = null;
    setStripeClient({
      checkout: {
        sessions: {
          create: async (params) => {
            capturedParams = params;
            return { url: 'https://checkout.stripe.test/session_123' };
          },
        },
      },
      billingPortal: {
        sessions: {
          create: async (params) => {
            capturedParams = params;
            return { url: 'https://billing.stripe.test/portal_123' };
          },
        },
      },
      webhooks: {
        constructEvent: () => {
          throw new Error('bad sig');
        },
      },
    });

    const checkoutRes = await request(app)
      .post('/api/billing/create-checkout-session')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'https://evil.example');

    assert.equal(checkoutRes.status, 200);
    assert.equal(capturedParams.success_url, 'https://app.bookflow.test/dashboard?billing=success');
    assert.equal(capturedParams.cancel_url, 'https://app.bookflow.test/dashboard/billing');

    const portalRes = await request(app)
      .get('/api/billing/portal')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'https://evil.example');

    assert.equal(portalRes.status, 200);
    assert.equal(capturedParams.return_url, 'https://app.bookflow.test/dashboard/billing');
  });

  it('returns generic 500 error without leaking internal error message', async () => {
    setStripeClient({
      checkout: {
        sessions: {
          create: async () => {
            throw new Error('SENSITIVE_INTERNAL_STRIPE_KEY_LEAK');
          },
        },
      },
      billingPortal: { sessions: { create: async () => ({}) } },
      webhooks: { constructEvent: () => ({}) },
    });

    const res = await request(app)
      .post('/api/billing/create-checkout-session')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 500);
    assert.equal(res.body.error, 'Internal server error');
    assert.equal(JSON.stringify(res.body).includes('SENSITIVE_INTERNAL'), false);
  });

  it('rate limits auth login requests', async () => {
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'sec@test.com', password: 'wrong' });
      statuses.push(res.status);
    }
    assert.ok(statuses.includes(429), `Expected 429 in ${JSON.stringify(statuses)}`);
  });

  it('rate limits public booking requests', async () => {
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(app)
        .get('/api/bookings/public/sec-studio');
      statuses.push(res.status);
    }
    assert.ok(statuses.includes(429), `Expected 429 in ${JSON.stringify(statuses)}`);
  });

  it('uses separate rate-limit buckets per client IP when TRUST_PROXY=1 behind nginx', async () => {
    const prev = process.env.TRUST_PROXY;
    process.env.TRUST_PROXY = '1';
    const proxyApp = createApp();
    process.env.TRUST_PROXY = prev;

    const ipA = '203.0.113.10';
    const ipB = '203.0.113.20';

    const statusesA = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(proxyApp)
        .get('/api/bookings/public/sec-studio')
        .set('X-Forwarded-For', ipA);
      statusesA.push(res.status);
    }
    assert.equal(statusesA[3], 429, `Expected IP A to be rate limited, got ${JSON.stringify(statusesA)}`);

    const resB = await request(proxyApp)
      .get('/api/bookings/public/sec-studio')
      .set('X-Forwarded-For', ipB);
    assert.equal(resB.status, 200, 'Expected IP B not to share IP A rate-limit bucket');
  });

  it('does not trust spoofed X-Forwarded-For when TRUST_PROXY is disabled', async () => {
    const prev = process.env.TRUST_PROXY;
    delete process.env.TRUST_PROXY;
    const directApp = createApp();
    process.env.TRUST_PROXY = prev;

    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(directApp)
        .get('/api/bookings/public/sec-studio')
        .set('X-Forwarded-For', `198.51.100.${i + 1}`);
      statuses.push(res.status);
    }
    assert.equal(statuses[3], 429, `Expected spoofed X-Forwarded-For to share bucket, got ${JSON.stringify(statuses)}`);
  });
});
