import { Router } from 'express';
import Service from '../models/Service.js';
import { protect, requireSubscription } from '../middleware/auth.js';
import { isValidObjectId } from '../utils/validation.js';

const router = Router();

router.use(protect, requireSubscription);

router.get('/', async (req, res) => {
  try {
    const services = await Service.find({ owner: req.user._id }).sort({ name: 1 });
    res.json({ services });
  } catch (err) {
    console.error('List services error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, duration, price, description } = req.body;
    if (!name || !duration || price === undefined) {
      return res.status(400).json({ error: 'Name, duration, and price are required' });
    }
    if (duration < 5) {
      return res.status(400).json({ error: 'Duration must be at least 5 minutes' });
    }
    if (price < 0) {
      return res.status(400).json({ error: 'Price cannot be negative' });
    }
    const service = await Service.create({ owner: req.user._id, name, duration, price, description });
    res.status(201).json({ service });
  } catch (err) {
    console.error('Create service error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid service id' });
    }
    const service = await Service.findOne({ _id: req.params.id, owner: req.user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });

    const { name, duration, price, description } = req.body;
    if (name !== undefined) service.name = name;
    if (duration !== undefined) {
      if (duration < 5) return res.status(400).json({ error: 'Duration must be at least 5 minutes' });
      service.duration = duration;
    }
    if (price !== undefined) {
      if (price < 0) return res.status(400).json({ error: 'Price cannot be negative' });
      service.price = price;
    }
    if (description !== undefined) service.description = description;

    await service.save();
    res.json({ service });
  } catch (err) {
    console.error('Update service error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid service id' });
    }
    const service = await Service.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!service) return res.status(404).json({ error: 'Service not found' });
    res.json({ message: 'Service deleted' });
  } catch (err) {
    console.error('Delete service error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
