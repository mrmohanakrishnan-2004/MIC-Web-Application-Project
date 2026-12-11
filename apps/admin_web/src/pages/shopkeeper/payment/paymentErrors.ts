const paymentErrorMessages: Array<[string, string]> = [
  ['authentication required', 'Please sign in again before recording payment.'],
  ['employee profile not found', 'Your employee profile could not be found.'],
  ['inactive employee', 'Your employee profile is inactive. Contact an administrator.'],
  ['unauthorized role', 'You are not authorized to perform this payment action.'],
  ['employee branch missing', 'Your employee profile is not linked to a branch.'],
  ['employee branch inactive', 'Your branch is inactive.'],
  ['branch access denied', 'This payment belongs to another branch.'],
  ['invalid payment batch', 'Payment details are not valid for this order.'],
  ['order batch is not payable', 'This order is not ready for payment.'],
  ['order batch is cancelled', 'This order batch is cancelled.'],
  ['payment amount required', 'Payment amount is required.'],
  ['invalid payment amount', 'Enter a valid payment amount.'],
  ['payment amount must be greater than zero', 'Payment amount must be greater than zero.'],
  ['payment amount has too many decimal places', 'Payment amount can have at most two decimal places.'],
  ['payment amount exceeds outstanding balance', 'Payment amount cannot exceed the remaining balance.'],
  ['order batch already fully paid', 'This order has already been fully paid.'],
  ['payment totals exceed grand total', 'Payment totals exceed the order total.'],
  ['invalid existing payment summary', 'The payment could not be saved because the order changed. Refresh and try again.'],
  ['void reason required', 'Void reason is required.'],
  ['payment not found', 'Payment record was not found.'],
  ['payment already voided', 'This payment has already been voided.'],
  ['idempotency key belongs to a voided payment', 'This payment request was already voided. Start a new payment.'],
  ['idempotency key conflict', 'This payment request conflicts with an existing payment.'],
  ['duplicate', 'Payment is already being saved. Please wait.'],
];

export const getPaymentErrorMessage = (error: unknown): string => {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
        ? error.message
        : '';

  const normalized = rawMessage.toLowerCase();
  const match = paymentErrorMessages.find(([needle]) => normalized.includes(needle));
  return match?.[1] ?? (rawMessage || 'Unable to complete the payment action. Please try again.');
};

export const logPaymentError = (context: string, error: unknown) => {
  console.error(`[payments] ${context}`, error);
};
