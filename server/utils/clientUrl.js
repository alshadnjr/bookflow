export function getClientBaseUrl() {
  const rawUrl = process.env.CLIENT_URL;
  if (rawUrl) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('CLIENT_URL must be a valid URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('CLIENT_URL must use http or https protocol');
    }
    return rawUrl.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CLIENT_URL must be configured in production');
  }
  return 'http://localhost:5173';
}
