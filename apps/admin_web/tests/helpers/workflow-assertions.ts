import { expect, type Locator, type Page } from '@playwright/test';

export async function expectVisibleHeading(page: Page, name: string) {
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

export async function expectRoute(page: Page, pathname: string) {
  await expect(page).toHaveURL(new RegExp(`${pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

export async function waitForLoadingToFinish(locator: Locator) {
  await expect(locator).toBeHidden({ timeout: 20_000 });
}

export async function expectNoFatalUi(page: Page) {
  await expect(page.getByText(/unexpected fatal error|something went wrong|application error/i)).toHaveCount(0);
}

export function compareMoneyValue(actual: number, expected: number, tolerance = 0.01) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

export function compareQuantity(actual: number, expected: number) {
  expect(actual).toBe(expected);
}

export function compareLineTotal(actual: number, expected: number, tolerance = 0.01) {
  compareMoneyValue(actual, expected, tolerance);
}

export function compareTotalCalculation(actual: number, expected: number, tolerance = 0.01) {
  compareMoneyValue(actual, expected, tolerance);
}

export function captureTimingWarning(entries: Array<{ kind: string; warning?: boolean }>) {
  return entries.some((entry) => entry.kind === 'timing' && entry.warning);
}
