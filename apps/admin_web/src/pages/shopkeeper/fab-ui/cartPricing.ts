export type CartPricingItem = {
  quantity: number;
  unitPrice: number;
  finalUnitPrice?: number;
  noCount?: boolean;
};

export const validatePriceDraft = (value: string, requirePositive = false) => {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter a valid price';
  if (trimmed.startsWith('-')) return 'Price cannot be negative';
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return 'Use up to two decimal places';
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return 'Enter a valid price';
  if (requirePositive && parsed <= 0) return 'Enter a price greater than zero';
  return '';
};

export const calculateLineTotal = (unitPrice: number, quantity: number) =>
  Number((Number(unitPrice) * Number(quantity)).toFixed(2));

// The database rounds the 50% surcharge for each garment before multiplying by quantity.
export const calculateExpressUnitCharge = (unitPrice: number) =>
  Math.round(Math.round(unitPrice * 100) / 2) / 100;

export const sumCartQuantity = <T extends CartPricingItem>(items: T[]) =>
  items.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);

export const sumCartSubtotal = <T extends CartPricingItem>(items: T[]) =>
  Number(
    items
      .reduce((sum, item) => sum + calculateLineTotal(item.unitPrice, item.quantity), 0)
      .toFixed(2),
  );

export const sumExpressSurcharge = <T extends CartPricingItem>(items: T[]) =>
  Number(
    items
      .reduce((sum, item) => sum + calculateLineTotal(calculateExpressUnitCharge(item.unitPrice), item.quantity), 0)
      .toFixed(2),
  );

export const calculateCartTotals = <T extends CartPricingItem>(
  items: T[],
  isExpressDelivery: boolean,
  options?: { countNoCountItems?: boolean },
) => {
  const pieces = options?.countNoCountItems === false
    ? items.reduce((sum, item) => sum + (item.noCount ? 0 : Number(item.quantity ?? 0)), 0)
    : sumCartQuantity(items);
  const subtotal = sumCartSubtotal(items);
  const expressSurcharge = isExpressDelivery ? sumExpressSurcharge(items) : 0;
  const grandTotal = sumCartSubtotal(items.map((item) => ({
    quantity: item.quantity,
    unitPrice: item.finalUnitPrice ?? (
      item.unitPrice + (isExpressDelivery ? calculateExpressUnitCharge(item.unitPrice) : 0)
    ),
  })));

  return {
    pieces,
    subtotal,
    expressSurcharge,
    grandTotal,
  };
};
