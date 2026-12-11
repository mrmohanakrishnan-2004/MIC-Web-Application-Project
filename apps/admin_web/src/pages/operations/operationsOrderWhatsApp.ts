import { fetchOperationsOrderBatchForEdit } from '../shopkeeper/in-process/inProcessService';
import type { InProcessService } from '../shopkeeper/in-process/inProcessTypes';
import { buildWhatsAppReceiptMessage, buildWhatsAppUrl } from '../shopkeeper/payment/whatsappShare';
import { ensureCustomerServiceReceiptLink, fetchBranchPhoneById, fetchCustomerReceiptByToken } from '../shopkeeper/payment/customerReceiptService';
import type { PaymentStatus } from '../shopkeeper/payment/paymentTypes';
import { resolveExpectedDelivery } from '../shopkeeper/in-process/expectedDelivery';
import type { ActiveOrder } from '../../types/operations';

const normalizeOperationalValue = (value: string | null | undefined) => value?.trim().toLowerCase().replaceAll(' ', '_') ?? '';

const isDeliveredOrder = (order: Pick<InProcessService, 'currentStage' | 'status'>) => {
  const currentStage = normalizeOperationalValue(order.currentStage);
  const status = normalizeOperationalValue(order.status);
  return currentStage === 'delivered' || status === 'delivered' || status === 'completed';
};

const isReadyOrder = (order: Pick<InProcessService, 'currentStage' | 'status'>) => {
  const currentStage = normalizeOperationalValue(order.currentStage);
  const status = normalizeOperationalValue(order.status);
  return isDeliveredOrder(order) || currentStage === 'ready' || status === 'ready';
};

const isCreatedOrder = (order: Pick<InProcessService, 'currentStage' | 'status'>) => {
  const currentStage = normalizeOperationalValue(order.currentStage);
  const status = normalizeOperationalValue(order.status);
  return status === 'draft' || status === 'created' || currentStage === 'draft' || currentStage === 'created';
};

const resolveWhatsAppOrderStatus = (orders: Array<Pick<InProcessService, 'currentStage' | 'status'>>) => {
  if (orders.length === 0) return 'created';
  if (orders.every(isDeliveredOrder)) return 'delivered';
  if (orders.every(isReadyOrder)) return 'ready';
  if (orders.every(isCreatedOrder)) return 'created';
  return 'in_process';
};

const resolveOperationsWhatsAppOrderStatus = (
  batchOrders: InProcessService[],
  selectedOrder: Pick<ActiveOrder, 'order_id' | 'current_stage' | 'order_status'>,
) => {
  const matchedOrder = batchOrders.find((serviceOrder) => serviceOrder.orderId === selectedOrder.order_id);
  if (matchedOrder) return resolveWhatsAppOrderStatus([matchedOrder]);
  return resolveWhatsAppOrderStatus([
    {
      currentStage: selectedOrder.current_stage ?? null,
      status: selectedOrder.order_status ?? null,
    },
  ]);
};

const trimToNull = (value: string | null | undefined) => {
  const trimmed = value?.trim() ?? '';
  return trimmed ? trimmed : null;
};

export const buildOrderWhatsAppUrl = async (order: Pick<ActiveOrder, 'order_batch_id' | 'order_id' | 'order_number' | 'current_stage' | 'order_status'>, mobile: string) => {
  if (!order.order_batch_id) throw new Error('Order batch is unavailable.');
  const batch = await fetchOperationsOrderBatchForEdit(order.order_batch_id);
  const reference = batch.orderIds[0];
  if (!reference) throw new Error('Readable order reference is unavailable.');
  const receiptLink = await ensureCustomerServiceReceiptLink(order.order_id);
  const customerReceipt = await fetchCustomerReceiptByToken(receiptLink.token);
  if (!customerReceipt) {
    throw new Error('Unable to load service receipt details for this order.');
  }
  const expectedDeliveryAt = resolveExpectedDelivery(
    customerReceipt.expectedDeliveryAt,
    customerReceipt.placedAt || customerReceipt.orderDate,
  );
  const branchPhone = trimToNull(customerReceipt.branchPhone) ?? await fetchBranchPhoneById(batch.branchId);
  const message = buildWhatsAppReceiptMessage({
    customerName: batch.customerName,
    customerMobile: mobile,
    orderReference: customerReceipt.orderReference || order.order_number || reference,
    totalPieces: customerReceipt.totalPieces,
    totalAmount: customerReceipt.grandTotal,
    paidAmount: customerReceipt.totalPaid,
    pendingAmount: customerReceipt.balanceAmount,
    paymentStatus: customerReceipt.paymentStatus as PaymentStatus,
    orderStatus: resolveOperationsWhatsAppOrderStatus(batch.serviceOrders, order),
    expectedDeliveryAt,
    expectedDeliveryTime: customerReceipt.expectedDeliveryTime,
    branchName: batch.branchName,
    branchPhone,
    receiptUrl: receiptLink.url,
    services: customerReceipt.services.map((serviceOrder) => ({
      serviceName: serviceOrder.serviceName,
      items: (serviceOrder.items ?? []).map((item) => ({
        garmentName: item.garmentName,
        quantity: item.quantity,
      })),
    })),
  });
  return buildWhatsAppUrl(mobile, message);
};
