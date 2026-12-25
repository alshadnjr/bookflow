import mongoose from 'mongoose';

const bookingLockSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  date: {
    type: String,
    required: true,
  },
  token: {
    type: String,
    default: null,
  },
  expiresAt: {
    type: Date,
    default: () => new Date(0),
  },
});

bookingLockSchema.index({ owner: 1, date: 1 }, { unique: true });

export default mongoose.model('BookingLock', bookingLockSchema);
