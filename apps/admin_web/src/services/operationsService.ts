import { supabase } from '../lib/supabase';
import type { ActiveOrder, GarmentAlert, OrderHandover, ReassignStaffRequest, SortingTaggingQueueItem, StageSummary, StaffWorkload } from '../types/operations';

const unwrap = <T,>(result: { data: T | null; error: { message: string } | null }): T => { if (result.error) throw new Error(result.error.message); return result.data as T; };

const logRowProbe = (table: string, result: { data: unknown[] | null; error: { code?: string | null; message: string } | null }) => {
  if (!import.meta.env.DEV) return;
  console.debug('[operations][probe]', {
    table,
    rowCount: result.data?.length ?? 0,
    errorCode: result.error?.code ?? null,
    errorMessage: result.error?.message ?? null,
  });
};

let operationsProbeRan = false;

const probeTable = async (table: string) => {
  const result = await supabase.from(table).select('*').limit(1);
  logRowProbe(table, result as { data: unknown[] | null; error: { code?: string | null; message: string } | null });
};

const runOperationsTableProbe = async () => {
  if (!import.meta.env.DEV || operationsProbeRan) return;
  operationsProbeRan = true;
  await Promise.allSettled([
    probeTable('orders'),
    probeTable('order_batches'),
    probeTable('customers'),
    probeTable('branches'),
    probeTable('services'),
    probeTable('order_items'),
    probeTable('order_handovers'),
    probeTable('order_stage_history'),
    probeTable('operation_stages'),
    probeTable('employees'),
    probeTable('garment_alerts'),
    probeTable('operations_manager_orders_view'),
  ]);
};

export const fetchBranches = () => supabase.from('branches').select('id, branch_name').eq('is_active', true).order('branch_name').then(unwrap);

export type OperationsManagerDraft = {
  orderBatchId: string;
  batchNumber: string | null;
  customerName: string;
  customerMobile: string;
  branchName: string;
  orderDate: string;
  updatedAt: string;
  totalPieces: number;
  grandTotal: number;
  notes: string | null;
};

export const fetchOperationsManagerMyDraftOrders = async (): Promise<OperationsManagerDraft[]> => {
  const result = await supabase.rpc('operations_manager_my_draft_orders', {
    p_page: 1,
    p_page_size: 100,
  });
  const rows = unwrap(result) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    orderBatchId: String(row.order_batch_id ?? ''),
    batchNumber: row.batch_number ? String(row.batch_number) : null,
    customerName: String(row.customer_name ?? 'Customer'),
    customerMobile: String(row.customer_mobile ?? ''),
    branchName: String(row.branch_name ?? 'Branch unavailable'),
    orderDate: String(row.order_date ?? ''),
    updatedAt: String(row.updated_at ?? ''),
    totalPieces: Number(row.total_pieces ?? 0),
    grandTotal: Number(row.grand_total ?? 0),
    notes: row.notes ? String(row.notes) : null,
  }));
};
export type OperationsQueueScope = {
  branchId?: string;
  dateScope?: 'today' | 'all';
  service?: string;
  stage?: string;
  priority?: string;
  search?: string;
};

export type OperationsQueuePageResult = {
  rows: ActiveOrder[];
  totalCount: number;
};

export type OperationsInProcessOrderItemRow = {
  itemId?: string | null;
  garmentItemId?: string | null;
  serviceId?: string | null;
  customItemName?: string | null;
  garmentName?: string | null;
  quantity?: number | string | null;
  unitPrice?: number | string | null;
  amount?: number | string | null;
  stainCount?: number | string | null;
  notes?: string | null;
  isCustomItem?: boolean | null;
  priceSource?: string | null;
  baseUnitPrice?: number | string | null;
  finalUnitPrice?: number | string | null;
};

export type OperationsInProcessOrderRow = {
  order_id: string;
  order_batch_id: string;
  order_number: string;
  placed_at: string | null;
  order_date: string | null;
  customer_id: string;
  customer_name: string;
  customer_mobile: string | null;
  customer_address: string | null;
  branch_id: string;
  branch_code: string | null;
  branch_name: string;
  origin_branch_id: string | null;
  current_location_branch_id: string | null;
  current_location_branch_name: string | null;
  service_id: string | null;
  service_code: string | null;
  service_name: string | null;
  current_stage: string | null;
  current_stage_name: string | null;
  order_status: string | null;
  batch_status: string | null;
  delivery_type: string | null;
  expected_delivery_at: string | null;
  expected_delivery_time: string | null;
  is_express: boolean | null;
  express_charge_total: number | string | null;
  transfer_status: string | null;
  priority: string | null;
  notes: string | null;
  total_pieces: number | string | null;
  service_total: number | string | null;
  total_paid: number | string | null;
  balance_amount: number | string | null;
  payment_status: string | null;
  payment_count: number | string | null;
  unallocated_batch_paid: number | string | null;
  payment_allocation_status: string | null;
  items: OperationsInProcessOrderItemRow[] | null;
  total_count: number | string | null;
};

export type OperationsInProcessOrdersScope = {
  branchId?: string;
  stage?: string;
  service?: string;
  search?: string;
  expectedDeliveryFrom?: string;
  expectedDeliveryTo?: string;
};

const toStageCode = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[_\s-]+/g, '_');

export const fetchOperationsQueueOrders = async (
  scope: OperationsQueueScope,
  queueKey: string,
  page = 0,
  pageSize = 25,
): Promise<OperationsQueuePageResult> => {
  const result = await supabase.rpc('operations_queue_orders_paginated', {
    p_queue_key: queueKey,
    p_branch_id: scope.branchId ?? null,
    p_date_scope: scope.dateScope ?? 'all',
    p_service_id: scope.service || null,
    p_stage: scope.stage ? toStageCode(scope.stage) : null,
    p_priority: scope.priority || null,
    p_search: scope.search?.trim() || null,
    p_page: page + 1,
    p_page_size: pageSize,
  });
  const rows = unwrap(result) as unknown as ActiveOrder[];
  const totalCount = Number(rows[0]?.total_count ?? 0);
  return {
    rows,
    totalCount: Number.isFinite(totalCount) ? totalCount : 0,
  };
};

export const fetchOperationsInProcessOrdersV2 = async (
  scope: OperationsInProcessOrdersScope,
  page = 0,
  pageSize = 25,
): Promise<{ rows: OperationsInProcessOrderRow[]; totalCount: number }> => {
  const result = await supabase.rpc('operations_in_process_orders_paginated_v2', {
    p_branch_id: scope.branchId ?? null,
    p_stage: scope.stage ? toStageCode(scope.stage) : null,
    p_service_id: scope.service || null,
    p_search: scope.search?.trim() || null,
    p_expected_delivery_from: scope.expectedDeliveryFrom || null,
    p_expected_delivery_to: scope.expectedDeliveryTo || null,
    p_page: page + 1,
    p_page_size: pageSize,
  });
  const rows = unwrap(result) as unknown as OperationsInProcessOrderRow[];
  const totalCount = Number(rows[0]?.total_count ?? 0);
  return {
    rows,
    totalCount: Number.isFinite(totalCount) ? totalCount : 0,
  };
};

export type OperationsDashboardScope = {
  branchId?: string;
  dateScope?: 'today' | 'all';
  service?: string;
  stage?: string;
  priority?: string;
  search?: string;
};

export type OperationsGlobalOrderSearchResult = {
  resultType: 'current' | 'historical';
  isHistorical: boolean;
  isExpress: boolean;
  orderId: string;
  orderBatchId: string;
  orderNumber: string;
  batchNumber: string | null;
  customerName: string;
  customerMobile: string;
  customerAlternateMobile: string | null;
  branchId: string;
  branchName: string;
  serviceCode: string | null;
  serviceName: string | null;
  currentStage: string | null;
  orderStatus: string | null;
  batchStatus: string | null;
  totalPieces: number;
  grandTotal: number;
  totalPaid: number;
  balanceAmount: number;
  orderDate: string | null;
  createdAt: string | null;
  totalCount: number;
};

const fetchOrderBatchExpressFlags = async (batchIds: string[]): Promise<Record<string, boolean>> => {
  const uniqueBatchIds = Array.from(new Set(batchIds.filter(Boolean)));
  if (uniqueBatchIds.length === 0) return {};

  const result = await supabase
    .from('order_batches')
    .select('id, is_express')
    .in('id', uniqueBatchIds);

  if (result.error) throw new Error(result.error.message);

  return ((result.data ?? []) as Array<Record<string, unknown>>).reduce<Record<string, boolean>>((acc, row) => {
    const batchId = String(row.id ?? '');
    if (!batchId) return acc;
    acc[batchId] = Boolean(row.is_express);
    return acc;
  }, {});
};

export type OperationsDashboardSnapshot = {
  summary: {
    received: number;
    inProcess: number;
    waitingWashing: number;
    waitingIroning: number;
    ready: number;
    delayed: number;
    requestedTransfer: number;
    total: number;
  };
  stages: StageSummary[];
};

export const fetchOperationsDashboardSnapshot = async (scope: OperationsDashboardScope): Promise<OperationsDashboardSnapshot> => {
  const result = await supabase.rpc('operations_manager_dashboard_summary', {
    p_branch_id: scope.branchId ?? null,
    p_date_scope: scope.dateScope ?? 'all',
    p_service: scope.service ?? null,
    p_stage: scope.stage ?? null,
    p_priority: scope.priority ?? null,
    p_search: scope.search ?? null,
  });
  const row = (unwrap(result) as Array<Record<string, unknown>>)[0] ?? {};
  const stages = Array.isArray(row.stages) ? row.stages as Array<Record<string, unknown>> : [];
  return {
    summary: {
      received: Number(row.received ?? 0), inProcess: Number(row.in_process ?? 0),
      waitingWashing: Number(row.waiting_washing ?? 0), waitingIroning: Number(row.waiting_ironing ?? 0),
      ready: Number(row.ready ?? 0), delayed: Number(row.delayed ?? 0),
      requestedTransfer: Number(row.requested_transfer ?? 0), total: Number(row.total ?? 0),
    },
    stages: stages.map((stage, index) => ({
      stage_id: String(stage.stage_id ?? `stage-${index}`), stage_name: String(stage.stage_name ?? 'Unknown'),
      display_order: Number(stage.display_order ?? index + 1), active_order_count: Number(stage.active_order_count ?? 0),
      garment_count: Number(stage.garment_count ?? 0), delayed_order_count: Number(stage.delayed_order_count ?? 0),
      assigned_staff_count: Number(stage.assigned_staff_count ?? 0),
    })),
  };
};

export const fetchOperationsDashboardPreviewRows = async (scope: OperationsDashboardScope) => {
  const result = await supabase.rpc('operations_manager_dashboard_previews', {
    p_branch_id: scope.branchId ?? null,
    p_date_scope: scope.dateScope ?? 'all',
    p_service: scope.service ?? null,
    p_stage: scope.stage ?? null,
    p_priority: scope.priority ?? null,
    p_search: scope.search ?? null,
  });
  return (unwrap(result) as unknown as ActiveOrder[]).map((order) => ({
    ...order, edit_count: 0, last_edited_at: null, last_edited_by_name: null,
    last_edited_by_code: null, last_edited_by_role: null,
  }));
};

export const searchOperationsGlobalOrders = async (
  search: string,
  page = 1,
  pageSize = 30,
): Promise<OperationsGlobalOrderSearchResult[]> => {
  const result = await supabase.rpc('operations_global_order_search_paginated', {
    p_search: search,
    p_page: page,
    p_page_size: pageSize,
  });

  const rows = unwrap(result) as Array<Record<string, unknown>>;
  const expressFlags = await fetchOrderBatchExpressFlags(rows.map((row) => String(row.order_batch_id ?? '')));
  return rows.map((row) => ({
    resultType: row.result_type === 'historical' ? 'historical' : 'current',
    isHistorical: Boolean(row.is_historical),
    isExpress: expressFlags[String(row.order_batch_id ?? '')] ?? false,
    orderId: String(row.order_id ?? ''),
    orderBatchId: String(row.order_batch_id ?? ''),
    orderNumber: String(row.order_number ?? ''),
    batchNumber: row.batch_number ? String(row.batch_number) : null,
    customerName: String(row.customer_name ?? ''),
    customerMobile: String(row.customer_mobile ?? ''),
    customerAlternateMobile: row.customer_alternate_mobile ? String(row.customer_alternate_mobile) : null,
    branchId: String(row.branch_id ?? ''),
    branchName: String(row.branch_name ?? ''),
    serviceCode: row.service_code ? String(row.service_code) : null,
    serviceName: row.service_name ? String(row.service_name) : null,
    currentStage: row.current_stage ? String(row.current_stage) : null,
    orderStatus: row.order_status ? String(row.order_status) : null,
    batchStatus: row.batch_status ? String(row.batch_status) : null,
    totalPieces: Number(row.total_pieces ?? 0),
    grandTotal: Number(row.grand_total ?? 0),
    totalPaid: Number(row.total_paid ?? 0),
    balanceAmount: Number(row.balance_amount ?? 0),
    orderDate: row.order_date ? String(row.order_date) : null,
    createdAt: row.created_at ? String(row.created_at) : null,
    totalCount: Number(row.total_count ?? 0),
  }));
};

export const fetchActiveOrders = async (branchId?: string) => {
  void runOperationsTableProbe();
  let q = supabase.from('operations_manager_orders_view').select('*').order('expected_delivery_at');
  if (branchId) q = q.eq('branch_id', branchId);
  const fullResult = await q;
  logRowProbe('operations_manager_orders_view', fullResult as { data: unknown[] | null; error: { code?: string | null; message: string } | null });
  return unwrap(fullResult) as unknown as ActiveOrder[];
};
export const fetchStageSummary = () => supabase.from('operation_stage_summary_view').select('*').order('display_order').then((r) => unwrap(r) as unknown as StageSummary[]);
export const fetchDelayedOrders = async (branchId?: string) => (await fetchActiveOrders(branchId)).filter((o) => o.is_delayed);
export const fetchWaitingTooLongOrders = async (branchId?: string) => (await fetchActiveOrders(branchId)).filter((o) => o.is_waiting_too_long);
export const fetchGarmentAlerts = (branchId?: string) => { let q = supabase.from('garment_alerts').select('*, order:orders!inner(order_number, branch_id, customers(customer_name))').order('reported_at', { ascending: false }); if (branchId) q = q.eq('order.branch_id', branchId); return q.then((r) => unwrap(r) as unknown as GarmentAlert[]); };
export const fetchStaffWorkload = (branchId?: string) => { let q = supabase.from('operations_staff_workload_view').select('*').order('workload_percentage', { ascending: false }); if (branchId) q = q.eq('branch_id', branchId); return q.then((r) => unwrap(r) as unknown as StaffWorkload[]); };
export const fetchEligibleStaffForStage = (stageId: string, branchId: string) => supabase.from('employees').select('id, employee_name, employee_code').eq('branch_id', branchId).eq('is_active', true).then((r) => unwrap(r).filter(async () => Boolean(stageId)));
export const fetchOrderHandoverHistory = (orderId: string) => supabase.from('order_handovers').select('*, operation_stages(name), from_staff:employees!order_handovers_from_staff_id_fkey(employee_name), to_staff:employees!order_handovers_to_staff_id_fkey(employee_name)').eq('order_id', orderId).order('handed_over_at', { ascending: false }).then((r) => unwrap(r) as unknown as OrderHandover[]);
export const fetchSortingTaggingDashboard = (branchId?: string) => { let q = supabase.from('sorting_tagging_dashboard_view').select('*').order('queue_position'); if (branchId) q = q.eq('branch_id', branchId); return q.then((r) => unwrap(r) as unknown as SortingTaggingQueueItem[]); };
export const reassignOrderStaff = (payload: ReassignStaffRequest) => supabase.rpc('reassign_order_staff', { p_order_id: payload.orderId, p_stage_id: payload.stageId, p_new_staff_id: payload.newStaffId, p_reason: payload.reason, p_notes: payload.notes }).then(unwrap);
export const updateAlertStatus = (id: string, status: 'open' | 'investigating' | 'resolved') => supabase.from('garment_alerts').update({ status }).eq('id', id).then(unwrap);
export const resolveGarmentAlert = (id: string, notes: string) => supabase.from('garment_alerts').update({ status: 'resolved', resolution_notes: notes, resolved_at: new Date().toISOString() }).eq('id', id).then(unwrap);
export type OperationsOrderGarmentItem = {
  id: string;
  order_id: string;
  item_name: string;
  service_name: string | null;
  quantity: number;
  stain_count: number;
  custom_notes: string | null;
};

export type OperationsOrderCreator = {
  employeeName: string | null;
  employeeCode: string | null;
};

export const fetchOperationsOrderGarmentItems = async (
  orderId: string,
): Promise<OperationsOrderGarmentItem[]> => {
  const result = await supabase
    .from('order_items')
    .select(
      'id, order_id, item_name, service_name, quantity, stain_count, custom_notes',
    )
    .eq('order_id', orderId)
    .order('created_at', { ascending: true });

  return unwrap(result) as unknown as OperationsOrderGarmentItem[];
};

export const fetchOperationsOrderCreator = async (
  orderId: string,
): Promise<OperationsOrderCreator | null> => {
  const orderResult = await supabase
    .from('orders')
    .select('created_by_employee_id')
    .eq('id', orderId)
    .maybeSingle();

  const orderRow = unwrap(orderResult) as { created_by_employee_id?: string | null } | null;
  const employeeId = orderRow?.created_by_employee_id ?? null;
  if (!employeeId) return null;

  const employeeResult = await supabase
    .from('employees')
    .select('employee_name, employee_code')
    .eq('id', employeeId)
    .maybeSingle();

  const employeeRow = unwrap(employeeResult) as { employee_name?: string | null; employee_code?: string | null } | null;
  if (!employeeRow) return null;

  return {
    employeeName: employeeRow.employee_name ?? null,
    employeeCode: employeeRow.employee_code ?? null,
  };
};

export type OperationsReportOrderType = 'all' | 'shop_order' | 'home_delivery';
export type OperationsPaymentMethodFilter = 'all' | 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';

export type OperationsPaymentReportFilters = {
  startDate: string;
  endDate: string;
  branchId?: string;
  paymentMethod?: OperationsPaymentMethodFilter;
  orderType?: OperationsReportOrderType;
  search?: string;
};

export type OperationsPaymentReportRow = {
  paymentId: string;
  orderBatchId: string;
  serviceOrderId: string | null;
  orderNumber: string;
  batchNumber: string | null;
  branchId: string;
  branchName: string;
  customerName: string;
  orderType: 'shop_order' | 'home_delivery';
  paymentDate: string;
  paymentMethod: string;
  amount: number;
  receivedByEmployeeName: string | null;
  receivedByEmployeeCode: string | null;
  totalCount: number;
};

export type OperationsPaymentReportSummary = {
  totalAmount: number;
  paymentCount: number;
  byMethod: Array<{ paymentMethod: string; amount: number; paymentCount: number }>;
  byBranch: Array<{ branchId: string; branchName: string; amount: number; paymentCount: number }>;
  byOrderType: Array<{ orderType: string; amount: number; paymentCount: number }>;
};

export type OperationsOrderExportFilters = OperationsQueueScope & {
  queueKey?: string;
  startDate?: string | null;
  endDate?: string | null;
};

export type OperationsOrderExportRow = {
  orderId: string;
  orderBatchId: string;
  orderNumber: string;
  batchNumber: string | null;
  orderDate: string | null;
  confirmedAt: string | null;
  branchName: string;
  customerName: string;
  orderType: 'shop_order' | 'home_delivery';
  serviceName: string | null;
  currentStage: string | null;
  status: string | null;
  totalPieces: number;
  grandTotal: number;
  totalPaid: number;
  batchTotalPaid: number;
  unallocatedBatchPaid: number;
  balanceAmount: number;
  paymentStatus: string | null;
  expectedDeliveryAt: string | null;
  actualDeliveryDate: string | null;
  deliveredAt: string | null;
  latestPaymentDate: string | null;
};

const nullable = (value: string | null | undefined) => {
  const trimmed = value?.trim() ?? '';
  return trimmed ? trimmed : null;
};

export const paymentReportArgs = (filters: OperationsPaymentReportFilters) => ({
  p_start_date: filters.startDate,
  p_end_date: filters.endDate,
  p_branch_id: nullable(filters.branchId),
  p_payment_method: filters.paymentMethod && filters.paymentMethod !== 'all' ? filters.paymentMethod : null,
  p_order_type: filters.orderType && filters.orderType !== 'all' ? filters.orderType : null,
  p_search: nullable(filters.search),
});

const mapPaymentRow = (row: Record<string, unknown>): OperationsPaymentReportRow => ({
  paymentId: String(row.payment_id ?? ''),
  orderBatchId: String(row.order_batch_id ?? ''),
  serviceOrderId: row.service_order_id ? String(row.service_order_id) : null,
  orderNumber: String(row.order_number ?? ''),
  batchNumber: row.batch_number ? String(row.batch_number) : null,
  branchId: String(row.branch_id ?? ''),
  branchName: String(row.branch_name ?? ''),
  customerName: String(row.customer_name ?? ''),
  orderType: row.order_type === 'home_delivery' ? 'home_delivery' : 'shop_order',
  paymentDate: String(row.payment_date ?? ''),
  paymentMethod: String(row.payment_method ?? ''),
  amount: Number(row.amount ?? 0),
  receivedByEmployeeName: row.received_by_employee_name ? String(row.received_by_employee_name) : null,
  receivedByEmployeeCode: row.received_by_employee_code ? String(row.received_by_employee_code) : null,
  totalCount: Number(row.total_count ?? 0),
});

export const fetchOperationsPaymentReportRows = async (
  filters: OperationsPaymentReportFilters,
  page: number,
  pageSize: number,
): Promise<OperationsPaymentReportRow[]> => {
  const result = await supabase.rpc('operations_payment_report_rows', {
    ...paymentReportArgs(filters),
    p_page: page,
    p_page_size: pageSize,
  });
  return (unwrap(result) as Array<Record<string, unknown>>).map(mapPaymentRow);
};

export const fetchOperationsPaymentReportSummary = async (
  filters: OperationsPaymentReportFilters,
): Promise<OperationsPaymentReportSummary> => {
  const result = await supabase.rpc('operations_payment_report_summary', paymentReportArgs(filters));
  const row = (unwrap(result) as Array<Record<string, unknown>>)[0] ?? {};
  const byMethod = Array.isArray(row.by_method) ? row.by_method as Array<Record<string, unknown>> : [];
  const byBranch = Array.isArray(row.by_branch) ? row.by_branch as Array<Record<string, unknown>> : [];
  const byOrderType = Array.isArray(row.by_order_type) ? row.by_order_type as Array<Record<string, unknown>> : [];
  return {
    totalAmount: Number(row.total_amount ?? 0),
    paymentCount: Number(row.payment_count ?? 0),
    byMethod: byMethod.map((item) => ({
      paymentMethod: String(item.payment_method ?? ''),
      amount: Number(item.amount ?? 0),
      paymentCount: Number(item.payment_count ?? 0),
    })),
    byBranch: byBranch.map((item) => ({
      branchId: String(item.branch_id ?? ''),
      branchName: String(item.branch_name ?? ''),
      amount: Number(item.amount ?? 0),
      paymentCount: Number(item.payment_count ?? 0),
    })),
    byOrderType: byOrderType.map((item) => ({
      orderType: String(item.order_type ?? ''),
      amount: Number(item.amount ?? 0),
      paymentCount: Number(item.payment_count ?? 0),
    })),
  };
};

export const fetchAllOperationsPaymentReportRows = async (
  filters: OperationsPaymentReportFilters,
): Promise<OperationsPaymentReportRow[]> => {
  const pageSize = 1000;
  const rows: OperationsPaymentReportRow[] = [];
  for (let page = 1; page < 250; page += 1) {
    const next = await fetchOperationsPaymentReportRows(filters, page, pageSize);
    rows.push(...next);
    const total = next[0]?.totalCount ?? rows.length;
    if (rows.length >= total || next.length < pageSize) break;
  }
  return rows;
};

const mapOrderExportRow = (row: Record<string, unknown>): OperationsOrderExportRow => ({
  orderId: String(row.order_id ?? ''),
  orderBatchId: String(row.order_batch_id ?? ''),
  orderNumber: String(row.order_number ?? ''),
  batchNumber: row.batch_number ? String(row.batch_number) : null,
  orderDate: row.order_date ? String(row.order_date) : null,
  confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
  branchName: String(row.branch_name ?? ''),
  customerName: String(row.customer_name ?? ''),
  orderType: row.order_type === 'home_delivery' ? 'home_delivery' : 'shop_order',
  serviceName: row.service_name ? String(row.service_name) : null,
  currentStage: row.current_stage ? String(row.current_stage) : null,
  status: row.status ? String(row.status) : null,
  totalPieces: Number(row.total_pieces ?? 0),
  grandTotal: Number(row.grand_total ?? 0),
  totalPaid: Number(row.total_paid ?? 0),
  batchTotalPaid: Number(row.batch_total_paid ?? 0),
  unallocatedBatchPaid: Number(row.unallocated_batch_paid ?? 0),
  balanceAmount: Number(row.balance_amount ?? 0),
  paymentStatus: row.payment_status ? String(row.payment_status) : null,
  expectedDeliveryAt: row.expected_delivery_at ? String(row.expected_delivery_at) : null,
  actualDeliveryDate: row.actual_delivery_date ? String(row.actual_delivery_date) : null,
  deliveredAt: row.delivered_at ? String(row.delivered_at) : null,
  latestPaymentDate: row.latest_payment_date ? String(row.latest_payment_date) : null,
});

export const fetchOperationsOrderExportRows = async (
  filters: OperationsOrderExportFilters,
): Promise<OperationsOrderExportRow[]> => {
  const result = await supabase.rpc('operations_order_export_rows', {
    p_start_date: filters.startDate ?? null,
    p_end_date: filters.endDate ?? null,
    p_branch_id: nullable(filters.branchId),
    p_order_type: null,
    p_status: null,
    p_queue_key: nullable(filters.queueKey),
    p_service_id: nullable(filters.service),
    p_stage: filters.stage ? toStageCode(filters.stage) : null,
    p_priority: nullable(filters.priority),
    p_search: nullable(filters.search),
    p_date_scope: filters.startDate || filters.endDate ? 'all' : filters.dateScope ?? 'all',
  });
  const rows = (unwrap(result) as Array<Record<string, unknown>>).map(mapOrderExportRow);
  if (rows.length === 0) return rows;

  const orderIds = rows.map((row) => row.orderId).filter(Boolean);
  const batchIds = Array.from(new Set(rows.map((row) => row.orderBatchId).filter(Boolean)));
  const [ordersResult, paymentsResult] = await Promise.all([
    supabase.from('orders').select('id, actual_delivery_date, delivered_at').in('id', orderIds),
    supabase.from('payments').select('order_id, order_batch_id, paid_at').eq('is_voided', false).or(
      `order_id.in.(${orderIds.join(',')}),order_batch_id.in.(${batchIds.join(',')})`,
    ).order('paid_at', { ascending: false }),
  ]);
  if (ordersResult.error) throw new Error(ordersResult.error.message);
  if (paymentsResult.error) throw new Error(paymentsResult.error.message);

  const orderDates = new Map<string, { actualDeliveryDate: string | null; deliveredAt: string | null }>();
  for (const row of ordersResult.data ?? []) {
    orderDates.set(String(row.id), {
      actualDeliveryDate: row.actual_delivery_date ? String(row.actual_delivery_date) : null,
      deliveredAt: row.delivered_at ? String(row.delivered_at) : null,
    });
  }
  const latestPaymentByOrder = new Map<string, string>();
  const latestPaymentByBatch = new Map<string, string>();
  for (const row of paymentsResult.data ?? []) {
    const paidAt = row.paid_at ? String(row.paid_at) : '';
    if (!paidAt) continue;
    if (row.order_id && !latestPaymentByOrder.has(String(row.order_id))) latestPaymentByOrder.set(String(row.order_id), paidAt);
    if (row.order_batch_id && !latestPaymentByBatch.has(String(row.order_batch_id))) latestPaymentByBatch.set(String(row.order_batch_id), paidAt);
  }
  return rows.map((row) => ({
    ...row,
    ...(orderDates.get(row.orderId) ?? { actualDeliveryDate: null, deliveredAt: null }),
    latestPaymentDate: latestPaymentByOrder.get(row.orderId) ?? latestPaymentByBatch.get(row.orderBatchId) ?? null,
  }));
};
