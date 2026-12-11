import { expect, test } from '@playwright/test';
import { formatExpectedDeliveryDate } from '../../src/pages/shopkeeper/in-process/formatters';
import { fillLoginForm, loadShopkeeperCredentials, submitLogin, waitForAuthenticatedArea } from '../helpers/auth';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('expected delivery follows the Placed date in India across calendar boundaries', () => {
  const cases = [
    ['2026-11-18T13:24:00+05:30', '25 Nov 2026'],
    ['2026-12-31T18:30:00Z', '08 Jan 2027'],
    ['2024-02-22T23:59:00+05:30', '29 Feb 2024'],
    ['2026-02-24', '03 Mar 2026'],
    ['', '—'],
    ['invalid', '—'],
  ];
  for (const [placed, expected] of cases) {
    expect(formatExpectedDeliveryDate(placed)).toBe(expected);
  }
});

test('staging shopkeeper sees expected delivery between Delivery and Notes', async ({ page, baseURL }) => {
  const stagingHosts = ['mic-laundry-staging.pages.dev', 'staging.mic-laundry-management-system.pages.dev'];
  test.skip(!baseURL || !stagingHosts.includes(new URL(baseURL).hostname), 'Requires the staging deployment');
  const credentials = loadShopkeeperCredentials();
  if (!credentials) throw new Error('Configure the staging shopkeeper test account in .env.playwright.local');
  await page.goto('/login');
  await fillLoginForm(page, credentials.username, credentials.password);
  await submitLogin(page);
  await waitForAuthenticatedArea(page);
  await page.goto('/shopkeeper/in-process');

  const table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'EXPECTED DELIVERY DATE' }) });
  const headers = table.getByRole('columnheader');
  await expect(headers.nth(4)).toHaveText('DELIVERY');
  await expect(headers.nth(5)).toHaveText('EXPECTED DELIVERY DATE');
  await expect(headers.nth(6)).toHaveText('NOTES');

  const rows = table.locator('tbody tr').filter({ has: page.getByText(/^\d+ Orders?$/) });
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    const cells = row.getByRole('cell');
    const placed = (await cells.nth(1).innerText()).split('\n')[0].trim();
    if (placed === '—') {
      await expect(cells.nth(5)).toHaveText('—');
      continue;
    }
    const expected = new Date(placed + ' 12:00:00 GMT');
    expected.setUTCDate(expected.getUTCDate() + 7);
    await expect(cells.nth(5)).toHaveText(expected.toLocaleDateString('en-IN', {
      timeZone: 'UTC', year: 'numeric', month: 'short', day: '2-digit',
    }));
  }
});
