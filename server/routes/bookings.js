import { Router } from 'express';
import Booking from '../models/Booking.js';
import Service from '../models/Service.js';
import User from '../models/User.js';
import Availability from '../models/Availability.js';
import { protect, requireSubscription } from '../middleware/auth.js';
import { sendConfirmationToCustomer, sendNotificationToOwner } from '../utils/email.js';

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
    res.status(500).json({ error: err.message });
  }
});

// Get available slots for a given date and service
router.get('/public/:slug/slots', async (req, res) => {
  try {
    const { date, serviceId } = req.query;
    if (!date || !serviceId) {
      return res.status(400).json({ error: 'Date and serviceId are required' });
    }

    const user = await User.findOne({ slug: req.params.slug });
    if (!user) return res.status(404).json({ error: 'Business not found' });

    const service = await Service.findOne({ _id: serviceId, owner: user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });

    const availability = await Availability.findOne({ owner: user._id });
    if (!availability) return res.json({ slots: [] });

    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const dateObj = new Date(date + 'T00:00:00');
    const dayName = dayNames[dateObj.getDay()];
    const dayConfig = availability[dayName];

    if (!dayConfig || !dayConfig.enabled) {
      return res.json({ slots: [] });
    }

    const override = availability.overrides.find(o => o.date === date);
    if (override && !override.available) {
      return res.json({ slots: [] });
    }

    const [startH, startM] = dayConfig.start.split(':').map(Number);
    const [endH, endM] = dayConfig.end.split(':').map(Number);
    const dayStart = startH * 60 + startM;
    const dayEnd = endH * 60 + endM;
    const slotDuration = service.duration;

    const existingBookings = await Booking.find({
      owner: user._id,
      date,
      status: 'confirmed',
    });

    const generateSlots = () => {
      const slots = [];
      for (let m = dayStart; m + slotDuration <= dayEnd; m += 30) {
        const slotStart = m;
        const slotEnd = m + slotDuration;
        const overlap = existingBookings.some(b => {
          const [bSH, bSM] = b.startTime.split(':').map(Number);
          const [bEH, bEM] = b.endTime.split(':').map(Number);
          const bStart = bSH * 60 + bSM;
          const bEnd = bEH * 60 + bEM;
          return slotStart < bEnd && slotEnd > bStart;
        });
        if (!overlap) {
          const h = Math.floor(slotStart / 60);
          const min = slotStart % 60;
          slots.push({
            time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
          });
        }
      }
      return slots;
    };

    const slots = generateSlots();
    res.json({ slots });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create a booking
router.post('/public/:slug', async (req, res) => {
  try {
    const { serviceId, date, startTime, customerName, customerEmail, customerPhone } = req.body;
    if (!serviceId || !date || !startTime || !customerName || !customerEmail || !customerPhone) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const user = await User.findOne({ slug: req.params.slug });
    if (!user) return res.status(404).json({ error: 'Business not found' });

    const service = await Service.findOne({ _id: serviceId, owner: user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });

    const [sH, sM] = startTime.split(':').map(Number);
    const startMinutes = sH * 60 + sM;
    const endMinutes = startMinutes + service.duration;
    const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;

    const conflict = await Booking.findOne({
      owner: user._id,
      date,
      status: 'confirmed',
      $or: [
        { startTime: { $lt: endTime }, endTime: { $gt: startTime } },
      ],
    });

    if (conflict) {
      return res.status(409).json({ error: 'This time slot is no longer available' });
    }

    const booking = await Booking.create({
      owner: user._id,
      service: service._id,
      customerName,
      customerEmail,
      customerPhone,
      date,
      startTime,
      endTime,
    });

    const populated = await Booking.findById(booking._id).populate('service');

    sendConfirmationToCustomer(populated, service, user);
    sendNotificationToOwner(populated, service, user);

    res.status(201).json({ booking: populated });
  } catch (err) {
    res.status(500).json({ error: err.message });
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
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/cancel', protect, requireSubscription, async (req, res) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, owner: req.user._id });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'cancelled') {
      return res.status(400).json({ error: 'Booking is already cancelled' });
    }
    booking.status = 'cancelled';
    await booking.save();
    res.json({ booking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
