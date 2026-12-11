import type { NumericLike, PaymentMethod, PaymentStatus } from './paymentTypes';

export const toNumber = (value: NumericLike): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

export const formatCurrency = (value: NumericLike): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(toNumber(value));

export const formatPaymentMethod = (method?: PaymentMethod | null): string => {
  if (!method) return 'Not collected';
  const labels: Record<PaymentMethod, string> = {
    cash: 'Cash',
    upi: 'UPI',
    card: 'Card',
    bank_transfer: 'Bank Transfer',
    other: 'Other',
  };
  return labels[method];
};

export const formatPaymentStatus = (status: PaymentStatus): string => {
  const labels: Record<PaymentStatus, string> = {
    unpaid: 'Unpaid',
    partially_paid: 'Partially Paid',
    paid: 'Paid',
  };
  return labels[status];
};

export const safeRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

export const mapFriendlyPaymentError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('amount')) return message;
  if (message.includes('batch')) return 'Payment details are missing. Please confirm the order again.';
  if (message.includes('duplicate')) return 'Payment is already being saved. Please wait.';
  return 'Unable to save payment. Please check the details and try again.';
};

export const paymentStatusFor = (grandTotal: number, totalPaid: number): PaymentStatus => {
  if (totalPaid <= 0) return 'unpaid';
  if (totalPaid >= grandTotal) return 'paid';
  return 'partially_paid';
};

export const clampMoney = (value: number): number => Number(Math.max(0, value).toFixed(2));
