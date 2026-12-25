import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Service from '../models/Service.js';
import Availability from '../models/Availability.js';
import Booking from '../models/Booking.js';

// Ensure test env vars are set before route handlers execute
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_dummy';
process.env.PUBLIC_BOOKING_RATE_LIMIT_MAX = '200';
const TEST_MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/bookflow_bookings_test';

function formatDateUTC(date) {
  return date.toISOString().slice(0, 10);
}

function getNextWeekday(targetDayIndex, daysAheadMin = 2) {
  // 0=Sun, 1=Mon, ..., 6=Sat
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysAheadMin);
  while (d.getUTCDay() !== targetDayIndex) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return formatDateUTC(d);
}

function getPastDate(daysAgo = 3) {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return formatDateUTC(d);
}

describe('Public booking validation & concurrency', () => {
  let app;
  let owner;
  let service;
  const mondayDate = getNextWeekday(1); // Future Monday
  const sundayDate = getNextWeekday(0); // Future Sunday (disabled)
  const pastDate = getPastDate(5);

  before(async () => {
    await mongoose.connect(TEST_MONGODB_URI);
    app = createApp();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Service.deleteMany({}),
      Availability.deleteMany({}),
      Booking.deleteMany({}),
    ]);

    owner = await User.create({
      email: 'owner@test.com',
      password: 'password123',
      businessName: 'Test Studio',
      timezone: 'UTC',
      slug: 'test-studio',
      subscriptionActive: true,
    });

    service = await Service.create({
      owner: owner._id,
      name: 'Consultation',
      duration: 60,
      price: 50,
      description: '60-minute session',
    });

    await Availability.create({
      owner: owner._id,
      monday: { enabled: true, start: '09:00', end: '17:00' },
      tuesday: { enabled: true, start: '09:00', end: '17:00' },
      wednesday: { enabled: true, start: '09:00', end: '17:00' },
      thursday: { enabled: true, start: '09:00', end: '17:00' },
      friday: { enabled: true, start: '09:00', end: '17:00' },
      saturday: { enabled: false, start: '09:00', end: '17:00' },
      sunday: { enabled: false, start: '09:00', end: '17:00' },
      overrides: [{ date: mondayDate, available: false }],
    });
  });

  const validPayload = (overrides = {}) => ({
    serviceId: service._id.toString(),
    date: getNextWeekday(2), // Future Tuesday (enabled, no override)
    startTime: '10:00',
    customerName: 'Alice Tester',
    customerEmail: 'alice@example.com',
    customerPhone: '+15551234567',
    ...overrides,
  });

  it('rejects booking on a disabled day of week (outside availability)', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ date: sundayDate }));

    assert.equal(res.status, 400);
    assert.equal(await Booking.countDocuments(), 0);
  });

  it('rejects booking before opening hours (outside availability)', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ startTime: '08:00' }));

    assert.equal(res.status, 400);
    assert.equal(await Booking.countDocuments(), 0);
  });

  it('rejects booking that extends past closing hours (outside availability)', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ startTime: '16:30' })); // 60min service ends at 17:30 > 17:00

    assert.equal(res.status, 400);
    assert.equal(await Booking.countDocuments(), 0);
  });

  it('rejects booking when business has no availability configured', async () => {
    await Availability.deleteMany({ owner: owner._id });

    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload());

    assert.equal(res.status, 400);
    assert.equal(await Booking.countDocuments(), 0);
  });

  it('rejects booking on an unavailable override date', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ date: mondayDate }));

    assert.equal(res.status, 400);
    assert.equal(await Booking.countDocuments(), 0);
  });

  it('rejects booking in the past', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ date: pastDate }));

    assert.equal(res.status, 400);
    assert.equal(await Booking.countDocuments(), 0);
  });

  it('rejects booking with invalid serviceId format', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ serviceId: 'not-an-object-id' }));

    assert.equal(res.status, 400);
  });

  it('rejects booking with invalid date format', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ date: '2026-02-31' }));

    assert.equal(res.status, 400);
  });

  it('rejects booking with invalid startTime format', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ startTime: '25:99' }));

    assert.equal(res.status, 400);
  });

  it('rejects booking with invalid customerEmail', async () => {
    const res = await request(app)
      .post(`/api/bookings/public/${owner.slug}`)
      .send(validPayload({ customerEmail: 'not-an-email' }));

    assert.equal(res.status, 400);
  });

  it('prevents double booking under concurrent identical requests', async () => {
    const payload = validPayload({ startTime: '11:00' });

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/bookings/public/${owner.slug}`)
          .send(payload)
      )
    );

    const created = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    assert.equal(created.length, 1, `Expected 1 created booking, got ${created.length}`);
    assert.equal(conflicts.length, 9, `Expected 9 conflicts, got ${conflicts.length}`);
    assert.equal(await Booking.countDocuments({ status: 'confirmed' }), 1);
  });

  it('prevents overlapping double bookings under concurrent requests', async () => {
    const tuesdayDate = getNextWeekday(2);
    const results = await Promise.all([
      request(app)
        .post(`/api/bookings/public/${owner.slug}`)
        .send(validPayload({ date: tuesdayDate, startTime: '13:00' })),
      request(app)
        .post(`/api/bookings/public/${owner.slug}`)
        .send(validPayload({ date: tuesdayDate, startTime: '13:30' })),
      request(app)
        .post(`/api/bookings/public/${owner.slug}`)
        .send(validPayload({ date: tuesdayDate, startTime: '13:30' })),
      request(app)
        .post(`/api/bookings/public/${owner.slug}`)
        .send(validPayload({ date: tuesdayDate, startTime: '13:00' })),
    ]);

    const created = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    assert.equal(created.length, 1, `Expected 1 created booking, got ${created.length}`);
    assert.equal(conflicts.length, 3, `Expected 3 conflicts, got ${conflicts.length}`);
    assert.equal(await Booking.countDocuments({ status: 'confirmed' }), 1);
  });
});
