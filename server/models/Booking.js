import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  service: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Service',
    required: true,
  },
  customerName: {
    type: String,
    required: true,
    trim: true,
  },
  customerEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  customerPhone: {
    type: String,
    required: true,
    trim: true,
  },
  date: {
    type: String,
    required: true,
  },
  startTime: {
    type: String,
    required: true,
  },
  endTime: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ['confirmed', 'cancelled'],
    default: 'confirmed',
  },
  rescheduleCount: {
    type: Number,
    default: 0,
  },
  // SHA-256 of the customer's private link token; never returned by queries
  manageTokenHash: {
    type: String,
    select: false,
  },
}, { timestamps: true });

bookingSchema.index(
  { owner: 1, date: 1, startTime: 1 },
  { unique: true, partialFilterExpression: { status: 'confirmed' } }
);
bookingSchema.index({ owner: 1, status: 1 });
bookingSchema.index({ manageTokenHash: 1 }, { unique: true, sparse: true });

export default mongoose.model('Booking', bookingSchema);
