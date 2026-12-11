import { expect } from '@playwright/test';

import { createAuditCollector, test } from '../helpers/audit-logging';
import {
  clearLoginForm,
  fillLoginForm,
  loadShopkeeperCredentials,
  logout,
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

test('Shopkeeper authentication audit', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);
  const creds = loadShopkeeperCredentials();

  if (!creds) {
    throw new Error(
      'Missing PLAYWRIGHT_SHOPKEEPER_USERNAME or PLAYWRIGHT_SHOPKEEPER_PASSWORD in .env.playwright.local',
    );
  }

  let postLoginUrl = '';
  let protectedRouteUrl = '';

  try {
    await openLoginPage(page, testInfo);

    await expect(
      page.getByRole('heading', {
        name: 'MIC Laundry',
      }),
    ).toBeVisible();

    await expect(page.getByLabel(/email/i)).toBeVisible();

    await expect(
      page.locator('input[type="password"]'),
    ).toBeVisible();

    await expect(
      page.getByRole('button', {
        name: /show password|hide password/i,
      }),
    ).toBeVisible();

    await expect(
      page.getByRole('button', {
        name: /sign in/i,
      }),
    ).toBeVisible();

    await expectNoFatalUi(page);

    // Password show/hide test
    await page
      .getByLabel(/email/i)
      .fill('pw-toggle@example.invalid');

    await page
      .locator('input[type="password"]')
      .fill('TempToggle123!');

    await expect(
      page.locator('input[type="password"]'),
    ).toHaveAttribute('type', 'password');

    await page
      .getByRole('button', {
        name: /show password/i,
      })
      .click();

    await expect(
      page.locator('input[type="text"]'),
    ).toBeVisible();

    await page
      .getByRole('button', {
        name: /hide password/i,
      })
      .click();

    await expect(
      page.locator('input[type="password"]'),
    ).toBeVisible();

    await clearLoginForm(page);

    // Invalid login test
    await page
      .getByLabel(/email/i)
      .fill('pw-invalid@example.invalid');

    await page
      .locator('input[type="password"]')
      .fill('DefinitelyWrong123!');

    await audit.trackTiming(
      'invalid-login-submit',
      async () => {
        await submitLogin(page);

        await expect(page.getByRole('alert')).toContainText(
          /incorrect|unable to sign in|invalid|network error/i,
          {
            timeout: 15_000,
          },
        );

        await expect(page).toHaveURL(/login/);
      },
      3000,
    );

    await clearLoginForm(page);
    await expectNoFatalUi(page);

    // Valid Shopkeeper login test
    await page.context().clearCookies();
    await page.goto('/login');

    await fillLoginForm(
      page,
      creds.username,
      creds.password,
    );

    await audit.trackTiming(
      'valid-login-submit',
      async () => {
        await submitLogin(page);
        await waitForAuthenticatedArea(page);
      },
      5000,
    );

    await expect(page).not.toHaveURL(/\/login$/);

    await expect(
      page.getByLabel(/email/i),
    ).toHaveCount(0);

    await expect(
      page.getByRole('heading', {
        name: 'Shopkeeper Dashboard',
        exact: true,
      }),
    ).toBeVisible();

    await expect(
      page
        .getByText('Customers', {
          exact: true,
        })
        .first(),
    ).toBeVisible();

    await expectNoFatalUi(page);

    postLoginUrl = page.url();

    // Protected route test
    await audit.trackTiming(
      'protected-route-check',
      async () => {
        await page.goto('/orders');
        await page.waitForLoadState('networkidle');
      },
      3000,
    );

    protectedRouteUrl = page.url();

    expect(protectedRouteUrl).not.toContain('/login');

    // Session restoration test
    await audit.trackTiming(
      'session-restore',
      async () => {
        await page.reload();
        await page.waitForLoadState('networkidle');
      },
      5000,
    );

    await expectNoFatalUi(page);

    const branchLabel = page.getByText(/branch/i);

    const branchContextPresent =
      (await branchLabel.count()) > 0;

    testInfo.annotations.push({
      type: 'branch-context',
      description: branchContextPresent ? 'yes' : 'no',
    });

    // Logout test
    await audit.trackTiming(
      'logout',
      async () => {
        await logout(page);
        await page.waitForLoadState('networkidle');
      },
      5000,
    );

    await expect(page).toHaveURL(/login/);

    await expect(
      page.getByRole('button', {
        name: /sign in/i,
      }),
    ).toBeVisible();

    // Confirm protected route cannot be accessed after logout
    await page.goto('/shopkeeper/in-process');
    await page.waitForLoadState('networkidle');

    await expect(
      page.getByRole('button', {
        name: /sign in/i,
      }),
    ).toBeVisible({ timeout: 10_000 });

    await expect(
      page.getByRole('heading', {
        name: 'Shopkeeper Dashboard',
        exact: true,
      }),
    ).toHaveCount(0);

    await expect(
      page.getByRole('link', {
        name: 'Customers',
      }),
    ).toHaveCount(0);

    await audit.attach(testInfo);
  } finally {
    if (!page.isClosed()) {
      await clearLoginForm(page).catch(
        () => undefined,
      );
    }
  }

  testInfo.annotations.push({
    type: 'post-login-url',
    description: postLoginUrl,
  });

  testInfo.annotations.push({
    type: 'protected-route-url',
    description: protectedRouteUrl,
  });
});
