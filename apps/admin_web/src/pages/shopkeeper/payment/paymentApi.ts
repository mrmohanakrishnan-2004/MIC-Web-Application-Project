import type { PaymentReviewEvent } from './paymentReview';
import { supabase } from '../../../lib/supabase';
import type {
  PaymentBatchSummary,
  PaymentEntry,
  PaymentMethod,
  PaymentStatus,
  RecordOrderBatchPaymentInput,
  RecordServiceOrderPaymentInput,
  VoidOrderBatchPaymentInput,
} from './paymentTypes';
import { paymentStatusFor, safeRequestId, toNumber } from './paymentUtils';

type JsonRecord = Record<string, unknown>;

type PaymentSummaryRpcRow = {
  order_id?: string | null;
  order_batch_id: string;
  batch_number?: string | null;
  order_number?: string | null;
  customer_id: string;
  customer_name: string;
  customer_mobile: string;
  branch_id: string;
  branch_code: string | null;
  branch_name: string;
  batch_status: string;
  confirmed_at: string | null;
  grand_total?: number | string | null;
  service_total?: number | string | null;
  total_paid: number | string | null;
  balance_amount: number | string | null;
  payment_status: PaymentStatus;
  payment_count: number | string | null;
  payments: unknown;
};

type RecordPaymentRpcRow = {
  payment_id: string;
  order_batch_id: string;
  amount: number | string | null;
  payment_method: PaymentMethod;
  transaction_reference: string | null;
  notes: string | null;
  client_request_id: string | null;
  paid_at: string | null;
  received_by_employee_id: string | null;
  branch_id: string | null;
  grand_total: number | string | null;
  total_paid: number | string | null;
  balance_amount: number | string | null;
  payment_status: PaymentStatus;
  is_duplicate: boolean;
};

type VoidPaymentRpcRow = {
  payment_id: string;
  order_batch_id: string;
  payment_amount: number | string | null;
  payment_method: PaymentMethod;
  client_request_id: string | null;
  is_voided: boolean;
  voided_at: string | null;
  voided_by_employee_id: string | null;
  voided_by_employee_name: string | null;
  void_reason: string | null;
  grand_total: number | string | null;
  total_paid: number | string | null;
  balance_amount: number | string | null;
  payment_status: PaymentStatus;
  is_already_voided: boolean;
};

const isRecord = (value: unknown): value is JsonRecord => typeof value === 'object' && value !== null && !Array.isArray(value);

const firstRow = <T>(data: unknown, rpcName: string): T => {
  if (Array.isArray(data)) {
    if (!data[0]) throw new Error(`${rpcName} returned no rows`);
    return data[0] as T;
  }
  if (!data) throw new Error(`${rpcName} returned no data`);
  return data as T;
};

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

const toPaymentMethod = (value: unknown): PaymentMethod | null => {
  if (value === 'cash' || value === 'upi' || value === 'card' || value === 'bank_transfer' || value === 'other') return value;
  return null;
};

const parseHistoryRow = (value: unknown, summary: Pick<PaymentBatchSummary, 'orderBatchId' | 'grandTotal' | 'totalPaid' | 'balanceAmount' | 'paymentStatus'>): PaymentEntry => {
  const row = isRecord(value) ? value : {};
  const method = toPaymentMethod(row.payment_method);
  return {
    id: textOrNull(row.payment_id) ?? safeRequestId(),
    batchId: summary.orderBatchId,
    grandTotal: summary.grandTotal,
    amountPaidNow: toNumber(row.amount as string | number | null),
    totalPaid: summary.totalPaid,
    balanceAmount: summary.balanceAmount,
    paymentStatus: summary.paymentStatus,
    method,
    transactionReference: textOrNull(row.transaction_reference),
    actualPaymentDate: textOrNull(row.actual_payment_date),
    verifiedAt: textOrNull(row.verified_at),
    verifierName: textOrNull(row.verifier_name),
    paidAt: textOrNull(row.paid_at),
    notes: textOrNull(row.notes),
    receivedByEmployeeId: textOrNull(row.received_by_employee_id),
    receivedByEmployeeName: textOrNull(row.received_by_employee_name),
    branchId: textOrNull(row.branch_id),
    isVoided: row.is_voided === true,
    voidedAt: textOrNull(row.voided_at),
    voidedByEmployeeId: textOrNull(row.voided_by_employee_id),
    voidedByEmployeeName: textOrNull(row.voided_by_employee_name),
    voidReason: textOrNull(row.void_reason),
  };
};

const normalizeSummary = (row: PaymentSummaryRpcRow): PaymentBatchSummary => {
  const grandTotal = toNumber(row.service_total ?? row.grand_total ?? null);
  const totalPaid = toNumber(row.total_paid);
  const base = {
    orderBatchId: row.order_batch_id,
    serviceOrderId: row.order_id ?? null,
    batchNumber: row.batch_number ?? row.order_number ?? null,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerMobile: row.customer_mobile,
    branchId: row.branch_id,
    branchCode: row.branch_code,
    branchName: row.branch_name,
    batchStatus: row.batch_status,
    confirmedAt: row.confirmed_at,
    grandTotal,
    totalPaid,
    balanceAmount: toNumber(row.balance_amount),
    paymentStatus: paymentStatusFor(grandTotal, totalPaid),
    paymentCount: Number(row.payment_count ?? 0),
  };

  const payments = Array.isArray(row.payments) ? row.payments.map((item) => parseHistoryRow(item, base)) : [];
  return { ...base, payments };
};

export const createPaymentClientRequestId = (): string => safeRequestId();

export async function getOrderDetailsPaymentReview(id: string, serviceOrder: boolean) {
  const result = await supabase.rpc('order_details_payment_review', { p_id: id, p_service_order: serviceOrder });
  if (result.error) throw result.error;
  const row = firstRow<PaymentSummaryRpcRow & {history: PaymentReviewEvent[]}>(result.data, 'order_details_payment_review');
  return { ...normalizeSummary(row), history: row.history };
}

export const getOrderBatchPaymentSummary = async (orderBatchId: string): Promise<PaymentBatchSummary> => {
  const result = await supabase.rpc('get_order_batch_payment_summary', {
    p_order_batch_id: orderBatchId,
  });
  if (result.error) throw result.error;
  return normalizeSummary(firstRow<PaymentSummaryRpcRow>(result.data, 'get_order_batch_payment_summary'));
};

export const getServiceOrderPaymentSummary = async (orderId: string): Promise<PaymentBatchSummary> => {
  const result = await supabase.rpc('get_service_order_payment_summary', {
    p_order_id: orderId,
  });
  if (result.error) throw result.error;
  return normalizeSummary(firstRow<PaymentSummaryRpcRow>(result.data, 'get_service_order_payment_summary'));
};

export const getServiceOrderPaymentSummaryExact = async (orderId: string, exactOrderNumber: string): Promise<PaymentBatchSummary> => {
  const result = await supabase.rpc('get_service_order_payment_summary_exact', {
    p_order_id: orderId,
    p_exact_order_number: exactOrderNumber,
  });
  if (result.error) throw result.error;
  return normalizeSummary(firstRow<PaymentSummaryRpcRow>(result.data, 'get_service_order_payment_summary_exact'));
};

export const recordOrderBatchPayment = async (input: RecordOrderBatchPaymentInput): Promise<RecordPaymentRpcRow> => {
  const result = await supabase.rpc('record_order_batch_payment', {
    p_order_batch_id: input.orderBatchId,
    p_amount: input.amount,
    p_payment_method: input.paymentMethod,
    p_client_request_id: input.clientRequestId,
    p_transaction_reference: input.transactionReference ?? null,
    p_notes: input.notes ?? null,
  });
  if (result.error) throw result.error;
  return firstRow<RecordPaymentRpcRow>(result.data, 'record_order_batch_payment');
};

export const recordServiceOrderPayment = async (input: RecordServiceOrderPaymentInput): Promise<RecordPaymentRpcRow> => {
  const rpcName = input.exactOrderNumber ? 'record_service_order_payment_exact' : 'record_service_order_payment';
  const result = await supabase.rpc(rpcName, {
    p_order_id: input.orderId,
    ...(input.exactOrderNumber ? { p_exact_order_number: input.exactOrderNumber } : {}),
    p_amount: input.amount,
    p_payment_method: input.paymentMethod,
    p_client_request_id: input.clientRequestId,
    p_transaction_reference: input.transactionReference ?? null,
    p_notes: input.notes ?? null,
  });
  if (result.error) throw result.error;
  return firstRow<RecordPaymentRpcRow>(result.data, rpcName);
};

export const voidOrderBatchPayment = async (input: VoidOrderBatchPaymentInput): Promise<VoidPaymentRpcRow> => {
  const reason = input.voidReason.trim();
  if (!reason) throw new Error('void reason required');

  const result = await supabase.rpc('void_order_batch_payment', {
    p_payment_id: input.paymentId,
    p_void_reason: reason,
  });
  if (result.error) throw result.error;
  return firstRow<VoidPaymentRpcRow>(result.data, 'void_order_batch_payment');
};

export const voidServiceOrderPayment = async (input: VoidOrderBatchPaymentInput): Promise<VoidPaymentRpcRow> => {
  const reason = input.voidReason.trim();
  if (!reason) throw new Error('void reason required');

  const result = await supabase.rpc('void_service_order_payment', {
    p_payment_id: input.paymentId,
    p_void_reason: reason,
  });
  if (result.error) throw result.error;
  return firstRow<VoidPaymentRpcRow>(result.data, 'void_service_order_payment');
};
