import crypto from 'node:crypto';

const TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;

// The raw token only ever goes to the customer. The database keeps a hash, so a
// leaked backup cannot be used to change bookings.
export function createManageToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashManageToken(token) };
}

export function hashManageToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isValidManageToken(token) {
  return typeof token === 'string' && TOKEN_REGEX.test(token);
}
