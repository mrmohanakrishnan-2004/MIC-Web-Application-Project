import { expect, test } from '@playwright/test';
import { calculateCartTotals, validatePriceDraft } from '../../src/pages/shopkeeper/fab-ui/cartPricing';

const bulkItems = [
  { quantity: 500, unitPrice: 400 },
  { quantity: 500, unitPrice: 10.01 },
];

test('custom rates reject extra precision and accept rates in rupees or paise', () => {
  expect(validatePriceDraft('10.015')).toBe('Use up to two decimal places');
  expect(validatePriceDraft('10.01')).toBe('');
  expect(validatePriceDraft('0')).toBe('');
  expect(validatePriceDraft('')).toBe('Enter a valid price');
});

test('bulk Express surcharge rounds each garment before multiplying by quantity', () => {
  expect(calculateCartTotals(bulkItems, true)).toEqual({
    pieces: 1000,
    subtotal: 205005,
    expressSurcharge: 102505,
    grandTotal: 307510,
  });
});

test('standard bulk pricing keeps the base total', () => {
  expect(calculateCartTotals(bulkItems, false)).toEqual({
    pieces: 1000,
    subtotal: 205005,
    expressSurcharge: 0,
    grandTotal: 205005,
  });
});

test('an explicit final price stays final while other lines receive the Express surcharge', () => {
  expect(calculateCartTotals([
    { ...bulkItems[0], finalUnitPrice: 450 },
    bulkItems[1],
  ], true)).toEqual({
    pieces: 1000,
    subtotal: 205005,
    expressSurcharge: 102505,
    grandTotal: 232510,
  });
});
