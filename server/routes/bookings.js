import crypto from 'node:crypto';
import { Router } from 'express';
import Booking from '../models/Booking.js';
import BookingLock from '../models/BookingLock.js';
import Service from '../models/Service.js';
import User from '../models/User.js';
import Availability from '../models/Availability.js';
import { protect, requireSubscription } from '../middleware/auth.js';
import { sendConfirmationToCustomer, sendNotificationToOwner } from '../utils/email.js';
import {
  getDayName,
  isPastBooking,
  isValidDateString,
  isValidEmail,
  isValidObjectId,
  isValidTimeString,
  minutesToTime,
  timeToMinutes,
} from '../utils/validation.js';

const router = Router();

const LOCK_LEASE_MS = 10_000;
const LOCK_WAIT_MS = 3_000;
const LOCK_RETRY_MS = 25;

async function acquireBookingLock(owner, date) {
  const token = crypto.randomUUID();
  const deadline = Date.now() + LOCK_WAIT_MS;

  while (Date.now() < deadline) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LOCK_LEASE_MS);

    try {
      const acquired = await BookingLock.findOneAndUpdate(
        {
          owner,
          date,
          $or: [{ expiresAt: { $lte: now } }, { token: null }],
        },
        { $set: { token, expiresAt } },
        { new: true }
      );
      if (acquired) return token;

      await BookingLock.create({ owner, date, token, expiresAt });
      return token;
    } catch (err) {
      if (err.code !== 11000) throw err;
    }

    await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS + Math.floor(Math.random() * 15)));
  }

  return null;
}

async function releaseBookingLock(owner, date, token) {
  await BookingLock.findOneAndUpdate(
    { owner, date, token },
    { $set: { token: null, expiresAt: new Date(0) } }
  );
}

// --- Public routes ---

// Get business info by slug
router.get('/public/:slug', async (req, res) => {
  try {
    const user = await User.findOne({ slug: req.params.slug });
    if (!user) return res.status(404).json({ error: 'Business not found' });

    const services = await Service.find({ owner: user._id }).sort({ name: 1 });
    const availability = await Availability.findOne({ owner: user._id });

    res.json({
      business: { name: user.businessName, timezone: user.timezone, slug: user.slug },
      services,
      availability,
    });
  } catch (err) {
    console.error('Get public business error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get available slots for a given date and service
router.get('/public/:slug/slots', async (req, res) => {
  try {
    const { date, serviceId } = req.query;
    if (!date || !serviceId) {
      return res.status(400).json({ error: 'Date and serviceId are required' });
    }
    if (!isValidDateString(date)) {
      return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
    }
    if (!isValidObjectId(serviceId)) {
      return res.status(400).json({ error: 'Invalid serviceId' });
    }

    const user = await User.findOne({ slug: req.params.slug });
    if (!user) return res.status(404).json({ error: 'Business not found' });

    const service = await Service.findOne({ _id: serviceId, owner: user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });

    const availability = await Availability.findOne({ owner: user._id });
    if (!availability) return res.json({ slots: [] });

    const dayName = getDayName(date);
    const dayConfig = availability[dayName];

    if (!dayConfig || !dayConfig.enabled) {
      return res.json({ slots: [] });
    }

    const override = availability.overrides.find((o) => o.date === date);
    if (override && !override.available) {
      return res.json({ slots: [] });
    }

    const dayStart = timeToMinutes(dayConfig.start);
    const dayEnd = timeToMinutes(dayConfig.end);
    const slotDuration = service.duration;

    const existingBookings = await Booking.find({
      owner: user._id,
      date,
      status: 'confirmed',
    });

    const slots = [];
    for (let m = dayStart; m + slotDuration <= dayEnd; m += 30) {
      const slotStart = m;
      const slotEnd = m + slotDuration;
      const timeStr = minutesToTime(slotStart);
      if (isPastBooking(date, timeStr, user.timezone)) continue;

      const overlap = existingBookings.some((b) => {
        const bStart = timeToMinutes(b.startTime);
        const bEnd = timeToMinutes(b.endTime);
        return slotStart < bEnd && slotEnd > bStart;
      });
      if (!overlap) {
        slots.push({ time: timeStr });
      }
    }

    res.json({ slots });
  } catch (err) {
    console.error('Get public slots error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create a booking
router.post('/public/:slug', async (req, res) => {
  let lockToken = null;
  let lockOwnerId = null;
  let lockDate = null;

  try {
    const { serviceId, date, startTime, customerName, customerEmail, customerPhone } = req.body ?? {};
    if (!serviceId || !date || !startTime || !customerName || !customerEmail || !customerPhone) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (!isValidObjectId(serviceId)) {
      return res.status(400).json({ error: 'Invalid serviceId' });
    }
    if (!isValidDateString(date)) {
      return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
    }
    if (!isValidTimeString(startTime)) {
      return res.status(400).json({ error: 'Invalid startTime format (expected HH:MM)' });
    }
    if (typeof customerName !== 'string' || !customerName.trim() || customerName.trim().length > 120) {
      return res.status(400).json({ error: 'Invalid customerName' });
    }
    if (!isValidEmail(customerEmail.trim())) {
      return res.status(400).json({ error: 'Invalid customerEmail' });
    }
    if (typeof customerPhone !== 'string' || !customerPhone.trim() || customerPhone.trim().length > 40) {
      return res.status(400).json({ error: 'Invalid customerPhone' });
    }

    const user = await User.findOne({ slug: req.params.slug });
    if (!user) return res.status(404).json({ error: 'Business not found' });

    const service = await Service.findOne({ _id: serviceId, owner: user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });

    if (isPastBooking(date, startTime, user.timezone)) {
      return res.status(400).json({ error: 'Cannot book a time in the past' });
    }

    const availability = await Availability.findOne({ owner: user._id });
    if (!availability) {
      return res.status(400).json({ error: 'Business has no availability configured' });
    }

    const override = availability.overrides.find((o) => o.date === date);
    if (override && !override.available) {
      return res.status(400).json({ error: 'Selected date is unavailable' });
    }

    const dayName = getDayName(date);
    const dayConfig = availability[dayName];
    if (!dayConfig || !dayConfig.enabled) {
      return res.status(400).json({ error: 'Selected day is outside business availability' });
    }

    const dayStart = timeToMinutes(dayConfig.start);
    const dayEnd = timeToMinutes(dayConfig.end);
    const startMinutes = timeToMinutes(startTime);
    const endMinutes = startMinutes + service.duration;

    if (startMinutes < dayStart || endMinutes > dayEnd) {
      return res.status(400).json({ error: 'Selected time is outside business availability' });
    }

    const endTime = minutesToTime(endMinutes);

    lockOwnerId = user._id;
    lockDate = date;
    lockToken = await acquireBookingLock(lockOwnerId, lockDate);
    if (!lockToken) {
      return res.status(409).json({ error: 'Could not reserve time slot, please try again' });
    }

    const conflict = await Booking.findOne({
      owner: user._id,
      date,
      status: 'confirmed',
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    });

    if (conflict) {
      return res.status(409).json({ error: 'This time slot is no longer available' });
    }

    const booking = await Booking.create({
      owner: user._id,
      service: service._id,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim().toLowerCase(),
      customerPhone: customerPhone.trim(),
      date,
      startTime,
      endTime,
    });

    await releaseBookingLock(lockOwnerId, lockDate, lockToken);
    lockToken = null;

    const populated = await Booking.findById(booking._id).populate('service');

    sendConfirmationToCustomer(populated, service, user);
    sendNotificationToOwner(populated, service, user);

    res.status(201).json({ booking: populated });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'This time slot is no longer available' });
    }
    console.error('Create booking error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    if (lockToken && lockOwnerId && lockDate) {
      try {
        await releaseBookingLock(lockOwnerId, lockDate, lockToken);
      } catch (releaseErr) {
        console.error('Release booking lock error:', releaseErr);
      }
    }
  }
});

// --- Owner routes ---

router.get('/', protect, requireSubscription, async (req, res) => {
  try {
    const bookings = await Booking.find({ owner: req.user._id })
      .populate('service')
      .sort({ date: 1, startTime: 1 });
    res.json({ bookings });
  } catch (err) {
    console.error('List bookings error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/:id/cancel', protect, requireSubscription, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid booking id' });
    }
    const booking = await Booking.findOne({ _id: req.params.id, owner: req.user._id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'cancelled') {
      return res.status(400).json({ error: 'Booking is already cancelled' });
    }
    booking.status = 'cancelled';
    await booking.save();
    res.json({ booking });
  } catch (err) {
    console.error('Cancel booking error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
