
import { supabase } from '../lib/supabase';
import { normalizeMobile } from './customerService';
import type {
  BranchServicePrice,
  ConfirmOrderBatchResult,
  CreateShopkeeperOrderInput,
  CreateShopkeeperOrderResult,
  GarmentOption,
  OrderEditHistoryRow,
  OrderBatchDraftResult,
  OrderItemMutationResult,
  OrderSummary,
  SaveShopkeeperOrderItemsInput,
  ServiceOption,
  StartShopkeeperOrderInput,
} from '../types/order';

export const fetchActiveServices = async (): Promise<ServiceOption[]> => {
  const result = await supabase.rpc('shopkeeper_active_services', { p_branch_id: null });
  if (result.error) throw result.error;
  return (result.data ?? []) as ServiceOption[];
};

export const fetchGarmentsByCategory = async (): Promise<GarmentOption[]> => {
  const result = await supabase.rpc('shopkeeper_garments_by_category', {});
  if (result.error) throw result.error;
  return (result.data ?? []) as GarmentOption[];
};

export const fetchBranchServicePrices = async (branchId: string): Promise<BranchServicePrice[]> => {
  const result = await supabase.rpc('shopkeeper_branch_service_prices', { p_branch_id: branchId });
  if (result.error) throw result.error;
  return (result.data ?? []) as BranchServicePrice[];
};

export const fetchExistingOrderServicePrices = async (batchId: string): Promise<BranchServicePrice[]> => {
  const result = await supabase.rpc('operations_existing_order_service_prices', { p_batch_id: batchId });
  if (result.error) throw result.error;
  return (result.data ?? []) as BranchServicePrice[];
};

const firstRow = <T>(data: unknown, rpcName: string): T => {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error(`${rpcName} returned no data`);
  return row as T;
};

export const createOrderBatchDraft = async (input: StartShopkeeperOrderInput): Promise<OrderBatchDraftResult> => {
  const result = await supabase.rpc('create_order_batch_draft', {
    p_customer_id: input.customerId,
    p_source_type: input.sourceType,
    p_delivery_type: input.deliveryType,
    p_expected_delivery_at: input.expectedDeliveryAt ?? null,
    p_expected_delivery_time: input.expectedDeliveryTime ?? null,
    p_is_express: input.isExpress ?? false,
    p_bag_count: input.bagCount ?? 1,
    p_notes: input.notes ?? null,
  });
  if (result.error) throw result.error;
  return firstRow<OrderBatchDraftResult>(result.data, 'create_order_batch_draft');
};

export const updateOrderBatchDraft = async (
  batchId: string,
  input: Omit<StartShopkeeperOrderInput, 'customerId' | 'priority' | 'stainCount'> & { bagCount?: number | null },
): Promise<OrderBatchDraftResult> => {
  const result = await supabase.rpc('update_order_batch_draft', {
    p_batch_id: batchId,
    p_source_type: input.sourceType,
    p_delivery_type: input.deliveryType,
    p_expected_delivery_at: input.expectedDeliveryAt ?? null,
    p_expected_delivery_time: input.expectedDeliveryTime ?? null,
    p_is_express: input.isExpress ?? false,
    p_bag_count: input.bagCount ?? null,
    p_notes: input.notes ?? null,
  });
  if (result.error) throw result.error;
  return firstRow<OrderBatchDraftResult>(result.data, 'update_order_batch_draft');
};

export type OperationsConfirmedOrderSaveInput = {
  batchId: string;
  expectedSnapshot: Record<string, unknown>;
  batchDetails: Record<string, unknown>;
  items: Array<Record<string, unknown>>;
};

export type OperationsConfirmedOrderSaveResult = {
  order_batch_id: string;
  updated_at: string;
  total_pieces: number;
  base_subtotal: number;
  express_charge_total: number;
  grand_total: number;
  total_paid: number;
  balance_amount: number;
  payment_status: string;
  updated_order_ids: string[];
};

export const updateOperationsConfirmedOrderBatch = async (
  input: OperationsConfirmedOrderSaveInput,
): Promise<OperationsConfirmedOrderSaveResult> => {
  const result = await supabase.rpc('operations_update_confirmed_order_batch', {
    p_batch_id: input.batchId,
    p_expected_snapshot: input.expectedSnapshot,
    p_batch_details: input.batchDetails,
    p_items: input.items,
  });
  if (result.error) throw result.error;
  return firstRow<OperationsConfirmedOrderSaveResult>(result.data, 'operations_update_confirmed_order_batch');
};

export const updateOperationsConfirmedOrderBatchStructural = async (
  input: OperationsConfirmedOrderSaveInput,
): Promise<OperationsConfirmedOrderSaveResult> => {
  const result = await supabase.rpc('operations_update_confirmed_order_batch_structural', {
    p_batch_id: input.batchId,
    p_expected_snapshot: input.expectedSnapshot,
    p_batch_details: input.batchDetails,
    p_items: input.items,
  });
  if (result.error) throw result.error;
  return firstRow<OperationsConfirmedOrderSaveResult>(result.data, 'operations_update_confirmed_order_batch_structural');
};

export const addOrderItem = async (input: {
  requestId?: string;
  batchId: string;
  serviceId: string;
  garmentItemId: string | null;
  customItemName: string | null;
  quantity: number;
  baseUnitPrice: number | null;
  stainCount?: number;
  bagCount?: number;
  notes?: string | null;
  priceOverrideReason?: string | null;
}): Promise<OrderItemMutationResult> => {
  const args = {
    p_batch_id: input.batchId,
    p_service_id: input.serviceId,
    p_garment_item_id: input.garmentItemId,
    p_custom_item_name: input.customItemName,
    p_quantity: input.quantity,
    p_base_unit_price: input.baseUnitPrice,
    p_stain_count: input.stainCount ?? 0,
    p_bag_count: input.bagCount ?? 1,
    p_notes: input.notes ?? null,
    p_price_override_reason: input.priceOverrideReason ?? null,
  };
  const result = input.requestId
    ? await supabase.rpc('add_order_item_once', { ...args, p_request_id: input.requestId })
    : await supabase.rpc('add_order_item', args);
  if (result.error) throw result.error;
  return firstRow<OrderItemMutationResult>(result.data, 'add_order_item');
};

export const updateOrderItem = async (input: {
  orderItemId: string;
  quantity?: number;
  serviceId?: string | null;
  garmentItemId?: string | null;
  customItemName?: string | null;
  notes?: string | null;
  stainCount?: number | null;
  isExpress?: boolean | null;
  finalUnitPrice?: number | null;
  removeManualOverride?: boolean;
  priceOverrideReason?: string | null;
}): Promise<OrderItemMutationResult> => {
  const result = await supabase.rpc('update_order_item', {
    p_order_item_id: input.orderItemId,
    p_quantity: input.quantity ?? null,
    p_service_id: input.serviceId ?? null,
    p_garment_item_id: input.garmentItemId ?? null,
    p_custom_item_name: input.customItemName ?? null,
    p_notes: input.notes ?? null,
    p_stain_count: input.stainCount ?? null,
    p_is_express: input.isExpress ?? null,
    p_final_unit_price: input.finalUnitPrice ?? null,
    p_remove_manual_override: input.removeManualOverride ?? false,
    p_price_override_reason: input.priceOverrideReason ?? null,
  });
  if (result.error) throw result.error;
  return firstRow<OrderItemMutationResult>(result.data, 'update_order_item');
};

export const removeOrderItem = async (orderItemId: string): Promise<OrderItemMutationResult> => {
  const result = await supabase.rpc('remove_order_item', {
    p_order_item_id: orderItemId,
  });
  if (result.error) throw result.error;
  return firstRow<OrderItemMutationResult>(result.data, 'remove_order_item');
};

export type CustomerOrderHistoryRow = {
  orderId: string;
  orderNumber: string;
  orderDate: string;
  status: string;
  pieces: number;
  total: number;
  pendingAmount: number;
};

export type AdvancedOrderSearchFilters = {
  customerCode?: string;
  customerName?: string;
  mobile?: string;
  orderNumber?: string;
  dateFrom?: string;
  dateTo?: string;
  currentStage?: string;
  paymentStatus?: string;
};

export type AdvancedOrderSearchRow = {
  batchId: string;
  orderId: string;
  orderNumber: string;
  orderDate: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  mobile: string;
  totalPieces: number;
  services: string[];
  currentStage: string;
  status: string;
  paymentStatus: string | null;
  totalAmount: number | null;
  paidAmount: number | null;
  balanceAmount: number | null;
  deliveryType: string | null;
  notes: string | null;
};

const normalizeSearchText = (value?: string) => value?.trim() ?? '';

const getCustomerIdsForAdvancedSearch = async (filters: AdvancedOrderSearchFilters): Promise<string[] | null> => {
  const customerCode = normalizeSearchText(filters.customerCode);
  const customerName = normalizeSearchText(filters.customerName);
  const mobile = normalizeSearchText(filters.mobile);
  if (!customerCode && !customerName && !mobile) return null;

  const result = await supabase.rpc('search_shopkeeper_customer_ids', {
    p_customer_code: customerCode || null,
    p_customer_name: customerName || null,
    p_mobile: mobile ? normalizeMobile(mobile) : null,
  });

  if (result.error) throw result.error;
  return ((result.data ?? []) as Array<{ id: string }>).map((row) => row.id).filter(Boolean);
};

const getBatchIdsFromOrders = async (filters: AdvancedOrderSearchFilters): Promise<string[] | null> => {
  const orderNumber = normalizeSearchText(filters.orderNumber);
  const currentStage = normalizeSearchText(filters.currentStage);
  if (!orderNumber && !currentStage) return null;

  let query = supabase
    .from('orders')
    .select('order_batch_id')
    .not('order_batch_id', 'is', null)
    .limit(80);

  if (orderNumber) {
    query = query.ilike('order_number', `%${orderNumber.replace(/\s+/g, '')}%`);
  }
  if (currentStage) {
    query = query.eq('current_stage', currentStage);
  }

  const result = await query;
  if (result.error) throw result.error;
  return Array.from(new Set(((result.data ?? []) as Array<{ order_batch_id: string | null }>).map((row) => row.order_batch_id).filter(Boolean) as string[]));
};

const intersectIdFilters = (...idSets: Array<string[] | null>) => {
  const activeSets = idSets.filter((ids): ids is string[] => ids !== null);
  if (activeSets.length === 0) return null;
  return activeSets.slice(1).reduce<string[]>((current, next) => current.filter((id) => next.includes(id)), activeSets[0]);
};

export const searchShopkeeperOrderHistory = async (filters: AdvancedOrderSearchFilters): Promise<AdvancedOrderSearchRow[]> => {
  const hasFilter = Object.values(filters).some((value) => normalizeSearchText(value).length > 0);
  if (!hasFilter) return [];

  const customerIds = await getCustomerIdsForAdvancedSearch(filters);
  if (customerIds && customerIds.length === 0) return [];

  const orderBatchIds = await getBatchIdsFromOrders(filters);
  if (orderBatchIds && orderBatchIds.length === 0) return [];

  const constrainedBatchIds = intersectIdFilters(orderBatchIds);

  let query = supabase
    .from('order_batches')
    .select(`
      id,
      customer_id,
      order_date,
      delivery_type,
      status,
      total_pieces,
      grand_total,
      total_paid,
      balance_amount,
      payment_status,
      notes,
      customers (
        id,
        customer_code,
        customer_name,
        mobile
      ),
      orders (
        id,
        order_number,
        created_at,
        status,
        current_stage,
        total_dress_count,
        total_amount,
        paid_amount,
        balance_amount,
        delivery_type,
        notes,
        service_name_snapshot,
        services (
          service_name
        )
      )
    `)
    .order('order_date', { ascending: false })
    .limit(50);

  if (customerIds) query = query.in('customer_id', customerIds);
  if (constrainedBatchIds) query = query.in('id', constrainedBatchIds);
  if (filters.dateFrom) query = query.gte('order_date', filters.dateFrom);
  if (filters.dateTo) query = query.lte('order_date', filters.dateTo);
  if (filters.paymentStatus) query = query.eq('payment_status', filters.paymentStatus);

  const result = await query;
  if (result.error) throw result.error;

  return ((result.data ?? []) as Array<Record<string, unknown>>).flatMap((batch) => {
    const customer = batch.customers as Record<string, unknown> | null;
    const orders = (Array.isArray(batch.orders) ? batch.orders : []) as Array<Record<string, unknown>>;
    const services = Array.from(new Set(orders.map((order) => {
      const service = order.services as Record<string, unknown> | null;
      return String(order.service_name_snapshot ?? service?.service_name ?? '').trim();
    }).filter(Boolean)));

    return orders.map((order) => ({
      batchId: String(batch.id ?? ''),
      orderId: String(order.id ?? ''),
      orderNumber: String(order.order_number ?? ''),
      orderDate: String(batch.order_date ?? order.created_at ?? ''),
      customerId: String(customer?.id ?? batch.customer_id ?? ''),
      customerCode: String(customer?.customer_code ?? ''),
      customerName: String(customer?.customer_name ?? ''),
      mobile: String(customer?.mobile ?? ''),
      totalPieces: Number(order.total_dress_count ?? batch.total_pieces ?? 0),
      services,
      currentStage: String(order.current_stage ?? ''),
      status: String(order.status ?? batch.status ?? ''),
      paymentStatus: batch.payment_status == null ? null : String(batch.payment_status),
      totalAmount: batch.grand_total == null ? null : Number(batch.grand_total),
      paidAmount: batch.total_paid == null ? null : Number(batch.total_paid),
      balanceAmount: batch.balance_amount == null ? null : Number(batch.balance_amount),
      deliveryType: String(batch.delivery_type ?? order.delivery_type ?? '') || null,
      notes: String(batch.notes ?? order.notes ?? '') || null,
    }));
  });
};

export const fetchCustomerOrderHistory = async (customerId: string): Promise<CustomerOrderHistoryRow[]> => {
  const result = await supabase
    .from('orders')
    .select('id, order_number, created_at, status, total_dress_count, total_amount, balance_amount')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(10);
  if (result.error) throw result.error;
  return ((result.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    orderId: String(row.id ?? ''),
    orderNumber: String(row.order_number ?? ''),
    orderDate: String(row.created_at ?? ''),
    status: String(row.status ?? ''),
    pieces: Number(row.total_dress_count ?? 0),
    total: Number(row.total_amount ?? 0),
    pendingAmount: Number(row.balance_amount ?? 0),
  }));
};

export const createShopkeeperOrder = async (input: CreateShopkeeperOrderInput): Promise<CreateShopkeeperOrderResult> => {
  const result = await supabase.rpc('create_shopkeeper_order', {
    p_customer_id: input.customerId,
    p_source_type: input.sourceType,
    p_delivery_type: input.deliveryType,
    p_priority: input.priority,
    p_expected_delivery_at: input.expectedDeliveryAt,
    p_expected_delivery_time: input.expectedDeliveryTime ?? null,
    p_stain_count: input.stainCount,
    p_notes: input.notes ?? null,
    p_items: input.items,
    p_save_as_draft: input.saveAsDraft ?? false,
  });
  if (result.error) throw result.error;
  return result.data as CreateShopkeeperOrderResult;
};

export const startShopkeeperOrder = async (input: StartShopkeeperOrderInput): Promise<CreateShopkeeperOrderResult> => {
  const result = await supabase.rpc('start_shopkeeper_order', {
    p_customer_id: input.customerId,
    p_source_type: input.sourceType,
    p_delivery_type: input.deliveryType,
    p_priority: input.priority,
    p_expected_delivery_at: input.expectedDeliveryAt ?? null,
    p_expected_delivery_time: input.expectedDeliveryTime ?? null,
    p_stain_count: input.stainCount ?? 0,
    p_notes: input.notes ?? null,
  });
  if (result.error) throw result.error;
  return result.data as CreateShopkeeperOrderResult;
};

export const saveShopkeeperOrderItems = async (input: SaveShopkeeperOrderItemsInput): Promise<CreateShopkeeperOrderResult> => {
  const result = await supabase.rpc('save_shopkeeper_order_items', {
    p_order_id: input.orderId,
    p_items: input.items,
    p_confirm: input.confirm ?? false,
    p_notes: input.notes ?? null,
    p_expected_delivery_at: input.expectedDeliveryAt ?? null,
    p_expected_delivery_time: input.expectedDeliveryTime ?? null,
    p_source_type: input.sourceType ?? null,
    p_delivery_type: input.deliveryType ?? null,
    p_priority: input.priority ?? null,
    p_stain_count: input.stainCount ?? null,
  });
  if (result.error) throw result.error;
  return result.data as CreateShopkeeperOrderResult;
};

export const fetchOrderBatchIdForChildOrder = async (childOrderId: string): Promise<string | null> => {
  const result = await supabase
    .from('orders')
    .select('order_batch_id')
    .eq('id', childOrderId)
    .maybeSingle();
  if (result.error) throw result.error;
  const row = result.data as { order_batch_id: string | null } | null;
  return row?.order_batch_id ?? null;
};

export const fetchUnconfirmedBatchForCustomer = async (
  batchId: string,
  customerId: string,
): Promise<OrderBatchDraftResult | null> => {
  const result = await supabase
    .from('order_batches')
    .select('id,batch_number,customer_id,branch_id,created_by_employee_id,order_date,source_type,delivery_type,expected_delivery_at,expected_delivery_time,is_express,total_pieces,base_subtotal,express_charge_total,grand_total,notes,status,created_at,updated_at')
    .eq('id', batchId)
    .eq('customer_id', customerId)
    .eq('status', 'draft')
    .maybeSingle();
  if (result.error) throw result.error;
  return result.data as OrderBatchDraftResult | null;
};

export const confirmOrderBatch = async (orderBatchId: string): Promise<ConfirmOrderBatchResult> => {
  const result = await supabase.rpc('confirm_order_batch', {
    p_order_batch_id: orderBatchId,
  });
  if (result.error) throw result.error;
  const data = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!data) throw new Error('confirm_order_batch returned no data');
  return data as ConfirmOrderBatchResult;
};

export type ReadyTransition = 'washing' | 'ironing';

export const markServiceOrderReady = async (orderId: string, readyType: ReadyTransition = 'ironing') => {
  const rpcParams = readyType === 'washing'
    ? { p_order_id: orderId, p_ready_type: readyType }
    : { p_order_id: orderId };
  const result = await supabase.rpc('mark_service_order_ready', rpcParams);
  if (result.error) throw result.error;
  const data = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!data) throw new Error('mark_service_order_ready returned no data');
  return data as {
    order_id: string;
    order_batch_id: string;
    previous_stage: string;
    current_stage: string;
    updated_at: string;
  };
};

export const fetchOrderByNumber = async (orderNumber: string): Promise<OrderSummary | null> => {
  const result = await supabase
    .from('orders')
    .select('id, order_number, total_dress_count, total_amount, current_stage')
    .eq('order_number', orderNumber)
    .maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) return null;
  const row = result.data as { id: string; order_number: string; total_dress_count: number; total_amount: number; current_stage: string };
  return {
    orderId: row.id,
    orderNumber: row.order_number,
    totalItems: row.total_dress_count,
    grandTotal: Number(row.total_amount),
    currentStage: row.current_stage,
  };
};

export const fetchOrderEditHistory = async (orderBatchId: string): Promise<OrderEditHistoryRow[]> => {
  const result = await supabase
    .from('order_edit_history')
    .select(`
      id,
      event_txid,
      source_table,
      operation,
      order_batch_id,
      order_id,
      order_item_id,
      actor_employee_id,
      actor_employee_code,
      actor_employee_name,
      actor_role,
      order_state_snapshot,
      payment_state_snapshot,
      delivery_state_snapshot,
      before_snapshot,
      after_snapshot,
      occurred_at,
      created_at
    `)
    .eq('order_batch_id', orderBatchId)
    .order('occurred_at', { ascending: false })
    .order('event_txid', { ascending: false });

  if (result.error) throw result.error;

  return ((result.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ''),
    eventTxid: Number(row.event_txid ?? 0),
    sourceTable: String(row.source_table ?? 'order_batches') as OrderEditHistoryRow['sourceTable'],
    operation: String(row.operation ?? 'UPDATE') as OrderEditHistoryRow['operation'],
    orderBatchId: String(row.order_batch_id ?? ''),
    orderId: row.order_id ? String(row.order_id) : null,
    orderItemId: row.order_item_id ? String(row.order_item_id) : null,
    actorEmployeeId: String(row.actor_employee_id ?? ''),
    actorEmployeeCode: String(row.actor_employee_code ?? ''),
    actorEmployeeName: String(row.actor_employee_name ?? ''),
    actorRole: String(row.actor_role ?? ''),
    orderStateSnapshot: String(row.order_state_snapshot ?? ''),
    paymentStateSnapshot: String(row.payment_state_snapshot ?? ''),
    deliveryStateSnapshot: String(row.delivery_state_snapshot ?? ''),
    beforeSnapshot: (row.before_snapshot as Record<string, unknown> | null) ?? null,
    afterSnapshot: (row.after_snapshot as Record<string, unknown> | null) ?? null,
    occurredAt: String(row.occurred_at ?? ''),
    createdAt: String(row.created_at ?? ''),
  }));
};
