import { expect, type Locator, type Page } from '@playwright/test';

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
  await expect(
    page.getByRole('button', {
      name: /sign in/i,
    }),
  ).toHaveCount(0);
}

async function getFirstActionRow(page: Page): Promise<Locator | null> {
  const row = page.locator('tbody tr').filter({
    has: page.getByRole('button', { name: 'Actions', exact: true }),
  }).first();

  return (await row.count()) ? row : null;
}

async function closeDetailsDrawer(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Order Details', exact: true })).toHaveCount(0);
}

async function closePaymentDialog(page: Page) {
  const closeButton = page.getByRole('button', { name: 'Close', exact: true }).first();
  if (await closeButton.count()) {
    await closeButton.click();
  } else {
    await page.keyboard.press('Escape');
  }
}

test('Shopkeeper global-search rows keep commercial actions only', async ({ page }, testInfo) => {
  const searchTerm = process.env.PLAYWRIGHT_CROSS_BRANCH_ORDER_ID?.trim();
  if (!searchTerm) {
    test.skip(true, 'Set PLAYWRIGHT_CROSS_BRANCH_ORDER_ID to a cross-branch order id to run this regression.');
    return;
  }

  const audit = createAuditCollector(page);

  await loginAsShopkeeper(page);
  await page.goto('/shopkeeper/in-process');
  await page.waitForLoadState('networkidle');

  const searchBox = page.getByRole('textbox', { name: /search/i }).first();
  await expect(searchBox).toBeVisible();
  await searchBox.fill(searchTerm);
  await page.waitForLoadState('networkidle');

  const firstRow = await getFirstActionRow(page);
  if (!firstRow) {
    throw new Error(`Expected a global-search row for ${searchTerm}, but none was found.`);
  }

  const actionButton = firstRow.getByRole('button', {
    name: 'Actions',
    exact: true,
  });
  await actionButton.click();

  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();

  await expect(menu.getByRole('menuitem', { name: 'View Details', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Print Receipt', exact: true })).toBeVisible();

  for (const blockedAction of ['Deliver', 'Branch Transfer', 'Mark Ready', 'Print Tags']) {
    await expect(menu.getByRole('menuitem', { name: blockedAction, exact: true })).toHaveCount(0);
  }

  await menu.getByRole('menuitem', { name: 'View Details', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order Details', exact: true })).toBeVisible();
  await expect(page.getByText('Payment Method', { exact: true })).toBeVisible();
  await closeDetailsDrawer(page);

  await expectNoFatalUi(page);
  await audit.attach(testInfo);
  await clearLoginForm(page);
});

test('Shopkeeper in-process actions audit', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);

  await loginAsShopkeeper(page);

  await audit.trackTiming(
    'navigate-in-process',
    async () => {
      await page.goto('/shopkeeper/in-process');
      await page.waitForLoadState('networkidle');
    },
    5_000,
  );

  await expect(page).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);

  await expect(
    page.getByRole('heading', {
      name: 'In Process',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('columnheader', {
      name: 'UPDATE',
      exact: true,
    }),
  ).toBeVisible();

  await expectNoFatalUi(page);

  const emptyStateHeading = page.getByRole('heading', {
    name: 'No active orders found.',
    exact: true,
  });
  const emptyStateCopy = page.getByText('New confirmed orders will appear here.', {
    exact: true,
  });
  const orderRows = page.locator('tbody tr').filter({
    has: page.getByRole('button', {
      name: 'Actions',
      exact: true,
    }),
  });
  const rowCount = await orderRows.count();

  if (rowCount === 0) {
    await expect(emptyStateHeading).toBeVisible();
    await expect(emptyStateCopy).toBeVisible();

    await audit.attach(testInfo);
    await clearLoginForm(page);
    return;
  }

  const firstRow = await getFirstActionRow(page);
  if (!firstRow) {
    throw new Error('Expected at least one in-process order row, but none was found.');
  }

  await expect(firstRow).toBeVisible();

  const actionButton = firstRow.getByRole('button', {
    name: 'Actions',
    exact: true,
  });
  await expect(actionButton).toBeVisible();
  await actionButton.click();

  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();

  const menuItems = menu.getByRole('menuitem');
  const menuLabels = (await menuItems.allTextContents())
    .map((label) => label.trim())
    .filter(Boolean);

  testInfo.annotations.push({
    type: 'in-process-menu-options',
    description: menuLabels.join(' | ') || 'none',
  });

  await expect(menu.getByRole('menuitem', { name: 'View Details', exact: true })).toBeVisible();

  await menu.getByRole('menuitem', { name: 'View Details', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order Details', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Customer', exact: true })).toBeVisible();
  await closeDetailsDrawer(page);

  if (menuLabels.includes('Edit Order')) {
    await actionButton.click();
    await expect(menu).toBeVisible();
    const editOrderItem = menu.getByRole('menuitem', { name: 'Edit Order', exact: true });
    if (await editOrderItem.isEnabled()) {
      await editOrderItem.click();
      await expect(page).toHaveURL(/\/shopkeeper\/orders\/[^/]+\/edit(?:[/?#]|$)/);
      await expect(page.getByText('Save Changes', { exact: true })).toBeVisible();
      const cancelEditButton = page.getByRole('button', { name: 'Cancel Edit', exact: true });
      if (await cancelEditButton.count()) {
        await cancelEditButton.click();
      } else {
        await page.keyboard.press('Escape');
      }
      await expect(page).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);
      await expect(page.getByRole('heading', { name: 'In Process', exact: true })).toBeVisible();
    } else {
      await page.keyboard.press('Escape');
    }
  }

  const recordPaymentItem = menu.getByRole('menuitem', { name: 'Record Payment', exact: true });
  if (menuLabels.includes('Record Payment')) {
    await actionButton.click();
    await expect(menu).toBeVisible();
    await recordPaymentItem.click();

    const paymentDialog = page.getByRole('dialog', { name: /^Payment/ });
    await expect(paymentDialog).toBeVisible();
    await paymentDialog.getByRole('radio', { name: /^Partially Paid/ }).check();
    await expect(page.getByLabel('Payment method')).toBeVisible();
    await expect(page.getByLabel('Amount paying now')).toBeVisible();
    await expect(page.getByText('Current balance:', { exact: false })).toBeVisible();

    const methodSelect = page.getByLabel('Payment method');
    if (await methodSelect.count()) {
      await methodSelect.click();
      await page.getByRole('option', { name: /upi/i }).click().catch(() => undefined);
      await expect(page.getByLabel('Transaction reference')).toBeVisible();
    }

    await closePaymentDialog(page);
    await expect(paymentDialog).toBeHidden();
    await expect(page).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);
  }

  if (menuLabels.includes('Print Receipt')) {
    testInfo.annotations.push({
      type: 'print-receipt-available',
      description: 'yes',
    });
  }

  if (menuLabels.includes('Mark as Delivered')) {
    testInfo.annotations.push({
      type: 'mark-delivered-available',
      description: 'yes',
    });
  }

  await expectNoFatalUi(page);
  await audit.attach(testInfo);
  await clearLoginForm(page);
});
