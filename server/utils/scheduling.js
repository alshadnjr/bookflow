import Availability from '../models/Availability.js';
import Booking from '../models/Booking.js';
import { getDayName, isPastBooking, minutesToTime, timeToMinutes } from './validation.js';

const SLOT_STEP_MINUTES = 30;

function getOpenHours(availability, date) {
  if (!availability) return { error: 'Business has no availability configured' };

  const override = availability.overrides.find((o) => o.date === date);
  if (override && !override.available) return { error: 'Selected date is unavailable' };

  const day = availability[getDayName(date)];
  if (!day || !day.enabled) return { error: 'Selected day is outside business availability' };

  return { start: timeToMinutes(day.start), end: timeToMinutes(day.end) };
}

// Returns an error message, or null when the business is open for the whole booking.
export async function getTimeError(owner, date, startTime, duration) {
  if (isPastBooking(date, startTime, owner.timezone)) return 'Cannot book a time in the past';

  const hours = getOpenHours(await Availability.findOne({ owner: owner._id }), date);
  if (hours.error) return hours.error;

  const start = timeToMinutes(startTime);
  if (start < hours.start || start + duration > hours.end) {
    return 'Selected time is outside business availability';
  }
  return null;
}

export async function getOpenSlots(owner, date, duration, excludeBookingId = null) {
  const hours = getOpenHours(await Availability.findOne({ owner: owner._id }), date);
  if (hours.error) return [];

  const booked = await Booking.find({
    owner: owner._id,
    date,
    status: 'confirmed',
    ...(excludeBookingId && { _id: { $ne: excludeBookingId } }),
  });

  const slots = [];
  for (let start = hours.start; start + duration <= hours.end; start += SLOT_STEP_MINUTES) {
    const time = minutesToTime(start);
    const taken = booked.some(
      (b) => start < timeToMinutes(b.endTime) && start + duration > timeToMinutes(b.startTime)
    );
    if (!taken && !isPastBooking(date, time, owner.timezone)) slots.push({ time });
  }
  return slots;
}

// Call while holding the lock for (owner, date).
export function findConflict(ownerId, date, startTime, endTime, excludeBookingId = null) {
  return Booking.findOne({
    owner: ownerId,
    date,
    status: 'confirmed',
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
    ...(excludeBookingId && { _id: { $ne: excludeBookingId } }),
  });
}
