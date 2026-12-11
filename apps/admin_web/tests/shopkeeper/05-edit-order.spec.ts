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
  const preferredServices = ['Ironing', 'Wash & Iron', 'Dry Cleaning', 'Saree Prepleating'] as const;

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

async function createControlledOrder(page: Page): Promise<{ orderNumber: string }> {
  await page.goto('/shopkeeper/orders/new');
  await page.waitForLoadState('networkidle');

  await expect(page).toHaveURL(/\/shopkeeper\/orders\/new(?:[/?#]|$)/);
  await expect(page.getByText('CUSTOM ITEM', { exact: true })).toBeVisible();

  const searchInput = page.getByRole('textbox', {
    name: 'Search by mobile or customer name',
    exact: true,
  });
  await expect(searchInput).toBeVisible();
  await searchInput.fill(TEST_CUSTOMER.mobile);
  await page.getByRole('button', { name: 'Search', exact: true }).click();

  const selectCustomerButton = page.getByRole('button', {
    name: 'Select Customer',
    exact: true,
  });
  await expect(selectCustomerButton).toBeVisible();
  await expect(page.getByText(TEST_CUSTOMER.name, { exact: false })).toBeVisible();
  await expect(page.getByText(TEST_CUSTOMER.mobile, { exact: false })).toBeVisible();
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
  expect(rowText).toContain('1 ×');
  expect(rowText).toContain(garmentCardText.split('₹')[0].trim());
  await expect(page.getByText('Grand Total', { exact: true })).toBeVisible();

  const orderNote = `Stage5-Seed-${Date.now()}`;
  await page.getByLabel('Notes').fill(orderNote);

  await page.getByRole('button', { name: 'Save Order', exact: true }).click();
  const paymentDialog = page.getByRole('dialog', {
    name: /^Payment/i,
  });
  await expect(paymentDialog).toBeVisible();
  await expect(paymentDialog).toContainText('Payment option');
  await expect(paymentDialog).toContainText('Grand total');
  await expect(paymentDialog).toContainText('Balance');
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

  const paymentDescription = page.locator('#payment-dialog-description');
  await expect(paymentDescription).toBeVisible();
  const paymentText = (await paymentDescription.textContent()) ?? '';
  const paymentParts = paymentText
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean);
  const orderNumber = paymentParts[2] ?? '';
  expect(orderNumber).toMatch(/^[A-Z0-9-]+$/);

  return { orderNumber };
}

async function findOrderRowByOrderNumber(page: Page, orderNumber: string) {
  const searchBox = page.getByPlaceholder('Search by Order ID, Customer, or Mobile');
  await expect(searchBox).toBeVisible();
  await searchBox.fill(orderNumber);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.waitForLoadState('networkidle').catch(() => undefined);

  const row = page.locator('tbody tr').filter({
    hasText: orderNumber,
    has: page.getByRole('button', { name: 'Actions', exact: true }),
  }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(orderNumber);
  return row;
}

test('Shopkeeper edit order workflow', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);

  await loginAsShopkeeper(page);

  const { orderNumber } = await audit.trackTiming(
    'create-controlled-order',
    async () => {
      const created = await createControlledOrder(page);
      return created;
    },
    10_000,
  );

  testInfo.annotations.push({
    type: 'stage5-order-number',
    description: orderNumber,
  });

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Payment', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/shopkeeper\/orders\/new(?:[/?#]|$)/);

  await page.goto('/shopkeeper/in-process');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);
  await expect(
    page.getByRole('heading', {
      name: 'In Process',
      exact: true,
    }),
  ).toBeVisible();

  const row = await findOrderRowByOrderNumber(page, orderNumber);
  const actionButton = row.getByRole('button', {
    name: 'Actions',
    exact: true,
  });
  await expect(actionButton).toBeVisible();
  await actionButton.click();

  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Edit Order', exact: true })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Edit Order', exact: true }).click();

  await expect(page).toHaveURL(/\/shopkeeper\/orders\/[^/]+\/edit(?:[/?#]|$)/);
  const editOrderButton = page.getByRole('button', {
    name: 'Edit Order',
    exact: true,
  });
  await expect(editOrderButton).toBeVisible();
  await editOrderButton.click();

  const notesField = page.getByLabel('Notes');
  await expect(notesField).toBeVisible();

  const originalNote = await notesField.inputValue();
  const updatedNote = `Stage5-Edit-${Date.now()}`;
  await notesField.fill(updatedNote);
  await expect(notesField).toHaveValue(updatedNote);

  await page.getByRole('button', {
    name: 'Save Order',
    exact: true,
  }).click();

  const paymentDialog = page.getByRole('dialog', {
    name: /^Payment/i,
  });
  await expect(paymentDialog).toBeVisible();
  await expect(paymentDialog).toContainText('confirmed');

  const closeButton = paymentDialog.getByRole('button', {
    name: 'Close',
    exact: true,
  });
  await expect(closeButton).toBeVisible();
  await closeButton.click();
  if (await paymentDialog.isVisible()) {
    await page.keyboard.press('Escape');
  }

  await page.goto('/shopkeeper/in-process');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);

  const persistedRow = await findOrderRowByOrderNumber(page, orderNumber);
  await expect(persistedRow).toContainText(updatedNote);
  await expect(persistedRow).toContainText(TEST_CUSTOMER.name);

  await expectNoFatalUi(page);
  await audit.attach(testInfo);
  await clearLoginForm(page);

  testInfo.annotations.push({
    type: 'stage5-original-note',
    description: originalNote || 'empty',
  });
  testInfo.annotations.push({
    type: 'stage5-updated-note',
    description: updatedNote,
  });
});
