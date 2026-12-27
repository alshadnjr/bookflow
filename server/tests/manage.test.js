import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { setTransporter } from '../utils/email.js';
import User from '../models/User.js';
import Service from '../models/Service.js';
import Availability from '../models/Availability.js';
import Booking from '../models/Booking.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.PUBLIC_BOOKING_RATE_LIMIT_MAX = '500';
process.env.CLIENT_URL = 'https://app.bookflow.test';
const TEST_MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/bookflow_manage_test';

function nextWeekday(target, daysAhead = 2) {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysAhead);
  while (d.getUTCDay() !== target) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

describe('Customer self-service booking management', () => {
  const tuesday = nextWeekday(2);
  const wednesday = nextWeekday(3);
  const sunday = nextWeekday(0);
  const hours = { enabled: true, start: '09:00', end: '17:00' };
  let app;
  let owner;
  let service;
  let mail;

  before(async () => {
    await mongoose.connect(TEST_MONGODB_URI);
    await Booking.init();
    app = createApp();
  });

  after(async () => {
    setTransporter(null);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([User, Service, Availability, Booking].map((m) => m.deleteMany({})));
    mail = [];
    setTransporter({ sendMail: async (message) => { mail.push(message); } });
    owner = await User.create({
      email: 'owner@test.com', password: 'password123', businessName: 'Test Studio',
      timezone: 'UTC', slug: 'test-studio', subscriptionActive: true,
    });
    service = await Service.create({ owner: owner._id, name: 'Consultation', duration: 60, price: 50 });
    await Availability.create({ owner: owner._id, tuesday: hours, wednesday: hours, overrides: [] });
  });

  const book = (extra = {}) =>
    request(app).post('/api/bookings/public/test-studio').send({
      serviceId: service._id.toString(), date: tuesday, startTime: '10:00',
      customerName: 'Alice Tester', customerEmail: 'alice@example.com', customerPhone: '+15551234567', ...extra,
    });
  const url = (token, path = '') => `/api/bookings/manage/${token}${path}`;
  const mailTo = async (address, count) => {
    for (let i = 0; i < 50 && mail.filter((m) => m.to === address).length < count; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return mail.filter((m) => m.to === address);
  };

  it('returns a private token once and stores only its hash', async () => {
    const res = await book();
    assert.equal(res.status, 201);
    assert.match(res.body.manageToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(res.body.booking.manageTokenHash, undefined);
    const stored = await Booking.findOne().select('+manageTokenHash').lean();
    assert.match(stored.manageTokenHash, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(stored).includes(res.body.manageToken), false);
  });

  it('shows the booking without exposing owner or contact details', async () => {
    const { body } = await book();
    const res = await request(app).get(url(body.manageToken));
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.body.booking.date, tuesday);
    assert.equal(res.body.booking.serviceName, 'Consultation');
    assert.equal(res.body.business.name, 'Test Studio');
    const text = JSON.stringify(res.body);
    for (const secret of ['owner@test.com', 'alice@example.com', '+15551234567', 'Hash']) {
      assert.equal(text.includes(secret), false, `leaked ${secret}`);
    }
  });

  it('answers 404 for unknown and malformed tokens on every route', async () => {
    await book();
    for (const token of ['A'.repeat(43), 'short', '%7B%22%24ne%22%3A1%7D']) {
      assert.equal((await request(app).get(url(token))).status, 404);
      assert.equal((await request(app).get(url(token, '/calendar.ics'))).status, 404);
      assert.equal((await request(app).get(url(token, `/slots?date=${tuesday}`))).status, 404);
      assert.equal((await request(app).post(url(token, '/cancel'))).status, 404);
      assert.equal((await request(app).post(url(token, '/reschedule')).send({ date: tuesday, startTime: '12:00' })).status, 404);
    }
    assert.equal(await Booking.countDocuments({ status: 'confirmed' }), 1);
  });

  it('cancels once, frees the slot and emails both sides', async () => {
    const { body } = await book();
    assert.equal((await request(app).post(url(body.manageToken, '/cancel'))).status, 200);
    assert.equal((await request(app).post(url(body.manageToken, '/cancel'))).status, 409);
    const customer = await mailTo('alice@example.com', 2);
    const ownerMail = await mailTo('owner@test.com', 2);
    assert.match(customer[1].subject, /cancelled/i);
    assert.match(ownerMail[1].subject, /cancelled/i);
    assert.equal((await book()).status, 201);
  });

  it('reschedules, keeps the same link and emails both sides', async () => {
    const { body } = await book();
    const res = await request(app).post(url(body.manageToken, '/reschedule')).send({ date: wednesday, startTime: '14:00' });
    assert.equal(res.status, 200);
    assert.deepEqual(
      [res.body.booking.date, res.body.booking.startTime, res.body.booking.endTime],
      [wednesday, '14:00', '15:00']
    );
    assert.equal((await request(app).get(url(body.manageToken))).body.booking.date, wednesday);
    assert.match((await mailTo('alice@example.com', 2))[1].subject, /rescheduled/i);
    assert.match((await mailTo('owner@test.com', 2))[1].subject, /rescheduled/i);
    assert.equal((await book()).status, 201);
  });

  it('can move to a time that overlaps its own current slot', async () => {
    const { body } = await book();
    const slots = await request(app).get(url(body.manageToken, `/slots?date=${tuesday}`));
    const times = slots.body.slots.map((s) => s.time);
    assert.ok(times.includes('10:30'));
    assert.equal(times.includes('10:00'), false, 'current time is not offered');
    const res = await request(app).post(url(body.manageToken, '/reschedule')).send({ date: tuesday, startTime: '10:30' });
    assert.equal(res.status, 200);
  });

  it('keeps the booked length when the service is later changed or deleted', async () => {
    const { body } = await book();
    await Service.deleteMany({});
    const res = await request(app).post(url(body.manageToken, '/reschedule')).send({ date: wednesday, startTime: '09:00' });
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.endTime, '10:00');
  });

  it('rejects bad, past, closed and taken times and leaves the booking alone', async () => {
    const { body } = await book();
    assert.equal((await book({ startTime: '12:00' })).status, 201);
    const cases = [
      [{}, 400],
      [{ date: tuesday, startTime: '25:00' }, 400],
      [{ date: { $gt: '' }, startTime: '10:00' }, 400],
      [{ date: '2020-01-07', startTime: '10:00' }, 400],
      [{ date: sunday, startTime: '10:00' }, 400],
      [{ date: tuesday, startTime: '16:30' }, 400],
      [{ date: tuesday, startTime: '10:00' }, 400],
      [{ date: tuesday, startTime: '12:30' }, 409],
    ];
    for (const [payload, status] of cases) {
      const res = await request(app).post(url(body.manageToken, '/reschedule')).send(payload);
      assert.equal(res.status, status, JSON.stringify(payload));
    }
    const view = await request(app).get(url(body.manageToken));
    assert.equal(view.body.booking.startTime, '10:00');
  });

  it('gives a contested slot to only one customer', async () => {
    const tokens = [];
    for (const startTime of ['09:00', '10:00', '11:00', '12:00']) {
      tokens.push((await book({ startTime })).body.manageToken);
    }
    const results = await Promise.all([
      ...tokens.map((t) => request(app).post(url(t, '/reschedule')).send({ date: wednesday, startTime: '13:00' })),
      book({ date: wednesday, startTime: '13:00' }),
    ]);
    assert.equal(results.filter((r) => r.status === 200 || r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 4);
    assert.equal(await Booking.countDocuments({ date: wednesday, status: 'confirmed' }), 1);
  });

  it('does not allow changes after the booking has started or been cancelled', async () => {
    const past = (await book()).body.manageToken;
    await Booking.updateMany({}, { date: '2020-01-07' });
    assert.equal((await request(app).get(url(past))).body.booking.canChange, false);
    assert.equal((await request(app).post(url(past, '/cancel'))).status, 409);
    assert.equal((await request(app).post(url(past, '/reschedule')).send({ date: wednesday, startTime: '13:00' })).status, 409);

    const cancelled = (await book()).body.manageToken;
    await request(app).post(url(cancelled, '/cancel'));
    assert.equal((await request(app).post(url(cancelled, '/reschedule')).send({ date: wednesday, startTime: '13:00' })).status, 409);
  });

  it('serves a calendar file and attaches it to the confirmation email', async () => {
    const { body } = await book();
    const res = await request(app).get(url(body.manageToken, '/calendar.ics'));
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/calendar/);
    assert.match(res.headers['content-disposition'], /attachment; filename="booking\.ics"/);
    assert.match(res.text, new RegExp(`DTSTART:${tuesday.replaceAll('-', '')}T100000Z`));
    const [confirmation] = await mailTo('alice@example.com', 1);
    assert.ok(confirmation.html.includes(`https://app.bookflow.test/manage/${body.manageToken}`));
    assert.equal(confirmation.attachments[0].filename, 'booking.ics');
    const [ownerMail] = await mailTo('owner@test.com', 1);
    assert.equal(ownerMail.html.includes(body.manageToken), false, 'owner must not get the private link');
  });

  it('escapes customer text in emails', async () => {
    await book({ customerName: '<a href="https://evil.example">Click</a>' });
    for (const address of ['owner@test.com', 'alice@example.com']) {
      const [message] = await mailTo(address, 1);
      assert.equal(message.html.includes('<a href="https://evil.example">'), false);
      assert.ok(message.html.includes('&lt;a href='));
    }
  });

  it('answers 400, not 500, when customerEmail is not text', async () => {
    assert.equal((await book({ customerEmail: { a: 1 } })).status, 400);
  });

  it('tells the customer when the owner cancels', async () => {
    await book();
    const booking = await Booking.findOne();
    const token = jwt.sign({ id: owner._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const res = await request(app).patch(`/api/bookings/${booking._id}/cancel`).set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 200);
    assert.match((await mailTo('alice@example.com', 2))[1].subject, /cancelled/i);
  });
});
