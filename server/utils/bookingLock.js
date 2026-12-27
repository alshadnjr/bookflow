import crypto from 'node:crypto';
import BookingLock from '../models/BookingLock.js';

const LOCK_LEASE_MS = 10_000;
const LOCK_WAIT_MS = 3_000;
const LOCK_RETRY_MS = 25;

export async function acquireBookingLock(owner, date) {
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

export async function releaseBookingLock(owner, date, token) {
  await BookingLock.findOneAndUpdate(
    { owner, date, token },
    { $set: { token: null, expiresAt: new Date(0) } }
  );
}
