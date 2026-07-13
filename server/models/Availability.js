import mongoose from 'mongoose';

const daySchema = new mongoose.Schema({
  enabled: { type: Boolean, default: false },
  start: { type: String, default: '09:00' },
  end: { type: String, default: '17:00' },
}, { _id: false });

const availabilitySchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  monday: { type: daySchema, default: () => ({}) },
  tuesday: { type: daySchema, default: () => ({}) },
  wednesday: { type: daySchema, default: () => ({}) },
  thursday: { type: daySchema, default: () => ({}) },
  friday: { type: daySchema, default: () => ({}) },
  saturday: { type: daySchema, default: () => ({}) },
  sunday: { type: daySchema, default: () => ({}) },
  overrides: [{
    date: { type: String, required: true },
    available: { type: Boolean, default: false },
  }],
}, { timestamps: true });

export default mongoose.model('Availability', availabilitySchema);
