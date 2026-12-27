import { test, expect } from '@playwright/test';

function getNextWeekday(targetDayIndex = 2, daysAheadMin = 3) {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysAheadMin);
  while (d.getUTCDay() !== targetDayIndex) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

test('demo owner can sign in and view dashboard', async ({ page }) => {
  await page.goto('/login');
  await page.getByPlaceholder('you@example.com').fill('demo@bookflow.local');
  await page.getByPlaceholder('Your password').fill('demo1234');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole('heading', { name: 'BookFlow' })).toBeVisible();
});

test('public visitor can complete a booking flow (email & Stripe mocked)', async ({ page }) => {
  // Mock Stripe checkout redirect in case user visits billing
  await page.route('**/api/billing/create-checkout-session', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ url: 'http://127.0.0.1:5173/dashboard?billing=success' }),
    });
  });

  await page.goto('/book/demo-studio');
  await expect(page.getByRole('heading', { name: 'Demo Studio' })).toBeVisible();

  // Step 1: Select service
  await page.getByRole('button', { name: /Consultation/ }).click();

  // Step 2: Pick a future Tuesday date and first available slot
  const futureDate = getNextWeekday(2);
  await page.locator('input[type="date"]').fill(futureDate);
  await expect(page.getByRole('heading', { name: 'Available times' })).toBeVisible();
  await page.getByRole('button', { name: '10:00' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  // Step 3: Fill customer details and confirm
  await page.getByPlaceholder('Your name').fill('Playwright Visitor');
  await page.getByPlaceholder('you@example.com').fill('visitor@example.com');
  await page.getByPlaceholder('+1 (555) 000-0000').fill('+15559876543');
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  await expect(page.getByRole('heading', { name: 'Booking confirmed!' })).toBeVisible();
});

test('customer can reschedule and then cancel from the private link', async ({ page }) => {
  await page.goto('/book/demo-studio');
  await page.getByRole('button', { name: /Quick Check-in/ }).click();
  await page.locator('input[type="date"]').fill(getNextWeekday(3, 10));
  await page.getByRole('button', { name: '09:00' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByPlaceholder('Your name').fill('Link Visitor');
  await page.getByPlaceholder('you@example.com').fill('link@example.com');
  await page.getByPlaceholder('+1 (555) 000-0000').fill('+15559876543');
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  await page.getByRole('link', { name: 'Reschedule or cancel' }).click();
  await expect(page).toHaveURL(/\/manage\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByText('09:00 - 09:30')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Add to calendar' }).click();
  expect((await download).suggestedFilename()).toBe('booking.ics');

  await page.getByRole('button', { name: 'Reschedule' }).click();
  await page.getByLabel('New date').fill(getNextWeekday(4, 10));
  await page.getByRole('button', { name: '15:00' }).click();
  await page.getByRole('button', { name: 'Save new time' }).click();
  await expect(page.getByText('Your booking has a new time.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('15:00 - 15:30')).toBeVisible();

  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByText('This booking is cancelled.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Book again' })).toBeVisible();
});

test('a wrong private link explains what to do', async ({ page }) => {
  await page.goto(`/manage/${'A'.repeat(43)}`);
  await expect(page.getByRole('heading', { name: 'Booking not found' })).toBeVisible();
});
