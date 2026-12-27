import { Router } from 'express';
import Booking from '../models/Booking.js';
import { acquireBookingLock, releaseBookingLock } from '../utils/bookingLock.js';
import { buildBookingCalendar } from '../utils/calendar.js';
import { sendCancellation, sendReschedule } from '../utils/email.js';
import { hashManageToken, isValidManageToken } from '../utils/manageToken.js';
import { findConflict, getOpenSlots, getTimeError } from '../utils/scheduling.js';
import {
  isPastBooking,
  isValidDateString,
  isValidTimeString,
  minutesToTime,
  timeToMinutes,
} from '../utils/validation.js';

const router = Router({ mergeParams: true });

const fail = (label) => (err, res) => {
  console.error(`${label} error:`, err);
  res.status(500).json({ error: 'Internal server error' });
};

const canChange = (booking) =>
  booking.status === 'confirmed' &&
  !isPastBooking(booking.date, booking.startTime, booking.owner.timezone);

const getDuration = (booking) => timeToMinutes(booking.endTime) - timeToMinutes(booking.startTime);

// Only what the customer needs; never owner contact or account details.
function toCustomerView(booking) {
  return {
    business: { name: booking.owner.businessName, timezone: booking.owner.timezone, slug: booking.owner.slug },
    booking: {
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      status: booking.status,
      serviceName: booking.service?.name ?? 'Appointment',
      canChange: canChange(booking),
    },
  };
}

router.use(async (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  try {
    const { token } = req.params;
    const booking = isValidManageToken(token)
      ? await Booking.findOne({ manageTokenHash: hashManageToken(token) }).populate('service owner')
      : null;
    if (!booking || !booking.owner) return res.status(404).json({ error: 'Booking not found' });
    req.booking = booking;
    next();
  } catch (err) {
    fail('Load managed booking')(err, res);
  }
});

router.get('/', (req, res) => {
  res.json(toCustomerView(req.booking));
});

router.get('/calendar.ics', (req, res) => {
  const { booking } = req;
  res.set({
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="booking.ics"',
  });
  res.send(buildBookingCalendar(booking, booking.service, booking.owner));
});

router.get('/slots', async (req, res) => {
  try {
    const { booking } = req;
    const { date } = req.query;
    if (!isValidDateString(date)) {
      return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
    }
    const slots = await getOpenSlots(booking.owner, date, getDuration(booking), booking._id);
    const isCurrent = (slot) => date === booking.date && slot.time === booking.startTime;
    res.json({ slots: slots.filter((slot) => !isCurrent(slot)) });
  } catch (err) {
    fail('Get reschedule slots')(err, res);
  }
});

router.post('/cancel', async (req, res) => {
  try {
    if (!canChange(req.booking)) {
      return res.status(409).json({ error: 'This booking can no longer be changed' });
    }
    const booking = await Booking.findOneAndUpdate(
      { _id: req.booking._id, status: 'confirmed' },
      { $set: { status: 'cancelled' } },
      { new: true }
    ).populate('service owner');
    if (!booking) return res.status(409).json({ error: 'This booking can no longer be changed' });

    sendCancellation(booking, booking.service, booking.owner, { notifyOwner: true });
    res.json(toCustomerView(booking));
  } catch (err) {
    fail('Cancel managed booking')(err, res);
  }
});

router.post('/reschedule', async (req, res) => {
  const { booking } = req;
  const { date, startTime } = req.body ?? {};
  let lockToken = null;

  try {
    if (!canChange(booking)) {
      return res.status(409).json({ error: 'This booking can no longer be changed' });
    }
    if (!isValidDateString(date)) {
      return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
    }
    if (!isValidTimeString(startTime)) {
      return res.status(400).json({ error: 'Invalid startTime format (expected HH:MM)' });
    }
    if (date === booking.date && startTime === booking.startTime) {
      return res.status(400).json({ error: 'Choose a different time from the current one' });
    }

    const duration = getDuration(booking);
    const timeError = await getTimeError(booking.owner, date, startTime, duration);
    if (timeError) return res.status(400).json({ error: timeError });

    const endTime = minutesToTime(timeToMinutes(startTime) + duration);

    lockToken = await acquireBookingLock(booking.owner._id, date);
    if (!lockToken) {
      return res.status(409).json({ error: 'Could not reserve time slot, please try again' });
    }
    if (await findConflict(booking.owner._id, date, startTime, endTime, booking._id)) {
      return res.status(409).json({ error: 'This time slot is no longer available' });
    }

    // Matching the old time as well stops two tabs from overwriting each other.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'confirmed', date: booking.date, startTime: booking.startTime },
      { $set: { date, startTime, endTime }, $inc: { rescheduleCount: 1 } },
      { new: true }
    ).populate('service owner');
    if (!updated) return res.status(409).json({ error: 'This booking was just changed. Reload and try again' });

    sendReschedule(updated, updated.service, updated.owner, {
      previous: { date: booking.date, startTime: booking.startTime },
      manageToken: req.params.token,
    });
    res.json(toCustomerView(updated));
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'This time slot is no longer available' });
    }
    fail('Reschedule managed booking')(err, res);
  } finally {
    if (lockToken) {
      await releaseBookingLock(booking.owner._id, date, lockToken).catch((err) =>
        console.error('Release booking lock error:', err)
      );
    }
  }
});

export default router;
