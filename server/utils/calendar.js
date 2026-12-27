import { zonedTimeToUtc } from './validation.js';

const MAX_LINE_BYTES = 75;

function escapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toUtcStamp(date) {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, '');
}

// RFC 5545: lines are at most 75 bytes; continuation lines start with a space.
function foldLine(line) {
  const parts = [];
  let current = '';
  for (const char of line) {
    if (Buffer.byteLength(current + char) > MAX_LINE_BYTES) {
      parts.push(current);
      current = ` ${char}`;
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.join('\r\n');
}

export function buildBookingCalendar(booking, service, owner) {
  const cancelled = booking.status === 'cancelled';
  const start = zonedTimeToUtc(booking.date, booking.startTime, owner.timezone);
  const end = zonedTimeToUtc(booking.date, booking.endTime, owner.timezone);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BookFlow//Booking//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${booking._id}@bookflow`,
    `DTSTAMP:${toUtcStamp(new Date(booking.updatedAt ?? Date.now()))}`,
    `DTSTART:${toUtcStamp(start)}`,
    `DTEND:${toUtcStamp(end)}`,
    `SEQUENCE:${(booking.rescheduleCount ?? 0) + (cancelled ? 1 : 0)}`,
    `SUMMARY:${escapeText(`${service?.name ?? 'Appointment'} at ${owner.businessName}`)}`,
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(foldLine).join('\r\n') + '\r\n';
}
