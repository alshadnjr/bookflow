import { Router } from 'express';
import Booking from '../models/Booking.js';
import Service from '../models/Service.js';
import User from '../models/User.js';
import Availability from '../models/Availability.js';
import { protect, requireSubscription } from '../middleware/auth.js';
import { acquireBookingLock, releaseBookingLock } from '../utils/bookingLock.js';
import { sendCancellation, sendConfirmationToCustomer, sendNotificationToOwner } from '../utils/email.js';
import { createManageToken } from '../utils/manageToken.js';
import { findConflict, getOpenSlots, getTimeError } from '../utils/scheduling.js';
import {
  isValidDateString,
  isValidEmail,
  isValidObjectId,
  isValidTimeString,
  minutesToTime,
  timeToMinutes,
} from '../utils/validation.js';

const router = Router();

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

    res.json({ slots: await getOpenSlots(user, date, service.duration) });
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
    if (typeof customerEmail !== 'string' || !isValidEmail(customerEmail.trim())) {
      return res.status(400).json({ error: 'Invalid customerEmail' });
    }
    if (typeof customerPhone !== 'string' || !customerPhone.trim() || customerPhone.trim().length > 40) {
      return res.status(400).json({ error: 'Invalid customerPhone' });
    }

    const user = await User.findOne({ slug: req.params.slug });
    if (!user) return res.status(404).json({ error: 'Business not found' });

    const service = await Service.findOne({ _id: serviceId, owner: user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });

    const timeError = await getTimeError(user, date, startTime, service.duration);
    if (timeError) return res.status(400).json({ error: timeError });

    const endTime = minutesToTime(timeToMinutes(startTime) + service.duration);

    lockOwnerId = user._id;
    lockDate = date;
    lockToken = await acquireBookingLock(lockOwnerId, lockDate);
    if (!lockToken) {
      return res.status(409).json({ error: 'Could not reserve time slot, please try again' });
    }

    const conflict = await findConflict(user._id, date, startTime, endTime);
    if (conflict) {
      return res.status(409).json({ error: 'This time slot is no longer available' });
    }

    const { token: manageToken, hash: manageTokenHash } = createManageToken();
    const booking = await Booking.create({
      owner: user._id,
      service: service._id,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim().toLowerCase(),
      customerPhone: customerPhone.trim(),
      date,
      startTime,
      endTime,
      manageTokenHash,
    });

    await releaseBookingLock(lockOwnerId, lockDate, lockToken);
    lockToken = null;

    const populated = await Booking.findById(booking._id).populate('service');

    sendConfirmationToCustomer(populated, service, user, manageToken);
    sendNotificationToOwner(populated, service, user);

    res.status(201).json({ booking: populated, manageToken });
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
    const booking = await Booking.findOne({ _id: req.params.id, owner: req.user._id }).populate('service');
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'cancelled') {
      return res.status(400).json({ error: 'Booking is already cancelled' });
    }
    booking.status = 'cancelled';
    await booking.save();
    sendCancellation(booking, booking.service, req.user, { notifyOwner: false });
    res.json({ booking });
  } catch (err) {
    console.error('Cancel booking error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
