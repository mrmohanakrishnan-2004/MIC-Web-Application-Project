import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

import { createAuditCollector, test } from '../helpers/audit-logging';
import {
  clearLoginForm,
  fillLoginForm,
  loadShopkeeperCredentials,
  openLoginPage,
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

async function assertNoHorizontalOverflow(page: Page) {
  const hasOverflow = await page.evaluate(() => {
    const body = document.body;
    const html = document.documentElement;
    return Math.max(body.scrollWidth, html.scrollWidth) > Math.max(body.clientWidth, html.clientWidth) + 1;
  });

  expect(hasOverflow).toBe(false);
}

test('Shopkeeper dashboard audit', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);
  const creds = loadShopkeeperCredentials();

  if (!creds) {
    throw new Error(
      'Missing PLAYWRIGHT_SHOPKEEPER_USERNAME or PLAYWRIGHT_SHOPKEEPER_PASSWORD in .env.playwright.local',
    );
  }

  await openLoginPage(page, testInfo);

  await expect(
    page.getByRole('heading', {
      name: 'MIC Laundry',
    }),
  ).toBeVisible();

  await page.context().clearCookies();
  await page.goto('/login');
  await fillLoginForm(page, creds.username, creds.password);

  await audit.trackTiming(
    'dashboard-login-submit',
    async () => {
      await submitLogin(page);
      await waitForAuthenticatedArea(page);
    },
    5_000,
  );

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

  await expect(
    page.getByText('Search customers, register walk-in customers and prepare new laundry orders.'),
  ).toBeVisible();

  await expect(
    page.getByRole('heading', {
      name: 'In Process',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('heading', {
      name: 'Customer Search',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /refresh/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /new customer/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /start new order/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /open legacy dashboard/i,
    }),
  ).toBeVisible();

 await expect(
  page.getByRole('button', {
    name: 'Dashboard',
    exact: true,
  }),
).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /customers/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /orders/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: 'In Process',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /delivery/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /reports/i,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /settings/i,
    }),
  ).toBeVisible();

  await assertNoHorizontalOverflow(page);

  await expectNoFatalUi(page);

  await audit.trackTiming(
    'customers-navigation',
    async () => {
      await page.getByRole('button', { name: /customers/i }).click();
      await page.waitForLoadState('networkidle');
    },
    5_000,
  );

  await expect(
    page.getByRole('heading', {
      name: 'Shopkeeper Dashboard',
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('button', {
      name: /new customer/i,
    }),
  ).toBeVisible();

  await audit.trackTiming(
    'orders-navigation',
    async () => {
      await page.getByRole('button', { name: /orders/i }).click();
      await page.waitForLoadState('networkidle');
    },
    5_000,
  );

  await expect(page).toHaveURL(/\/shopkeeper\/orders\/new(?:[/?#]|$)/);

  await audit.trackTiming(
    'in-process-navigation',
    async () => {
      await page.getByRole('button', {
        name: 'In Process',
        exact: true,
      }).click();
      await page.waitForLoadState('networkidle');
    },
    5_000,
  );

  await expect(
    page,
  ).toHaveURL(/\/shopkeeper\/in-process(?:[/?#]|$)/);

  await expect(
    page.getByRole('heading', {
      name: 'In Process',
      exact: true,
    }),
  ).toBeVisible();

  await audit.trackTiming(
    'legacy-dashboard-navigation',
    async () => {
      await page.getByRole('button', {
        name: 'Dashboard',
        exact: true,
      }).click();
      await page.waitForLoadState('networkidle');
      await expect(page).toHaveURL(/^(?:https?:\/\/[^/]+)?\/(?:[?#].*)?$/);
      await expect(
        page.getByRole('heading', {
          name: 'Shopkeeper Dashboard',
          exact: true,
        }),
      ).toBeVisible();

      await page.getByRole('button', {
        name: 'Open Legacy Dashboard',
        exact: true,
      }).click();
      await page.waitForLoadState('networkidle');
    },
    5_000,
  );

  await expect(
    page.getByRole('heading', {
      name: 'Shopkeeper Dashboard',
      exact: true,
    }),
  ).toBeVisible();

  await expectNoFatalUi(page);

  await audit.attach(testInfo);
  await clearLoginForm(page);
});
