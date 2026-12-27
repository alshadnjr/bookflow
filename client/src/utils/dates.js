export function formatDate(date) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  );
}

// Today's date (YYYY-MM-DD) where the business is, not where the customer is.
export function todayIn(timezone) {
  const format = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  try {
    return format(timezone || 'UTC');
  } catch {
    return format('UTC');
  }
}
