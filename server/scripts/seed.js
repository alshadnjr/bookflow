import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Service from '../models/Service.js';
import Availability from '../models/Availability.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/bookflow';

async function seed() {
  await mongoose.connect(MONGODB_URI);

  const demoEmail = process.env.SEED_OWNER_EMAIL || 'demo@bookflow.local';
  const demoPassword = process.env.SEED_OWNER_PASSWORD || 'demo1234';
  const demoSlug = process.env.SEED_OWNER_SLUG || 'demo-studio';

  let owner = await User.findOne({ email: demoEmail });
  if (!owner) {
    owner = await User.create({
      email: demoEmail,
      password: demoPassword,
      businessName: 'Demo Studio',
      timezone: 'UTC',
      slug: demoSlug,
      subscriptionActive: true,
    });
    console.log(`Created demo owner: ${owner.email} (slug: ${owner.slug})`);
  } else {
    console.log(`Demo owner already exists: ${owner.email} (slug: ${owner.slug})`);
  }

  const servicesToSeed = [
    {
      name: 'Consultation',
      duration: 60,
      price: 80,
      description: '60-minute consultation session.',
    },
    {
      name: 'Quick Check-in',
      duration: 30,
      price: 40,
      description: '30-minute follow-up call.',
    },
  ];

  for (const s of servicesToSeed) {
    const existing = await Service.findOne({ owner: owner._id, name: s.name });
    if (!existing) {
      await Service.create({ owner: owner._id, ...s });
      console.log(`Created service: ${s.name}`);
    }
  }

  const existingAvailability = await Availability.findOne({ owner: owner._id });
  if (!existingAvailability) {
    await Availability.create({
      owner: owner._id,
      monday: { enabled: true, start: '09:00', end: '17:00' },
      tuesday: { enabled: true, start: '09:00', end: '17:00' },
      wednesday: { enabled: true, start: '09:00', end: '17:00' },
      thursday: { enabled: true, start: '09:00', end: '17:00' },
      friday: { enabled: true, start: '09:00', end: '17:00' },
      saturday: { enabled: false, start: '09:00', end: '17:00' },
      sunday: { enabled: false, start: '09:00', end: '17:00' },
      overrides: [],
    });
    console.log('Created default weekday availability (Mon-Fri 09:00-17:00 UTC)');
  }

  console.log('Seed complete.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
