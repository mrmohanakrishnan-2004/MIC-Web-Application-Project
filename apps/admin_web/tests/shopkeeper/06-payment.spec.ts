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
} as const;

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
  const garmentCard = page
    .locator('main [role="button"]')
    .filter({ hasText: /₹/ })
    .first();

  await expect(garmentCard).toBeVisible();
  const cardText = (await garmentCard.textContent()) ?? '';
  await garmentCard.click();
  return cardText;
}

function extractOrderNumber(paymentText: string) {
  const normalized = paymentText.replace(/\u00c2/g, '').replace(/\s+/g, ' ');
  const match = normalized.match(/\b[A-Z]{2,5}-[A-Z0-9-]+\b/);
  if (!match) {
    throw new Error(`Unable to extract the generated order number from payment dialog text: ${normalized}`);
  }
  return match[0];
}

function extractCurrencyValue(text: string, label: string) {
  const pattern = new RegExp(`${label}\\s*:?.*?(₹\\s*[0-9,]+\\.[0-9]{2})`, 'i');
  const match = text.replace(/\u00c2/g, '').replace(/\s+/g, ' ').match(pattern);
  return match?.[1].replace(/\s+/g, ' ').trim() ?? '';
}

async function createControlledOrderAndPay(page: Page) {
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
  expect(rowText).toMatch(/1\s*×/);
  const garmentName = garmentCardText
    .replace(/₹[\d,.]+.*/, '')
    .trim();
  expect(rowText).toContain(garmentName);
  await expect(page.getByText('Grand Total', { exact: true })).toBeVisible();

  const orderNote = `Stage6-Seed-${Date.now()}`;
  await page.getByLabel('Notes').fill(orderNote);

  await page.getByRole('button', { name: 'Save Order', exact: true }).click();

  const paymentDialog = page.getByRole('dialog', {
    name: /^Payment/i,
  });
  await expect(paymentDialog).toBeVisible();
  await expect(paymentDialog).toContainText(TEST_CUSTOMER.name);
  await expect(paymentDialog).toContainText(TEST_CUSTOMER.mobile);
  await expect(paymentDialog).toContainText('Payment option');
  await expect(paymentDialog).toContainText('Payment method');
  await expect(paymentDialog).toContainText('Amount paying now');
  await expect(paymentDialog).toContainText('Grand total');
  await expect(paymentDialog).toContainText('Balance');

  const paymentMethodSelect = paymentDialog.getByRole('combobox', {
    name: 'Payment method',
    exact: true,
  });
  await expect(paymentMethodSelect).toBeVisible();
  await paymentMethodSelect.click();

  const paymentOptionList = page.getByRole('option');
  await expect(paymentOptionList.first()).toBeVisible();
  const availableMethods = (await paymentOptionList.allTextContents())
    .map((method) => method.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const preferredMethod = availableMethods.includes('Cash')
    ? 'Cash'
    : availableMethods[0];

  if (!preferredMethod) {
    throw new Error('No supported payment methods were available in the payment dialog.');
  }

  await page.getByRole('option', {
    name: preferredMethod,
    exact: true,
  }).click();

  await expect(paymentMethodSelect).toContainText(preferredMethod);

  const dialogTextBeforeSave = (await paymentDialog.textContent()) ?? '';
  const grandTotalText = extractCurrencyValue(dialogTextBeforeSave, 'Confirmed grand total');
  const amountInput = paymentDialog.getByLabel('Amount paying now');
  await expect(amountInput).toBeVisible();
  await expect(amountInput).toHaveValue(/^[0-9]+(?:\.[0-9]{1,2})?$/);

  await expect(paymentDialog.getByRole('button', { name: 'Save Payment', exact: true })).toBeVisible();
  await paymentDialog.getByRole('button', { name: 'Save Payment', exact: true }).click();

  await expect(paymentDialog).toContainText('Payment recorded successfully');
  await expect(paymentDialog).toContainText('Paid now');
  await expect(paymentDialog).toContainText('Total paid');
  await expect(paymentDialog).toContainText('Remaining');
  await expect(paymentDialog).toContainText('Method');
  await expect(paymentDialog).toContainText('Paid');

  const paymentResultText = (await paymentDialog.textContent()) ?? '';
  const amountPaidNow = extractCurrencyValue(paymentResultText, 'Paid now') || grandTotalText;
  const totalPaid = extractCurrencyValue(paymentResultText, 'Total paid') || grandTotalText;
  const remainingBalance = extractCurrencyValue(paymentResultText, 'Remaining') || '₹0.00';
  const finalPaymentStatus = paymentResultText.includes('Paid') ? 'Paid' : 'Unknown';

  if (await paymentDialog.isVisible()) {
    await page.keyboard.press('Escape');
  }

  await expect(page).toHaveURL(/\/shopkeeper\/orders\/new(?:[/?#]|$)/);

  return {
    orderNumber: extractOrderNumber(dialogTextBeforeSave),
    paymentMethods: availableMethods,
    selectedMethod: preferredMethod,
    amountPaidNow,
    totalPaid,
    remainingBalance,
    finalPaymentStatus,
  };
}

async function findOrderRowByOrderNumber(page: Page, orderNumber: string) {
  const searchBox = page.getByPlaceholder('Search by Order ID, Customer, or Mobile');
  await expect(searchBox).toBeVisible();
  await searchBox.fill(orderNumber);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.waitForLoadState('networkidle').catch(() => undefined);

  const row = page
    .locator('tbody tr')
    .filter({
      hasText: orderNumber,
      has: page.getByRole('button', { name: 'Actions', exact: true }),
    })
    .first();

  await expect(row).toBeVisible();
  await expect(row).toContainText(orderNumber);
  return row;
}

test('Shopkeeper payment workflow', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);

  await loginAsShopkeeper(page);

  const created = await audit.trackTiming(
    'create-controlled-order-and-pay',
    async () => createControlledOrderAndPay(page),
    15_000,
  );

  testInfo.annotations.push({
    type: 'stage6-order-number',
    description: created.orderNumber,
  });

  await page.goto('/shopkeeper/in-process');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);
  await expect(page.getByRole('heading', { name: 'In Process', exact: true })).toBeVisible();

  const row = await findOrderRowByOrderNumber(page, created.orderNumber);
  await expect(row).toContainText('PAID');
  await expect(row).not.toContainText('Due:');

  await row.click();

  const detailsDrawer = page.getByRole('presentation').filter({ hasText: created.orderNumber });
  await expect(detailsDrawer).toBeVisible();
  await expect(detailsDrawer).toContainText(created.orderNumber);
  await expect(detailsDrawer).toContainText('Paid');
  await expect(detailsDrawer).toContainText('Pending');
  await expect(detailsDrawer).toContainText('₹0.00');
  await expect(detailsDrawer).toContainText(TEST_CUSTOMER.name);
  await expect(detailsDrawer).toContainText(TEST_CUSTOMER.mobile);

  await expectNoFatalUi(page);
  await audit.attach(testInfo);
  await clearLoginForm(page);

  testInfo.annotations.push(
    {
      type: 'stage6-payment-methods',
      description: created.paymentMethods.join(', '),
    },
    {
      type: 'stage6-selected-method',
      description: created.selectedMethod,
    },
    {
      type: 'stage6-amount-paid',
      description: created.amountPaidNow,
    },
    {
      type: 'stage6-remaining-balance',
      description: created.remainingBalance,
    },
    {
      type: 'stage6-payment-status',
      description: created.finalPaymentStatus,
    },
    {
      type: 'stage6-total-paid',
      description: created.totalPaid,
    },
  );
});
