import { expect, type Page } from '@playwright/test';

import { createAuditCollector, test } from '../helpers/audit-logging';
import {
  clearLoginForm,
  fillLoginForm,
  loadShopkeeperCredentials,
  submitLogin,
  waitForAuthenticatedArea,
} from '../helpers/auth';
import { expectNoFatalUi } from '../helpers/workflow-assertions';

test.describe.configure({ mode: 'serial' });

test.use({
  screenshot: 'off',
  video: 'off',
  trace: 'off',
});

const TEST_CUSTOMER = {
  name: 'Playwright Test Customer',
  mobile: '9000009999',
};

async function loginAsShopkeeper(page: Page) {
  const creds = loadShopkeeperCredentials();

  if (!creds) {
    throw new Error(
      'Missing PLAYWRIGHT_SHOPKEEPER_USERNAME or PLAYWRIGHT_SHOPKEEPER_PASSWORD in .env.playwright.local',
    );
  }

  await page.context().clearCookies();
  await page.goto('/login');
  await fillLoginForm(page, creds.username, creds.password);
  await submitLogin(page);
  await waitForAuthenticatedArea(page);

  await expect(
    page.getByRole('heading', {
      name: 'Shopkeeper Dashboard',
      exact: true,
    }),
  ).toBeVisible();
}

async function selectFirstAvailableService(page: Page) {
  const preferredServices = [
    'Ironing',
    'Wash & Iron',
    'Dry Cleaning',
    'Saree Prepleating',
  ] as const;

  for (const label of preferredServices) {
    const button = page.getByRole('button', { name: label, exact: true });
    if (await button.count()) {
      await button.click();
      return label;
    }
  }

  throw new Error('No approved service tab was available on the New Order page.');
}

async function selectFirstGarment(page: Page) {
  const garmentCard = page.locator('main [role="button"]').filter({
    hasText: /₹/,
  }).first();

  await expect(garmentCard).toBeVisible();
  const cardText = (await garmentCard.textContent()) ?? '';
  await garmentCard.click();
  return cardText;
}

test('Shopkeeper new order workflow', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);

  await loginAsShopkeeper(page);

  await audit.trackTiming(
    'navigate-new-order',
    async () => {
      await page.goto('/shopkeeper/orders/new');
      await page.waitForLoadState('networkidle');
    },
    5_000,
  );

  await expect(page).toHaveURL(/\/shopkeeper\/orders\/new(?:[/?#]|$)/);

  await expect(
    page.getByText('CUSTOM ITEM', {
      exact: true,
    }),
  ).toBeVisible();

  const searchInput = page.getByRole('textbox', { name: 'Search by mobile or customer name', exact: true });
  await expect(searchInput).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add New', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Advanced Search', exact: true })).toBeVisible();

  await searchInput.fill(TEST_CUSTOMER.mobile);
  await page.getByRole('button', { name: 'Search', exact: true }).click();

  const selectCustomerButton = page.getByRole('button', {
    name: 'Select Customer',
    exact: true,
  });
  await expect(selectCustomerButton).toBeVisible();
  const customerName = page.getByText(TEST_CUSTOMER.name, {
    exact: false,
  });
  const customerMobile = page.getByText(TEST_CUSTOMER.mobile, {
    exact: false,
  });
  await expect(customerName).toBeVisible();
  await expect(customerMobile).toBeVisible();
  await expect(selectCustomerButton).toHaveCount(1);
  await selectCustomerButton.click();
  const selectedServiceLabel = await selectFirstAvailableService(page);
  await expect(
    page.getByRole('button', {
      name: selectedServiceLabel,
      exact: true,
    }),
  ).toBeVisible();

  await expect(page.getByText('Active group:', { exact: false })).toBeVisible();

  const garmentCardText = await selectFirstGarment(page);

  const cartRow = page.locator('[data-cart-key]').first();
  await expect(cartRow).toBeVisible();
  const rowText = (await cartRow.textContent()) ?? '';
  const priceMatches = [...rowText.matchAll(/₹([0-9]+\.[0-9]{2})/g)].map((match) => match[1]);

  expect(priceMatches.length).toBeGreaterThanOrEqual(2);
  expect(priceMatches[0]).toBe(priceMatches[priceMatches.length - 1]);
  expect(rowText).toContain('1 ×');
  expect(rowText).toContain(garmentCardText.split('₹')[0].trim());

  await expect(page.getByText('Grand Total', { exact: true })).toBeVisible();
  const summaryText = page.getByText(/Grand Total/i).locator('xpath=..');
  await expect(summaryText).toContainText(priceMatches[0]);

  const orderNote = `PW-E2E-${Date.now()}`;
  await page.getByLabel('Notes').fill(orderNote);

  await audit.trackTiming(
    'save-new-order',
    async () => {
      await page.getByRole('button', { name: 'Save Order', exact: true }).click();
      const paymentDialog = page.getByRole('dialog', {
        name: /^Payment/i,
      });
      await expect(paymentDialog).toBeVisible();
      await expect(
        paymentDialog.getByRole('button', {
          name: 'Save Payment',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        paymentDialog.getByRole('button', {
          name: 'Close',
          exact: true,
        }),
      ).toBeVisible();
      await expect(paymentDialog).toContainText('Payment option');
      await expect(paymentDialog).toContainText('Grand total');
      await expect(paymentDialog).toContainText('Balance');
    },
    5_000,
  );
  await expectNoFatalUi(page);
  await audit.attach(testInfo);
  await clearLoginForm(page);
});