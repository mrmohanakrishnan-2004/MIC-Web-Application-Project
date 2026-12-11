export type NumericLike = number | string | null;

export type ConfirmedChildOrder = {
  order_id: string;
  order_number: string;
  service_id: string | null;
  service_code: string | null;
  service_name: string;
  is_express: boolean;
  total_pieces: NumericLike;
  base_subtotal: NumericLike;
  express_charge_total: NumericLike;
  final_total: NumericLike;
  current_stage: string;
  status: string;
};

export type ConfirmedOrderBatchResult = {
  orderBatchId: string;
  orderBatchNumber?: string | null;
  batch_status: string;
  confirmed_at: string | null;
  customer_id: string;
  branch_id: string;
  total_operational_orders: NumericLike;
  total_pieces: NumericLike;
  base_subtotal: NumericLike;
  express_charge_total: NumericLike;
  grand_total: NumericLike;
  child_orders: ConfirmedChildOrder[];
};

export type PaymentWorkflowStep = 'confirmed' | 'payment' | 'result' | 'receipt' | 'complete';

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';

export type PaymentChoice = 'full' | 'partial' | 'later';

export type PaymentStatus = 'unpaid' | 'partially_paid' | 'paid';

export type RecordPaymentInput = {
  batchId: string;
  amount: number;
  method: PaymentMethod;
  transactionReference?: string | null;
  notes?: string | null;
  clientRequestId: string;
  grandTotal: number;
  previousTotalPaid: number;
};

export type PaymentSummary = {
  batchId: string;
  grandTotal: number;
  amountPaidNow: number;
  totalPaid: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  method?: PaymentMethod | null;
  transactionReference?: string | null;
  actualPaymentDate?: string | null;
  verifiedAt?: string | null;
  verifierName?: string | null;
  paidAt?: string | null;
};

export type PaymentEntry = PaymentSummary & {
  id: string;
  notes?: string | null;
  receivedByEmployeeId?: string | null;
  receivedByEmployeeName?: string | null;
  branchId?: string | null;
  isVoided: boolean;
  voidedAt?: string | null;
  voidedByEmployeeId?: string | null;
  voidedByEmployeeName?: string | null;
  voidReason?: string | null;
};

export type PaymentBatchSummary = {
  orderBatchId: string;
  serviceOrderId?: string | null;
  batchNumber: string | null;
  customerId: string;
  customerName: string;
  customerMobile: string;
  branchId: string;
  branchCode: string | null;
  branchName: string;
  batchStatus: string;
  confirmedAt: string | null;
  grandTotal: number;
  totalPaid: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  paymentCount: number;
  payments: PaymentEntry[];
};

export type RecordOrderBatchPaymentInput = {
  orderBatchId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string | null;
  notes?: string | null;
  clientRequestId: string;
};

export type RecordServiceOrderPaymentInput = {
  orderId: string;
  exactOrderNumber?: string | null;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string | null;
  notes?: string | null;
  clientRequestId: string;
};

export type VoidOrderBatchPaymentInput = {
  paymentId: string;
  voidReason: string;
};

export type ReceiptModel = {
  companyName: string;
  branchName: string;
  branchCode?: string | null;
  orderReference: string;
  orderDate: string;
  customerName: string;
  customerMobile: string;
  confirmedBatch: ConfirmedOrderBatchResult;
  paymentSummary: PaymentSummary;
  paymentHistory: PaymentEntry[];
};
