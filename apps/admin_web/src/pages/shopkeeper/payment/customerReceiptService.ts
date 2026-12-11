import { supabase } from '../../../lib/supabase';

export type CustomerReceiptItem = {
  garmentName: string;
  quantity: number;
  unitPrice: number;
  amount: number;
};

export type CustomerReceiptService = {
  orderId: string;
  orderNumber: string;
  serviceName: string;
  serviceCode: string | null;
  currentStage: string | null;
  pieceCount: number;
  subtotal: number;
  items: CustomerReceiptItem[];
};

export type CustomerReceipt = {
  companyName: string;
  orderBatchId: string;
  orderReference: string;
  orderDate: string | null;
  placedAt: string | null;
  expectedDeliveryAt: string | null;
  expectedDeliveryTime: string | null;
  deliveryType: string | null;
  branchName: string;
  branchCode: string | null;
  branchPhone: string | null;
  branchAddress: string | null;
  customerName: string;
  customerMobile: string | null;
  customerAddress: string | null;
  bookedBy: string | null;
  notes: string | null;
  isExpress: boolean;
  baseSubtotal: number;
  expressChargeTotal: number;
  orderStatus: string;
  totalPieces: number;
  bagCount: number;
  grandTotal: number;
  totalPaid: number;
  balanceAmount: number;
  paymentStatus: string;
  services: CustomerReceiptService[];
};

const asNumber = (value: unknown) => Number(value ?? 0);
const asString = (value: unknown) => String(value ?? '');
const asNullableString = (value: unknown) => (value == null ? null : String(value));
const asBoolean = (value: unknown) => value === true || value === 'true';

export const mapCustomerReceipt = (value: unknown): CustomerReceipt | null => {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const rawServices = Array.isArray(row.services) ? row.services : [];

  return {
    companyName: asString(row.companyName || 'Madras Ironing Company'),
    orderBatchId: asString(row.orderBatchId),
    orderReference: asString(row.orderReference || 'Order'),
    orderDate: asNullableString(row.orderDate),
    placedAt: asNullableString(row.placedAt),
    expectedDeliveryAt: asNullableString(row.expectedDeliveryAt),
    expectedDeliveryTime: asNullableString(row.expectedDeliveryTime),
    deliveryType: asNullableString(row.deliveryType),
    branchName: asString(row.branchName),
    branchCode: asNullableString(row.branchCode),
    branchPhone: asNullableString(row.branchPhone),
    branchAddress: asNullableString(row.branchAddress),
    customerName: asString(row.customerName),
    customerMobile: asNullableString(row.customerMobile),
    customerAddress: asNullableString(row.customerAddress),
    bookedBy: asNullableString(row.bookedBy),
    notes: asNullableString(row.notes),
    isExpress: asBoolean(row.isExpress),
    baseSubtotal: asNumber(row.baseSubtotal),
    expressChargeTotal: asNumber(row.expressChargeTotal),
    orderStatus: asString(row.orderStatus || 'in_process'),
    totalPieces: asNumber(row.totalPieces),
    bagCount: asNumber(row.bagCount),
    grandTotal: asNumber(row.grandTotal),
    totalPaid: asNumber(row.totalPaid),
    balanceAmount: asNumber(row.balanceAmount),
    paymentStatus: asString(row.paymentStatus || 'unpaid'),
    services: rawServices.map((rawService) => {
      const service = (rawService ?? {}) as Record<string, unknown>;
      const rawItems = Array.isArray(service.items) ? service.items : [];
      return {
        orderId: asString(service.orderId),
        orderNumber: asString(service.orderNumber),
        serviceName: asString(service.serviceName || 'Service'),
        serviceCode: asNullableString(service.serviceCode),
        currentStage: asNullableString(service.currentStage),
        pieceCount: asNumber(service.pieceCount),
        subtotal: asNumber(service.subtotal),
        items: rawItems.map((rawItem) => {
          const item = (rawItem ?? {}) as Record<string, unknown>;
          return {
            garmentName: asString(item.garmentName || 'Item'),
            quantity: asNumber(item.quantity),
            unitPrice: asNumber(item.unitPrice),
            amount: asNumber(item.amount),
          };
        }),
      };
    }),
  };
};

export const customerReceiptUrlForToken = (token: string) =>
  `${window.location.origin}/receipt/${encodeURIComponent(token)}`;

export async function ensureCustomerReceiptLink(orderBatchId: string): Promise<{ token: string; url: string }> {
  const { data, error } = await supabase.rpc('ensure_customer_receipt_link', {
    p_order_batch_id: orderBatchId,
  });
  if (error) throw error;
  const token = String(data ?? '');
  if (!token) throw new Error('Receipt link could not be prepared.');
  return { token, url: customerReceiptUrlForToken(token) };
}

export async function ensureCustomerServiceReceiptLink(orderId: string): Promise<{ token: string; url: string }> {
  const { data, error } = await supabase.rpc('ensure_customer_service_receipt_link', {
    p_order_id: orderId,
  });
  if (error) throw error;
  const token = String(data ?? '');
  if (!token) throw new Error('Receipt link could not be prepared.');
  return { token, url: customerReceiptUrlForToken(token) };
}

export async function fetchCustomerReceiptByToken(token: string): Promise<CustomerReceipt | null> {
  const { data, error } = await supabase.rpc('get_customer_receipt_by_token', {
    p_token: token,
  });
  if (error) throw error;
  return mapCustomerReceipt(data);
}

export async function fetchBranchPhoneById(branchId: string | null | undefined): Promise<string | null> {
  if (!branchId) return null;
  const { data, error } = await supabase.from('branches').select('phone').eq('id', branchId).maybeSingle();
  if (error) return null;
  return typeof data?.phone === 'string' && data.phone.trim() ? data.phone.trim() : null;
}

export async function fetchReceiptCustomerPhones(batchId: string) {
  const { data, error } = await supabase.from('order_batches')
    .select('customers(mobile,alternate_mobile)')
    .eq('id', batchId)
    .maybeSingle();
  if (error) throw error;
  const customer = Array.isArray(data?.customers) ? data.customers[0] : data?.customers;
  if (!customer) return null;
  return {
    mobile: typeof customer.mobile === 'string' ? customer.mobile : null,
    alternate_mobile: typeof customer.alternate_mobile === 'string' ? customer.alternate_mobile : null,
  };
}
