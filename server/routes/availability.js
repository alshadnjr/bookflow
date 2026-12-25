import { Router } from 'express';
import Availability from '../models/Availability.js';
import { protect, requireSubscription } from '../middleware/auth.js';

const router = Router();

router.use(protect, requireSubscription);

router.get('/', async (req, res) => {
  try {
    let availability = await Availability.findOne({ owner: req.user._id });
    if (!availability) {
      availability = await Availability.create({ owner: req.user._id });
    }
    res.json({ availability });
  } catch (err) {
    console.error('Get availability error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/', async (req, res) => {
  try {
    const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    const update = {};
    for (const day of days) {
      if (req.body[day]) {
        update[`${day}.enabled`] = req.body[day].enabled ?? false;
        update[`${day}.start`] = req.body[day].start || '09:00';
        update[`${day}.end`] = req.body[day].end || '17:00';
      }
    }

    let availability = await Availability.findOne({ owner: req.user._id });
    if (!availability) {
      availability = new Availability({ owner: req.user._id });
    }

    Object.assign(availability, update);
    await availability.save();
    res.json({ availability });
  } catch (err) {
    console.error('Update availability error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/overrides', async (req, res) => {
  try {
    let availability = await Availability.findOne({ owner: req.user._id });
    if (!availability) {
      availability = new Availability({ owner: req.user._id });
    }

    const { date, available } = req.body;
    if (!date) return res.status(400).json({ error: 'Date is required' });

    const idx = availability.overrides.findIndex(o => o.date === date);
    if (idx > -1) {
      availability.overrides[idx].available = available;
    } else {
      availability.overrides.push({ date, available });
    }

    await availability.save();
    res.json({ availability });
  } catch (err) {
    console.error('Update availability override error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/overrides/:date', async (req, res) => {
  try {
    let availability = await Availability.findOne({ owner: req.user._id });
    if (!availability) return res.status(404).json({ error: 'Availability not found' });

    availability.overrides = availability.overrides.filter(o => o.date !== req.params.date);
    await availability.save();
    res.json({ availability });
  } catch (err) {
    console.error('Delete availability override error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
