import { readFileSync } from 'node:fs';
import { expect, type Page, type TestInfo } from '@playwright/test';

import { createAuditCollector } from './audit-logging';

type ShopkeeperCredentials = {
  username: string;
  password: string;
};

type ParsedEnvEntry = {
  key: string;
  value: string;
};

const envFilePath = new URL('../../.env.playwright.local', import.meta.url);

function parseEnvLine(line: string): ParsedEnvEntry | null {
  const index = line.indexOf('=');
  if (index === -1) return null;
  const key = line.slice(0, index).trim();
  const value = line.slice(index + 1).trim();
  if (!key || key.startsWith('#')) return null;
  return { key, value };
}

export function loadShopkeeperCredentials(): ShopkeeperCredentials | null {
  const localFile = readFileSync(envFilePath, 'utf8');
  const entries = localFile
    .split(/\r?\n/)
    .map(parseEnvLine)
    .filter((entry): entry is ParsedEnvEntry => Boolean(entry));

  const map = new Map<string, string>(
    entries.map((entry): [string, string] => [entry.key, entry.value]),
  );
  const username = map.get('PLAYWRIGHT_SHOPKEEPER_USERNAME');
  const password = map.get('PLAYWRIGHT_SHOPKEEPER_PASSWORD');

  if (!username || !password) {
    return null;
  }

  return { username, password };
}

export async function openLoginPage(page: Page, testInfo: TestInfo) {
  const audit = createAuditCollector(page);
  await audit.trackTiming('navigate-login', async () => {
    await page.goto('/login');
  }, 3000);

  await testInfo.attach('audit-summary-login', {
    body: JSON.stringify(audit.entries, null, 2),
    contentType: 'application/json',
  });

  return audit;
}

export async function fillLoginForm(page: Page, username: string, password: string) {
  await page.getByLabel(/email|username/i).fill(username, { timeout: 5000 });
  await page.locator('input[type="password"]').fill(password, { timeout: 5000 });
}

export async function submitLogin(page: Page) {
  await page.getByRole('button', { name: /sign in|login/i }).click();
}

export async function clearLoginForm(page: Page) {
  const email = page.getByLabel(/email|username/i);
  const password = page.locator('input[type="password"]');
  if (await email.count()) {
    await email.fill('');
  }
  if (await password.count()) {
    await password.fill('');
  }
}

export async function waitForAuthenticatedArea(page: Page) {
  await expect(page).toHaveURL(/\/(?!login$)/);
}

export async function logout(page: Page) {
  const avatar = page
    .locator('.MuiAvatar-root')
    .filter({ hasText: /^M$/ })
    .first();

  await expect(avatar).toBeVisible({ timeout: 10_000 });

  const profileTrigger = avatar.locator(
    'xpath=ancestor::*[self::button or @role="button" or @tabindex="0"][1]',
  );

  if ((await profileTrigger.count()) > 0) {
    await profileTrigger.click();
  } else {
    await avatar.locator('xpath=..').click();
  }

  const signOutButton = page
    .getByText(/sign\s*out/i)
    .first();

  await expect(signOutButton).toBeVisible({ timeout: 10_000 });
  await signOutButton.click();
}
