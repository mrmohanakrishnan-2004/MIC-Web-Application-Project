import { expect } from '@playwright/test';

import { createAuditCollector, test } from '../helpers/audit-logging';
import { expectNoFatalUi, expectVisibleHeading } from '../helpers/workflow-assertions';

test('login page smoke', async ({ page }, testInfo) => {
  const audit = createAuditCollector(page);

  await audit.trackTiming('navigate-login', async () => {
    await page.goto('/login');
  }, 3_000);

  await expect(page).toHaveURL(/\/login$/);
  await expectVisibleHeading(page, 'MIC Laundry');
  await expect(page.getByRole('heading', { name: 'MIC Laundry' })).toBeVisible();
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expectNoFatalUi(page);

  await audit.attach(testInfo);
});
