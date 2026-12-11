import { supabase } from '../../../lib/supabase';
import type { ServiceOption } from '../../../types/order';
import type { BranchFilterOption, InProcessBatch, InProcessFilters, InProcessResult, InProcessService } from './inProcessTypes';
import {
  hasMeaningfulHumanChange,
  isCreationFinalizationRow,
} from '../orderEditHistoryUtils';
import { shopkeeperDebugEnabled } from '../shopkeeperDebug';
import { hasCompletedDelivery } from './formatters';

type RpcRow = Record<string, unknown>;

export const IN_PROCESS_REFRESH_EVENT = 'shopkeeper:in-process-refresh';
export const BRANCH_TRANSFER_REFRESH_EVENT = 'shopkeeper:branch-transfer-refresh';

const asNumber = (value: unknown) => Number(value ?? 0);

const unwrapRpcRows = (data: unknown): RpcRow[] => {
  if (Array.isArray(data)) return data as RpcRow[];
  if (!data || typeof data !== 'object') return [];

  const wrapper = data as Record<string, unknown>;
  if (Array.isArray(wrapper.rows)) return wrapper.rows as RpcRow[];
  if (Array.isArray(wrapper.data)) return wrapper.data as RpcRow[];
  if (Array.isArray(wrapper.batches)) return wrapper.batches as RpcRow[];
  return [wrapper as RpcRow];
};

const asStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item ?? '')).filter(Boolean);
};

const fetchEditHistorySummaryByBatchIds = async (batchIds: string[]) => {
  const uniqueBatchIds = Array.from(new Set(batchIds.filter(Boolean)));
  if (uniqueBatchIds.length === 0) return {};

  const result = await supabase
    .from('order_edit_history')
    .select('order_batch_id, event_txid, source_table, operation, actor_employee_name, actor_employee_code, actor_role, occurred_at, before_snapshot, after_snapshot')
    .in('order_batch_id', uniqueBatchIds)
    .order('occurred_at', { ascending: false })
    .order('event_txid', { ascending: false });

  if (result.error) throw result.error;

  const grouped = ((result.data ?? []) as Array<Record<string, unknown>>).reduce<Record<string, Array<{
    orderBatchId: string;
    eventTxid: number;
    sourceTable: string;
    operation: string;
    actorEmployeeName: string;
    actorEmployeeCode: string;
    actorRole: string;
    occurredAt: string;
    beforeSnapshot: Record<string, unknown> | null;
    afterSnapshot: Record<string, unknown> | null;
  }>>>((acc, row) => {
    const batchId = String(row.order_batch_id ?? '');
    if (!batchId) return acc;
    (acc[batchId] ??= []).push({
      orderBatchId: batchId,
      eventTxid: Number(row.event_txid ?? 0),
      sourceTable: String(row.source_table ?? ''),
      operation: String(row.operation ?? ''),
      actorEmployeeName: String(row.actor_employee_name ?? ''),
      actorEmployeeCode: String(row.actor_employee_code ?? ''),
      actorRole: String(row.actor_role ?? ''),
      occurredAt: String(row.occurred_at ?? ''),
      beforeSnapshot: (row.before_snapshot as Record<string, unknown> | null) ?? null,
      afterSnapshot: (row.after_snapshot as Record<string, unknown> | null) ?? null,
    });
    return acc;
  }, {});

  return Object.fromEntries(
    Object.entries(grouped).map(([batchId, events]) => {
      const groupedByTx = new Map<number, Array<{
        orderBatchId: string;
        eventTxid: number;
        sourceTable: string;
        operation: string;
        actorEmployeeName: string;
        actorEmployeeCode: string;
        actorRole: string;
        occurredAt: string;
        beforeSnapshot: Record<string, unknown> | null;
        afterSnapshot: Record<string, unknown> | null;
      }>>();
      events.forEach((event) => {
        const bucket = groupedByTx.get(event.eventTxid);
        if (bucket) {
          bucket.push(event);
          return;
        }
        groupedByTx.set(event.eventTxid, [event]);
      });

      const txGroups = Array.from(groupedByTx.values()).sort((left, right) => {
        const leftTime = new Date(left[0]?.occurredAt ?? 0).getTime();
        const rightTime = new Date(right[0]?.occurredAt ?? 0).getTime();
        if (leftTime !== rightTime) return leftTime - rightTime;
        return (left[0]?.eventTxid ?? 0) - (right[0]?.eventTxid ?? 0);
      });

      const firstCreationBoundaryIndex = txGroups.findIndex((rowsInGroup) =>
        rowsInGroup.some(isCreationFinalizationRow),
      );
      const editGroups =
        firstCreationBoundaryIndex === -1
          ? []
          : txGroups
              .slice(firstCreationBoundaryIndex + 1)
              .filter((rowsInGroup) => rowsInGroup.some(hasMeaningfulHumanChange));
      const latestEdit = editGroups.at(-1)?.[0] ?? null;

      return [
        batchId,
        {
          editCount: editGroups.length,
          lastEditedAt: latestEdit?.occurredAt ?? null,
          lastEditedByName: latestEdit?.actorEmployeeName ?? null,
          lastEditedByCode: latestEdit?.actorEmployeeCode ?? null,
          lastEditedByRole: latestEdit?.actorRole ?? null,
        },
      ];
    }),
  ) as Record<
    string,
    {
      editCount: number;
      lastEditedAt: string | null;
      lastEditedByName: string | null;
      lastEditedByCode: string | null;
      lastEditedByRole: string | null;
    }
  >;
};

const fetchCreatedBySummaryByBatchIds = async (batchIds: string[]) => {
  const uniqueBatchIds = Array.from(new Set(batchIds.filter(Boolean)));
  if (uniqueBatchIds.length === 0) return {};

  const batchResult = await supabase
    .from('order_batches')
    .select('id, created_by_employee_id')
    .in('id', uniqueBatchIds);

  if (batchResult.error) throw batchResult.error;

  const creatorIds = Array.from(
    new Set(
      ((batchResult.data ?? []) as Array<Record<string, unknown>>)
        .map((row) => String(row.created_by_employee_id ?? ''))
        .filter(Boolean),
    ),
  );

  if (creatorIds.length === 0) {
    return uniqueBatchIds.reduce<Record<string, {
      createdByEmployeeName: string | null;
      createdByEmployeeCode: string | null;
      createdByEmployeeRole: string | null;
    }>>((acc, batchId) => {
      acc[batchId] = {
        createdByEmployeeName: null,
        createdByEmployeeCode: null,
        createdByEmployeeRole: null,
      };
      return acc;
    }, {});
  }

  const employeeResult = await supabase
    .from('employees')
    .select('id, employee_name, employee_code, role')
    .in('id', creatorIds);

  if (employeeResult.error) throw employeeResult.error;

  const employeesById = new Map(
    ((employeeResult.data ?? []) as Array<Record<string, unknown>>).map((row) => [
      String(row.id ?? ''),
      {
        employeeName: String(row.employee_name ?? ''),
        employeeCode: String(row.employee_code ?? ''),
        employeeRole: String(row.role ?? ''),
      },
    ]),
  );

  return ((batchResult.data ?? []) as Array<Record<string, unknown>>).reduce<Record<string, {
    createdByEmployeeName: string | null;
    createdByEmployeeCode: string | null;
    createdByEmployeeRole: string | null;
  }>>((acc, row) => {
    const batchId = String(row.id ?? '');
    if (!batchId) return acc;
    const creatorId = String(row.created_by_employee_id ?? '');
    const creator = creatorId ? employeesById.get(creatorId) ?? null : null;
    acc[batchId] = {
      createdByEmployeeName: creator?.employeeName ?? null,
      createdByEmployeeCode: creator?.employeeCode ?? null,
      createdByEmployeeRole: creator?.employeeRole ?? null,
    };
    return acc;
  }, {});
};

const fetchBagCountsByBatchId = async (batchIds: string[]): Promise<Record<string, number>> => {
  const uniqueBatchIds = Array.from(new Set(batchIds.filter(Boolean)));
  if (uniqueBatchIds.length === 0) return {};

  const result = await supabase
    .from('orders')
    .select('order_batch_id, bag_count')
    .in('order_batch_id', uniqueBatchIds);

  if (result.error) throw result.error;

  return ((result.data ?? []) as Array<Record<string, unknown>>).reduce<Record<string, number>>((acc, row) => {
    const batchId = String(row.order_batch_id ?? '');
    if (!batchId) return acc;
    const bagCount = Math.max(1, asNumber(row.bag_count));
    acc[batchId] = Math.max(acc[batchId] ?? 1, bagCount);
    return acc;
  }, {});
};

const fetchExpressFlagsByBatchId = async (batchIds: string[]): Promise<Record<string, boolean>> => {
  const uniqueBatchIds = Array.from(new Set(batchIds.filter(Boolean)));
  if (uniqueBatchIds.length === 0) return {};

  const result = await supabase
    .from('order_batches')
    .select('id, is_express')
    .in('id', uniqueBatchIds);

  if (result.error) throw result.error;

  return ((result.data ?? []) as Array<Record<string, unknown>>).reduce<Record<string, boolean>>((acc, row) => {
    const batchId = String(row.id ?? '');
    if (!batchId) return acc;
    acc[batchId] = Boolean(row.is_express);
    return acc;
  }, {});
};

const asServices = (value: unknown): InProcessService[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const rawItems = row.items;
    const items = Array.isArray(rawItems)
      ? rawItems.map((rawItem) => {
          const itemRow = (rawItem ?? {}) as Record<string, unknown>;
          return {
            itemId: String(itemRow.itemId ?? ''),
            garmentItemId: itemRow.garmentItemId ? String(itemRow.garmentItemId) : null,
            serviceId: itemRow.serviceId ? String(itemRow.serviceId) : (row.serviceId ? String(row.serviceId) : null),
            customItemName: itemRow.customItemName ? String(itemRow.customItemName) : null,
            garmentName: String(itemRow.garmentName ?? 'Item'),
            quantity: asNumber(itemRow.quantity),
            unitPrice: asNumber(itemRow.unitPrice),
            lineTotal: asNumber(itemRow.lineTotal ?? itemRow.amount),
            amount: asNumber(itemRow.amount),
            stainCount: asNumber(itemRow.stainCount),
            notes: itemRow.notes ? String(itemRow.notes) : null,
            isCustomItem: Boolean(itemRow.isCustomItem),
            priceSource: itemRow.priceSource ? String(itemRow.priceSource) : null,
            baseUnitPrice: asNumber(itemRow.baseUnitPrice ?? itemRow.unitPrice),
            expressChargeUnit: asNumber(itemRow.expressChargeUnit),
            expressChargeRate: itemRow.expressChargeRate === null || itemRow.expressChargeRate === undefined ? null : asNumber(itemRow.expressChargeRate),
            systemCalculatedUnitPrice: asNumber(itemRow.systemCalculatedUnitPrice ?? itemRow.finalUnitPrice ?? itemRow.unitPrice),
            finalUnitPrice: asNumber(itemRow.finalUnitPrice ?? itemRow.unitPrice),
            baseLineTotal: asNumber(itemRow.baseLineTotal ?? itemRow.lineTotal ?? itemRow.amount),
            expressChargeTotal: asNumber(itemRow.expressChargeTotal),
            finalLineTotal: asNumber(itemRow.finalLineTotal ?? itemRow.amount),
            priceOverrideReason: itemRow.priceOverrideReason ? String(itemRow.priceOverrideReason) : null,
          };
        })
      : [];

    return {
      orderId: String(row.orderId ?? ''),
      historicalOrderId: row.historicalOrderId ? String(row.historicalOrderId) : null,
      orderNumber: String(row.orderNumber ?? ''),
      serviceId: row.serviceId ? String(row.serviceId) : null,
      serviceCode: row.serviceCode ? String(row.serviceCode) : null,
      serviceName: String(row.serviceName ?? 'Service'),
      currentStage: row.currentStage ? String(row.currentStage) : null,
      status: row.status ? String(row.status) : null,
      orderEditVersion: asNumber(row.orderEditVersion),
      totalDressCount: asNumber(row.totalDressCount ?? row.pieceCount),
      baseSubtotal: asNumber(row.baseSubtotal ?? row.subtotal),
      expressChargeTotal: asNumber(row.expressChargeTotal),
      finalTotal: asNumber(row.finalTotal ?? row.subtotal),
      paidAmount: asNumber(row.paidAmount),
      balanceAmount: asNumber(row.balanceAmount),
      pieceCount: asNumber(row.pieceCount),
      subtotal: asNumber(row.subtotal),
      priority: row.priority ? String(row.priority) : null,
      expectedDeliveryAt: row.expectedDeliveryAt ? String(row.expectedDeliveryAt) : null,
      expectedDeliveryTime: row.expectedDeliveryTime ? String(row.expectedDeliveryTime) : null,
      actualDeliveryDate: row.actualDeliveryDate ? String(row.actualDeliveryDate) : null,
      deliveredAt: row.deliveredAt ? String(row.deliveredAt) : null,
      totalPaid: asNumber(row.totalPaid),
      paymentStatus: row.paymentStatus ? String(row.paymentStatus) : null,
      paymentMethodSummary: row.paymentMethodSummary ? String(row.paymentMethodSummary) : null,
      items,
    };
  });
};

export const fetchOrderBatchForEdit = async (batchId: string): Promise<InProcessBatch> => {
  const result = await supabase.rpc('shopkeeper_order_batch_for_edit', {
    p_batch_id: batchId,
  });

  if (result.error) throw result.error;

  const row = unwrapRpcRows(result.data)[0];
  if (!row) throw new Error('Order batch not found.');
  const batchResult = await supabase
    .from('order_batches')
    .select('bag_count, status')
    .eq('id', batchId)
    .maybeSingle();

  const batchLookupAllowed = !batchResult.error;

  const batchBagCount = batchLookupAllowed ? batchResult.data?.bag_count ?? null : null;
  const batchStatus = String((batchLookupAllowed ? batchResult.data?.status : null) ?? row.batch_status ?? '');
  const bagCounts = batchLookupAllowed
    ? await fetchBagCountsByBatchId([batchId]).catch(() => ({} as Record<string, number>))
    : {};
  const resolvedBagCount =
    batchStatus === 'draft'
      ? batchBagCount ?? bagCounts[batchId] ?? 1
      : batchBagCount ?? bagCounts[batchId] ?? row.bag_count ?? 1;

  return mapBatch({ ...row, bag_count: resolvedBagCount });
};

export const fetchOperationsOrderBatchForEdit = async (batchId: string): Promise<InProcessBatch> => {
  const result = await supabase.rpc('operations_order_batch_for_edit_v2', {
    p_batch_id: batchId,
  });

  if (result.error) throw result.error;

  const row = unwrapRpcRows(result.data)[0];
  if (!row) throw new Error('Order batch not found.');

  return mapBatch(row);
};

const mapBatch = (row: RpcRow): InProcessBatch => ({
  orderBatchId: String(row.order_batch_id ?? ''),
  historicalOrderId: row.historical_order_id ? String(row.historical_order_id) : null,
  operationalOrderId: row.operational_order_id ? String(row.operational_order_id) : null,
  operationalOrderNumber: row.operational_order_number ? String(row.operational_order_number) : null,
  isServiceOrderRow: Boolean(row.is_service_order_row),
  isHistorical: Boolean(row.is_historical),
  isFabkleanProvenanceConfirmed: row.is_fabklean_provenance_confirmed === true,
  isGlobalSearch: Boolean(row.is_global_search || row.is_exact_global_search),
  isExactGlobalSearch: Boolean(row.is_exact_global_search),
  searchKind: row.search_kind ? String(row.search_kind) : null,
  includeCustomerHistory: Boolean(row.include_customer_history),
  isExpress: Boolean(row.is_express),
  placedAt: String(row.placed_at ?? ''),
  batchUpdatedAt: row.batch_updated_at ? String(row.batch_updated_at) : null,
  orderDate: String(row.order_date ?? ''),
  bagCount: Math.max(1, asNumber(row.bag_count)),
  createdByEmployeeName: null,
  createdByEmployeeCode: null,
  createdByEmployeeRole: null,
  editCount: 0,
  lastEditedAt: null,
  lastEditedByName: null,
  lastEditedByCode: null,
  lastEditedByRole: null,
  customerName: String(row.customer_name ?? ''),
  customerMobile: String(row.customer_mobile ?? ''),
  customerAddress: String(row.customer_address ?? ''),
  branchId: String(row.branch_id ?? ''),
  branchName: String(row.branch_name ?? ''),
  originBranchId: row.origin_branch_id ? String(row.origin_branch_id) : null,
  currentLocationBranchId: row.current_location_branch_id ? String(row.current_location_branch_id) : null,
  currentLocationBranchName: row.current_location_branch_name ? String(row.current_location_branch_name) : null,
  transferStatus: row.transfer_status ? String(row.transfer_status) : null,
  deliveryType: String(row.delivery_type ?? ''),
  expectedDeliveryAt: row.expected_delivery_at ? String(row.expected_delivery_at) : null,
  expectedDeliveryTime: row.expected_delivery_time ? String(row.expected_delivery_time) : null,
  actualDeliveryDate: row.actual_delivery_date ? String(row.actual_delivery_date) : null,
  deliveredAt: row.delivered_at ? String(row.delivered_at) : null,
  notes: row.notes ? String(row.notes) : null,
  overallStage: String(row.overall_stage ?? 'In Process'),
  batchStatus: String(row.batch_status ?? ''),
  paymentStatus: String(row.payment_status ?? 'unpaid'),
  totalPaid: asNumber(row.total_paid),
  balanceAmount: asNumber(row.balance_amount),
  grandTotal: asNumber(row.grand_total),
  batchTotalPaid: asNumber(row.total_paid),
  batchBalanceAmount: asNumber(row.balance_amount),
  batchGrandTotal: asNumber(row.grand_total),
  paymentMethodSummary: row.payment_method_summary ? String(row.payment_method_summary) : null,
  totalPieces: asNumber(row.total_pieces),
  orderIds: asStringArray(row.order_ids),
  services: asServices(row.services),
  serviceOrders: asServices(row.service_orders),
});

const isDeliveredServiceOrder = (service: InProcessService) => {
  const status = (service.status ?? '').toLowerCase();
  const stage = (service.currentStage ?? '').toLowerCase();
  return status === 'delivered' || status === 'completed' || stage === 'delivered' || stage === 'completed';
};

const isReadyServiceOrder = (service: InProcessService) => {
  const status = (service.status ?? '').toLowerCase();
  const stage = (service.currentStage ?? '').toLowerCase();
  return status === 'ready' || stage === 'ready';
};

const isCancelledServiceOrder = (service: InProcessService) => {
  const status = (service.status ?? '').toLowerCase();
  const stage = (service.currentStage ?? '').toLowerCase();
  return status === 'cancelled' || stage === 'cancelled';
};

const serviceMatchesQueueStage = (service: InProcessService, stage: string, options?: { allowReadyInDefaultSearch?: boolean; includeDeliveredHistory?: boolean }) => {
  if (stage === 'delivered') return isDeliveredServiceOrder(service);
  if (stage === 'ready') return isReadyServiceOrder(service) && !isDeliveredServiceOrder(service);
  if (!stage) {
    if (isCancelledServiceOrder(service)) return false;
    if (!options?.includeDeliveredHistory && isDeliveredServiceOrder(service)) return false;
    if (options?.allowReadyInDefaultSearch && isReadyServiceOrder(service)) return true;
    if (options?.includeDeliveredHistory && isDeliveredServiceOrder(service)) return true;
    return !isReadyServiceOrder(service);
  }

  return (
    (service.currentStage ?? '').toLowerCase() === stage ||
    (service.status ?? '').toLowerCase() === stage ||
    service.serviceName.toLowerCase() === stage
  );
};

const paymentStatusForServiceRow = (batch: InProcessBatch, service?: InProcessService | null) => {
  if (service?.paymentStatus) return service.paymentStatus;
  if (batch.paymentStatus === 'paid') return 'paid';
  if (batch.paymentStatus === 'partially_paid') return 'partially_paid';
  return 'unpaid';
};

const balanceAmountForServiceRow = (batch: InProcessBatch, subtotal: number, service?: InProcessService | null) => {
  if (typeof service?.balanceAmount === 'number') return service.balanceAmount;
  if (batch.paymentStatus === 'paid' || batch.balanceAmount <= 0) return 0;
  return subtotal;
};

const timestampValue = (value: string | null | undefined) => {
  const timestamp = Date.parse(String(value ?? ''));
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const compareStableRowId = (left: InProcessBatch, right: InProcessBatch) => {
  const leftId = `${left.isHistorical ? 'historical' : 'operational'}:${left.historicalOrderId ?? left.orderBatchId}:${left.operationalOrderId ?? ''}`;
  const rightId = `${right.isHistorical ? 'historical' : 'operational'}:${right.historicalOrderId ?? right.orderBatchId}:${right.operationalOrderId ?? ''}`;
  return rightId.localeCompare(leftId);
};

const sortServiceRows = (rows: InProcessBatch[], filters: InProcessFilters) => {
  if (filters.sortBy !== 'placed') return rows;

  const direction = filters.sortDirection === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => {
    if (left.isHistorical !== right.isHistorical) return left.isHistorical ? 1 : -1;
    const placedDelta = timestampValue(left.placedAt) - timestampValue(right.placedAt);
    if (placedDelta !== 0) return placedDelta * direction;
    return compareStableRowId(left, right) * (direction === 1 ? -1 : 1);
  });
};

const toServiceOrderRows = (batch: InProcessBatch, filters?: InProcessFilters, options?: { allowReadyInDefaultSearch?: boolean; includeDeliveredHistory?: boolean }): InProcessBatch[] => {
  const serviceOrders = batch.serviceOrders.length > 0 ? batch.serviceOrders : batch.services;
  const stage = filters?.stage.trim().toLowerCase() ?? '';

  if (serviceOrders.length <= 1) {
    const service = serviceOrders[0] ?? null;
    if (service && !serviceMatchesQueueStage(service, stage, options)) return [];

    return [{
      ...batch,
      // Historical rows have no operational batch/order UUID. Keep the archive
      // identity available for rendering and never synthesize an operational ID.
      historicalOrderId: batch.historicalOrderId ?? service?.historicalOrderId ?? null,
      operationalOrderId: service?.orderId ?? batch.operationalOrderId ?? null,
      operationalOrderNumber: service?.orderNumber ?? batch.operationalOrderNumber ?? batch.orderIds[0] ?? null,
      isServiceOrderRow: Boolean(service),
      actualDeliveryDate: service?.actualDeliveryDate ?? batch.actualDeliveryDate ?? null,
      deliveredAt: service?.deliveredAt ?? batch.deliveredAt ?? null,
      totalPaid: service?.totalPaid ?? batch.totalPaid,
      balanceAmount: service ? balanceAmountForServiceRow(batch, service.subtotal, service) : batch.balanceAmount,
      paymentStatus: service ? paymentStatusForServiceRow(batch, service) : batch.paymentStatus,
      paymentMethodSummary: service?.paymentMethodSummary ?? batch.paymentMethodSummary ?? null,
    }];
  }

  const search = filters?.search.trim().toLowerCase() ?? '';
  const serviceId = filters?.serviceId || '';

  return serviceOrders
    .filter((service) => serviceMatchesQueueStage(service, stage, options))
    .filter((service) => !serviceId || service.serviceId === serviceId)
    .filter((service) => {
      if (!search) return true;
      if (service.orderNumber.toLowerCase().includes(search)) return true;
      if (batch.customerName.toLowerCase().includes(search)) return true;
      if (batch.customerMobile.toLowerCase().includes(search)) return true;
      return batch.orderBatchId.toLowerCase().includes(search);
    })
    .map((service) => ({
      ...batch,
      historicalOrderId: batch.historicalOrderId ?? service.historicalOrderId ?? null,
      operationalOrderId: service.orderId,
      operationalOrderNumber: service.orderNumber,
      isServiceOrderRow: true,
      expectedDeliveryAt: service.expectedDeliveryAt ?? batch.expectedDeliveryAt,
      expectedDeliveryTime: service.expectedDeliveryTime ?? batch.expectedDeliveryTime,
      actualDeliveryDate: service.actualDeliveryDate ?? batch.actualDeliveryDate ?? null,
      deliveredAt: service.deliveredAt ?? batch.deliveredAt ?? null,
      overallStage: service.currentStage ?? service.status ?? batch.overallStage,
      grandTotal: service.subtotal,
      totalPaid: service.totalPaid ?? 0,
      balanceAmount: balanceAmountForServiceRow(batch, service.subtotal, service),
      paymentStatus: paymentStatusForServiceRow(batch, service),
      paymentMethodSummary: service.paymentMethodSummary ?? null,
      batchTotalPaid: batch.batchTotalPaid ?? batch.totalPaid,
      batchBalanceAmount: batch.batchBalanceAmount ?? batch.balanceAmount,
      batchGrandTotal: batch.batchGrandTotal ?? batch.grandTotal,
      totalPieces: service.pieceCount,
      orderIds: service.orderNumber ? [service.orderNumber] : [],
      services: [service],
      serviceOrders: [service],
    }));
};

const fetchHistoricalLookupBatches = async (filters: InProcessFilters): Promise<InProcessResult> => {
  const search = filters.search.trim();
  if (search.length > 0 && search.length < 3) {
    return { rows: [], totalCount: 0, summary: { totalBatches: 0, inProcess: 0, ready: 0, pendingPayment: 0 } };
  }

  try {
    const result = await supabase.rpc('shopkeeper_shared_historical_order_lookup', {
      p_search: search || null,
      p_page: filters.page,
      p_page_size: filters.pageSize,
    });
    if (result.error) {
      console.warn('Historical order lookup unavailable', result.error);
      return { rows: [], totalCount: 0, summary: { totalBatches: 0, inProcess: 0, ready: 0, pendingPayment: 0 } };
    }

    const data = unwrapRpcRows(result.data);
    const rows = data.flatMap((row) => toServiceOrderRows(mapBatch({
      ...((row.batch as RpcRow | undefined) ?? {}),
      is_historical: true,
    }), { ...filters, stage: '' }, { allowReadyInDefaultSearch: Boolean(search), includeDeliveredHistory: true }));
    return {
      rows,
      totalCount: asNumber(data[0]?.total_count),
      summary: { totalBatches: rows.length, inProcess: 0, ready: 0, pendingPayment: 0 },
    };
  } catch (error) {
    console.warn('Historical order lookup failed', error);
    return { rows: [], totalCount: 0, summary: { totalBatches: 0, inProcess: 0, ready: 0, pendingPayment: 0 } };
  }
};

const attachDeliveryDates = async (rows: InProcessBatch[]): Promise<InProcessBatch[]> => {
  const deliveredRows = rows.filter((row) =>
    !row.isHistorical && !row.actualDeliveryDate && !row.deliveredAt && hasCompletedDelivery(row),
  );
  const orderIds = [...new Set(deliveredRows.flatMap((row) => row.operationalOrderId ? [row.operationalOrderId] : []))];
  const batchIds = [...new Set(deliveredRows.filter((row) => !row.operationalOrderId).map((row) => row.orderBatchId).filter(Boolean))];
  const [orderDates, batchDates] = await Promise.all([
    orderIds.length ? supabase.from('orders').select('id, actual_delivery_date, delivered_at').in('id', orderIds) : null,
    batchIds.length ? supabase.from('order_batches').select('id, actual_delivery_date, delivered_at').in('id', batchIds) : null,
  ]);
  if (orderDates?.error || batchDates?.error) {
    console.warn('Unable to load some recorded delivery dates', orderDates?.error ?? batchDates?.error);
  }
  const deliveryByOrderId = new Map(orderDates?.data?.map((row) => [row.id, row]));
  const deliveryByBatchId = new Map(batchDates?.data?.map((row) => [row.id, row]));

  return rows.map((row) => {
    const delivery = row.operationalOrderId
      ? deliveryByOrderId.get(row.operationalOrderId)
      : deliveryByBatchId.get(row.orderBatchId);
    return delivery && !row.isHistorical ? {
      ...row,
      actualDeliveryDate: row.actualDeliveryDate ?? delivery.actual_delivery_date,
      deliveredAt: row.deliveredAt ?? delivery.delivered_at,
    } : row;
  });
};

const attachGlobalActionCapabilities = async (rows: InProcessBatch[]): Promise<InProcessBatch[]> =>
  Promise.all(rows.map(async (row) => {
    if (!row.isGlobalSearch && !row.isHistorical) return row;
    const selectedOrderId = row.operationalOrderId ??
      (row.serviceOrders.length === 1 ? row.serviceOrders[0].orderId : null);
    const result = await supabase.rpc('shopkeeper_global_action_capabilities', {
      p_order_batch_id: row.orderBatchId,
      p_order_id: selectedOrderId,
    });
    if (result.error) return { ...row, actionCapabilities: undefined };
    const capability = unwrapRpcRows(result.data)[0] as RpcRow | undefined;
    return {
      ...row,
      actionCapabilities: {
        canMarkReady: selectedOrderId !== null && capability?.can_mark_ready === true,
        canPrintBagTags: capability?.can_print_bag_tags === true,
        canPrintGarmentTags: selectedOrderId !== null && capability?.can_print_garment_tags === true,
      },
    };
  }));
const fetchGlobalOrderLookupBatches = async (filters: InProcessFilters): Promise<InProcessResult> => {
  const search = filters.search.trim();
  if (search.length < 3) {
    return { rows: [], totalCount: 0, summary: { totalBatches: 0, inProcess: 0, ready: 0, pendingPayment: 0 } };
  }

  const result = await supabase.rpc('shopkeeper_global_order_search', {
    p_search: search,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  });
  if (result.error) throw result.error;

  const data = unwrapRpcRows(result.data);
  const operationalRows = data.flatMap((row) => toServiceOrderRows(mapBatch({
    ...((row.batch as RpcRow | undefined) ?? {}),
    is_global_search: true,
  }), { ...filters, stage: '' }, {
    allowReadyInDefaultSearch: Boolean(search),
    includeDeliveredHistory: true,
  }));
  const historical = await fetchHistoricalLookupBatches(filters);
  const rows = await attachGlobalActionCapabilities(await attachDeliveryDates([...operationalRows, ...historical.rows]));
  return {
    rows,
    totalCount: asNumber(data[0]?.total_count) + historical.totalCount,
    summary: { totalBatches: rows.length, inProcess: 0, ready: rows.filter((row) => row.overallStage.toLowerCase() === 'ready').length, pendingPayment: rows.filter((row) => row.paymentStatus !== 'paid' && row.balanceAmount > 0).length },
  };
};

export const fetchInProcessBatches = async (filters: InProcessFilters, includeHistorical = false): Promise<InProcessResult> => {
  const search = filters.search.trim();

  if (search) {
    if (search.length < 3) {
      return { rows: [], totalCount: 0, summary: { totalBatches: 0, inProcess: 0, ready: 0, pendingPayment: 0 } };
    }

    const globalSearch = await fetchGlobalOrderLookupBatches(filters);
    const rows = sortServiceRows(globalSearch.rows, filters);
    const fallbackReady = rows.filter((row) => row.overallStage.toLowerCase() === 'ready').length;
    const fallbackPendingPayment = rows.filter((row) => row.paymentStatus !== 'paid' && row.balanceAmount > 0).length;

    return {
      rows,
      totalCount: globalSearch.totalCount || rows.length,
      summary: {
        totalBatches: rows.length,
        inProcess: Math.max(rows.length - fallbackReady, 0),
        ready: fallbackReady,
        pendingPayment: fallbackPendingPayment,
      },
    };
  }

  const result = await supabase.rpc('shopkeeper_in_process_batches', {
    p_search: null,
    p_date_from: filters.dateFrom || null,
    p_date_to: filters.dateTo || null,
    p_stage: filters.stage || null,
    p_service_id: filters.serviceId || null,
    p_payment_status: filters.paymentStatus || null,
    p_delivery_type: filters.deliveryType || null,
    p_branch_id: filters.branchId || null,
    p_include_historical: includeHistorical,
    p_sort_by: filters.sortBy,
    p_sort_direction: filters.sortDirection,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  });

  if (result.error) throw result.error;

  const data = unwrapRpcRows(result.data);
  if (shopkeeperDebugEnabled) {
    const rawRows = data.map((row) => {
      const orderIds = asStringArray(row.order_ids);
      const serviceOrders = Array.isArray(row.service_orders) ? row.service_orders : [];
      const serviceOrderNumbers = serviceOrders
        .map((serviceOrder) => String((serviceOrder as Record<string, unknown>).orderNumber ?? ''))
        .filter(Boolean);
      return { orderBatchId: String(row.order_batch_id ?? ''), batchStatus: String(row.batch_status ?? ''), orderIds, serviceOrdersLength: serviceOrders.length, orderNumbers: Array.from(new Set([...orderIds, ...serviceOrderNumbers])) };
    });
    const counts = rawRows.reduce<Record<string, number>>((accumulator, row) => { accumulator[row.orderBatchId] = (accumulator[row.orderBatchId] ?? 0) + 1; return accumulator; }, {});
    console.debug('[SHOPKEEPER DEBUG] RAW RPC', { rowCount: data.length, rows: rawRows, duplicateBatchCounts: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 1)) });
  }
  const rows = data.flatMap((row) => toServiceOrderRows(mapBatch(row), filters));
  const historical = includeHistorical
    ? await fetchHistoricalLookupBatches(filters)
    : { rows: [], totalCount: 0, summary: { totalBatches: 0, inProcess: 0, ready: 0, pendingPayment: 0 } };
  const rowKey = (row: InProcessBatch) => `${row.orderBatchId}:${row.operationalOrderId ?? row.orderIds[0] ?? ''}`;
  const lookupRows = [
    ...rows,
    ...historical.rows.filter((historicalRow) => !rows.some((row) => rowKey(row) === rowKey(historicalRow))),
  ];
  if (shopkeeperDebugEnabled) {
    const mappedRows = lookupRows.map((row) => ({ orderBatchId: row.orderBatchId, displayOrderNumber: row.orderIds[0] ?? 'Items Pending', orderIds: row.orderIds, serviceOrdersLength: row.serviceOrders.length, batchStatus: row.batchStatus }));
    const counts = lookupRows.reduce<Record<string, number>>((accumulator, row) => { accumulator[row.orderBatchId] = (accumulator[row.orderBatchId] ?? 0) + 1; return accumulator; }, {});
    console.debug('[SHOPKEEPER DEBUG] MAPPED ROWS', { rowCount: lookupRows.length, rows: mappedRows, duplicateBatchCounts: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 1)) });
  }
  const batchIds = lookupRows.filter((row) => !row.isHistorical).map((row) => row.orderBatchId);
  const [createdBySummaries, editSummaries, expressFlags] = await Promise.all([
    fetchCreatedBySummaryByBatchIds(batchIds),
    fetchEditHistorySummaryByBatchIds(batchIds),
    fetchExpressFlagsByBatchId(batchIds),
  ]);
  const rowsWithEdits = sortServiceRows(lookupRows.map((row) => {
    const createdBy = createdBySummaries[row.orderBatchId] ?? {
      createdByEmployeeName: null,
      createdByEmployeeCode: null,
      createdByEmployeeRole: null,
    };
    const summary = editSummaries[row.orderBatchId] ?? {
      editCount: 0,
      lastEditedAt: null,
      lastEditedByName: null,
      lastEditedByCode: null,
      lastEditedByRole: null,
    };
    return {
      ...row,
      isHistorical: row.isHistorical,
      isExpress: expressFlags[row.orderBatchId] ?? row.isExpress,
      ...createdBy,
      editCount: summary.editCount,
      lastEditedAt: summary.lastEditedAt,
      lastEditedByName: summary.lastEditedByName,
      lastEditedByCode: summary.lastEditedByCode,
      lastEditedByRole: summary.lastEditedByRole,
    };
  }), filters);
  const rowsWithCapabilities = await attachGlobalActionCapabilities(await attachDeliveryDates(rowsWithEdits));
  const first = data[0] ?? {};
  const fallbackPendingPayment = rowsWithCapabilities.filter((row) => row.paymentStatus !== 'paid' && row.balanceAmount > 0).length;
  const fallbackReady = rowsWithCapabilities.filter((row) => row.overallStage === 'Ready').length;

  return {
    rows: rowsWithCapabilities,
    totalCount: asNumber(first.total_count) + historical.totalCount || rowsWithCapabilities.length,
    summary: {
      totalBatches: asNumber(first.summary_total_batches) || rowsWithCapabilities.length,
      inProcess: asNumber(first.summary_in_process) || Math.max(rowsWithCapabilities.length - fallbackReady, 0),
      ready: asNumber(first.summary_ready) || fallbackReady,
      pendingPayment: asNumber(first.summary_pending_payment) || fallbackPendingPayment,
    },
  };
};

export type MarkOrderBatchDeliveredResult = {
  orderBatchId: string;
  batchStatus: string;
  paymentStatus: string;
  deliveredAt: string | null;
  deliveredByEmployeeId: string | null;
  deliveredOrderCount: number;
  totalPieces: number;
};

export const markOrderBatchDelivered = async (orderBatchId: string, actualDeliveryDate?: string): Promise<MarkOrderBatchDeliveredResult> => {
  const result = await supabase.rpc('mark_order_batch_delivered', {
    p_order_batch_id: orderBatchId,
    p_actual_delivery_date: actualDeliveryDate || undefined,
  });

  if (result.error) throw result.error;

  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!row) throw new Error('Delivery update returned no data.');

  const payload = row as Record<string, unknown>;
  return {
    orderBatchId: String(payload.order_batch_id ?? ''),
    batchStatus: String(payload.batch_status ?? ''),
    paymentStatus: String(payload.payment_status ?? ''),
    deliveredAt: payload.delivered_at ? String(payload.delivered_at) : null,
    deliveredByEmployeeId: payload.delivered_by_employee_id ? String(payload.delivered_by_employee_id) : null,
    deliveredOrderCount: asNumber(payload.delivered_order_count),
    totalPieces: asNumber(payload.total_pieces),
  };
};

export const markServiceOrderDelivered = async (orderId: string, actualDeliveryDate?: string): Promise<MarkOrderBatchDeliveredResult> => {
  const result = await supabase.rpc('mark_service_order_delivered', {
    p_order_id: orderId,
    p_actual_delivery_date: actualDeliveryDate || undefined,
  });

  if (result.error) throw result.error;

  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!row) throw new Error('Delivery update returned no data.');

  const payload = row as Record<string, unknown>;
  return {
    orderBatchId: String(payload.order_batch_id ?? ''),
    batchStatus: String(payload.batch_status ?? ''),
    paymentStatus: String(payload.payment_status ?? ''),
    deliveredAt: payload.delivered_at ? String(payload.delivered_at) : null,
    deliveredByEmployeeId: payload.delivered_by_employee_id ? String(payload.delivered_by_employee_id) : null,
    deliveredOrderCount: asNumber(payload.delivered_order_count),
    totalPieces: asNumber(payload.total_pieces),
  };
};

export const fetchInProcessBranches = async (): Promise<BranchFilterOption[]> => {
  const result = await supabase.rpc('shopkeeper_transfer_branches');

  if (result.error) throw result.error;

  return ((result.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ''),
    branchCode: String(row.branch_code ?? ''),
    branchName: String(row.branch_name ?? ''),
  }));
};

export const fetchActiveBranchTransferBatchIds = async (batchIds: string[]): Promise<Set<string>> => {
  const ids = Array.from(new Set(batchIds.filter(Boolean)));
  if (ids.length === 0) return new Set();
  const result = await supabase
    .from('order_handovers')
    .select('order_batch_id')
    .in('order_batch_id', ids)
    .in('transfer_status', ['requested', 'awaiting_dispatch', 'in_transit']);
  if (result.error) throw result.error;
  return new Set(((result.data ?? []) as Array<Record<string, unknown>>).map((row) => String(row.order_batch_id ?? '')).filter(Boolean));
};

export const fetchIncomingBranchTransferCount = async (branchId: string): Promise<number> => {
  if (!branchId) return 0;
  const result = await supabase
    .from('order_handovers')
    .select('id', { count: 'exact', head: true })
    .eq('to_branch_id', branchId)
    .in('transfer_status', ['requested', 'awaiting_dispatch', 'in_transit']);
  if (result.error) throw result.error;
  return result.count ?? 0;
};

type BranchTransferResult = {
  id: string;
  order_batch_id: string;
  order_id: string | null;
  from_branch_id: string | null;
  to_branch_id: string | null;
  transfer_status: string | null;
  transfer_type: string | null;
  requested_at: string | null;
  approved_at: string | null;
  handed_over_at: string | null;
  acknowledged_at: string | null;
  cancelled_at: string | null;
  transfer_reason: string | null;
};

const normalizeBranchTransferResult = (value: unknown): BranchTransferResult => {
  const row = (Array.isArray(value) ? value[0] : value) as Record<string, unknown> | null;
  if (!row) throw new Error('Branch transfer RPC returned no data.');
  return {
    id: String(row.id ?? ''),
    order_batch_id: String(row.order_batch_id ?? ''),
    order_id: row.order_id ? String(row.order_id) : null,
    from_branch_id: row.from_branch_id ? String(row.from_branch_id) : null,
    to_branch_id: row.to_branch_id ? String(row.to_branch_id) : null,
    transfer_status: row.transfer_status ? String(row.transfer_status) : null,
    transfer_type: row.transfer_type ? String(row.transfer_type) : null,
    requested_at: row.requested_at ? String(row.requested_at) : null,
    approved_at: row.approved_at ? String(row.approved_at) : null,
    handed_over_at: row.handed_over_at ? String(row.handed_over_at) : null,
    acknowledged_at: row.acknowledged_at ? String(row.acknowledged_at) : null,
    cancelled_at: row.cancelled_at ? String(row.cancelled_at) : null,
    transfer_reason: row.transfer_reason ? String(row.transfer_reason) : null,
  };
};

export const requestBranchTransfer = async (input: { orderBatchId: string; toBranchId: string; transferType?: string; transferReason?: string | null }) => {
  const result = await supabase.rpc('branch_transfer_request', {
    p_order_batch_id: input.orderBatchId,
    p_to_branch_id: input.toBranchId,
    p_transfer_type: input.transferType ?? 'processing',
    p_transfer_reason: input.transferReason ?? null,
    p_order_id: null,
  });
  if (result.error) throw result.error;
  return normalizeBranchTransferResult(result.data);
};

export const approveBranchTransfer = async (handoverId: string) => {
  const result = await supabase.rpc('branch_transfer_approve', { p_order_handover_id: handoverId });
  if (result.error) throw result.error;
  return normalizeBranchTransferResult(result.data);
};

export const dispatchBranchTransfer = async (handoverId: string, garmentCount?: number | null, notes?: string | null) => {
  const result = await supabase.rpc('branch_transfer_mark_sent', { p_order_handover_id: handoverId, p_garment_count: garmentCount ?? null, p_notes: notes ?? null });
  if (result.error) throw result.error;
  return normalizeBranchTransferResult(result.data);
};

export const receiveBranchTransfer = async (handoverId: string, receivedCount?: number | null) => {
  const result = await supabase.rpc('branch_transfer_receive', { p_order_handover_id: handoverId, p_received_count: receivedCount ?? null });
  if (result.error) throw result.error;
  return normalizeBranchTransferResult(result.data);
};

export const cancelBranchTransfer = async (handoverId: string) => {
  const result = await supabase.rpc('branch_transfer_cancel', { p_order_handover_id: handoverId });
  if (result.error) throw result.error;
  return normalizeBranchTransferResult(result.data);
};

export const changeBranchTransferDestination = async (handoverId: string, toBranchId: string) => {
  const result = await supabase.rpc('branch_transfer_change_destination', {
    p_order_handover_id: handoverId,
    p_to_branch_id: toBranchId,
  });
  if (result.error) throw result.error;
  return normalizeBranchTransferResult(result.data);
};

export const fetchInProcessServices = async (): Promise<ServiceOption[]> => {
  const result = await supabase.rpc('shopkeeper_active_services', { p_branch_id: null });
  if (result.error) throw result.error;
  return (result.data ?? []) as ServiceOption[];
};
