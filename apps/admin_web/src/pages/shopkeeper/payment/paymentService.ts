import type { PaymentEntry, PaymentSummary, RecordPaymentInput } from './paymentTypes';
import { clampMoney, paymentStatusFor, safeRequestId } from './paymentUtils';

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export const createPaymentClientRequestId = (): string => safeRequestId();

export const mockPaymentService = {
  async recordPayment(input: RecordPaymentInput): Promise<PaymentEntry> {
    if (!input.batchId) throw new Error('missing batch id');
    if (!Number.isFinite(input.amount) || input.amount < 0) throw new Error('invalid payment amount');

    const currentBalance = clampMoney(input.grandTotal - input.previousTotalPaid);
    if (input.amount > currentBalance) throw new Error('amount cannot exceed current balance');

    await delay(350);

    const totalPaid = clampMoney(input.previousTotalPaid + input.amount);
    const balanceAmount = clampMoney(input.grandTotal - totalPaid);
    const summary: PaymentSummary = {
      batchId: input.batchId,
      grandTotal: input.grandTotal,
      amountPaidNow: input.amount,
      totalPaid,
      balanceAmount,
      paymentStatus: paymentStatusFor(input.grandTotal, totalPaid),
      method: input.amount > 0 ? input.method : null,
      transactionReference: input.transactionReference ?? null,
      paidAt: input.amount > 0 ? new Date().toISOString() : null,
    };

    return {
      ...summary,
      id: input.clientRequestId,
      notes: input.notes ?? null,
      isVoided: false,
    };
  },
};

// Future Supabase integration point:
// Replace mockPaymentService.recordPayment with a real adapter that calls the
// approved payment RPC once the payment table/RPCs exist. UI components should
// continue depending on this service contract, not on Supabase directly.
