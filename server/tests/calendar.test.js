import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildBookingCalendar } from '../utils/calendar.js';
import { zonedTimeToUtc } from '../utils/validation.js';

const booking = {
  _id: '665f00000000000000000001',
  date: '2027-01-12',
  startTime: '10:00',
  endTime: '11:00',
  status: 'confirmed',
  rescheduleCount: 0,
  updatedAt: new Date('2027-01-01T00:00:00Z'),
};
const service = { name: 'Consultation' };
const owner = { businessName: 'Demo Studio', timezone: 'Asia/Kolkata' };

describe('zonedTimeToUtc', () => {
  it('converts business-local times to UTC', () => {
    assert.equal(zonedTimeToUtc('2027-01-12', '10:00', 'UTC').toISOString(), '2027-01-12T10:00:00.000Z');
    assert.equal(zonedTimeToUtc('2027-01-12', '10:00', 'Asia/Kolkata').toISOString(), '2027-01-12T04:30:00.000Z');
  });

  it('follows daylight saving time, including the day it changes', () => {
    assert.equal(zonedTimeToUtc('2027-01-12', '10:00', 'America/New_York').toISOString(), '2027-01-12T15:00:00.000Z');
    assert.equal(zonedTimeToUtc('2027-07-13', '10:00', 'America/New_York').toISOString(), '2027-07-13T14:00:00.000Z');
    assert.equal(zonedTimeToUtc('2027-03-14', '01:30', 'America/New_York').toISOString(), '2027-03-14T06:30:00.000Z');
    assert.equal(zonedTimeToUtc('2027-03-14', '03:30', 'America/New_York').toISOString(), '2027-03-14T07:30:00.000Z');
  });

  it('falls back to UTC for an unknown timezone', () => {
    assert.equal(zonedTimeToUtc('2027-01-12', '10:00', 'Not/AZone').toISOString(), '2027-01-12T10:00:00.000Z');
  });
});

describe('buildBookingCalendar', () => {
  it('writes the event in UTC with CRLF line endings', () => {
    const ics = buildBookingCalendar(booking, service, owner);
    assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
    assert.match(ics, /\r\nDTSTART:20270112T043000Z\r\n/);
    assert.match(ics, /\r\nDTEND:20270112T053000Z\r\n/);
    assert.match(ics, /\r\nUID:665f00000000000000000001@bookflow\r\n/);
    assert.match(ics, /\r\nSTATUS:CONFIRMED\r\n/);
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
    assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false);
  });

  it('escapes text so a name cannot add calendar properties', () => {
    const ics = buildBookingCalendar(booking, { name: 'Cut, wash; dry\r\nATTENDEE:mailto:x@example.com' }, owner);
    assert.match(ics, /SUMMARY:Cut\\, wash\\; dry\\nATTENDEE/);
    assert.doesNotMatch(ics, /\r\nATTENDEE/);
  });

  it('folds lines to at most 75 bytes without splitting a character', () => {
    const name = 'பரிசோதனை '.repeat(20);
    const ics = buildBookingCalendar(booking, { name }, owner);
    for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
    assert.ok(ics.replace(/\r\n /g, '').includes(name.trim()));
    assert.equal(ics.includes('\uFFFD'), false);
  });

  it('raises SEQUENCE and marks cancelled events', () => {
    const ics = buildBookingCalendar({ ...booking, status: 'cancelled', rescheduleCount: 2 }, service, owner);
    assert.match(ics, /\r\nSTATUS:CANCELLED\r\n/);
    assert.match(ics, /\r\nSEQUENCE:3\r\n/);
  });
});
