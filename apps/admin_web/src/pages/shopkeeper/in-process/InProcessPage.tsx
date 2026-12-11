import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import { Alert, Box, Button, Dialog, DialogContent, Snackbar, Stack, Typography } from '@mui/material';

import AddRoundedIcon from '@mui/icons-material/AddRounded';

import { BRANCH_TRANSFER_REFRESH_EVENT, fetchActiveBranchTransferBatchIds, fetchInProcessBatches, fetchInProcessBranches, fetchInProcessServices, fetchOperationsOrderBatchForEdit, fetchOrderBatchForEdit } from './inProcessService';

import { markServiceOrderReady } from '../../../services/orderService';

import { fetchBranches as fetchOperationsBranches, fetchOperationsInProcessOrdersV2, searchOperationsGlobalOrders } from '../../../services/operationsService';

import type { OperationsInProcessOrderItemRow, OperationsInProcessOrderRow } from '../../../services/operationsService';

import InProcessToolbar from './InProcessToolbar';

import InProcessAdvancedSearch from './InProcessAdvancedSearch';

import InProcessTable from './InProcessTable';

import InProcessDetailsDrawer from './InProcessDetailsDrawer';

import ReceiptPreviewDialog from './ReceiptPreviewDialog';
import DeliverOrderDialog from './DeliverOrderDialog';

import type { BranchFilterOption, InProcessBatch, InProcessFilters, InProcessService } from './inProcessTypes';

import type { ServiceOption } from '../../../types/order';

import { PaymentWorkflowDialog } from '../payment/PaymentWorkflowDialog';

import type { ConfirmedOrderBatchResult, PaymentStatus } from '../payment/paymentTypes';

import { buildWhatsAppReceiptMessage, buildWhatsAppUrl } from '../payment/whatsappShare';
import { WhatsAppRecipientDialog } from '../payment/WhatsAppRecipientDialog';

import { ensureCustomerReceiptLink, ensureCustomerServiceReceiptLink, fetchBranchPhoneById, fetchCustomerReceiptByToken } from '../payment/customerReceiptService';

import TagGarmentsDialog from '../tagging/TagGarmentsDialog';

import { shopkeeperDebugEnabled } from '../shopkeeperDebug';

import { useAuth } from '../../../auth/AuthProvider';

import BranchTransferDialog from './BranchTransferDialog';

import OperationsDailyOrdersPanel from '../../operations/components/OperationsDailyOrdersPanel';

import { formatDate } from './formatters';
import { indiaDeliveryDay, resolveExpectedDelivery } from './expectedDelivery';

const REFRESH_TOKEN_KEY = 'shopkeeper:in-process-refresh-token';

const normalizeDateFilterValue = (value: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return value;
  return `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
};

const baseInitialFilters: InProcessFilters = {

  search: '',

  dateFrom: '',

  dateTo: '',

  stage: '',

  serviceId: '',

  paymentStatus: '',

  deliveryType: '',

  branchId: '',

  sortBy: 'placed',

  sortDirection: 'desc',

  page: 1,

  pageSize: 30,

};

type InProcessPageProps = {

  title?: string;

  subtitle?: string;

  presetStage?: string;

  includeHistoricalByDefault?: boolean;

  scope?: 'shopkeeper' | 'operations';

};

const buildInitialFilters = (presetStage = ''): InProcessFilters => ({

  ...baseInitialFilters,

  stage: presetStage,

});

const getInProcessRowKey = (batch: InProcessBatch) =>
  `${batch.isHistorical ? 'historical' : 'operational'}:${batch.historicalOrderId ?? batch.orderBatchId}:${batch.operationalOrderId ?? batch.orderIds[0] ?? 'batch'}`;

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

const resolveBatchWhatsAppOrderStatus = (batch: InProcessBatch) => {

  const serviceOrders = batch.serviceOrders.length > 0 ? batch.serviceOrders : batch.services;

  const selectedOrder = batch.operationalOrderId

    ? serviceOrders.find((order) => order.orderId === batch.operationalOrderId)

    : null;

  return resolveWhatsAppOrderStatus(selectedOrder ? [selectedOrder] : serviceOrders);

};

const trimToNull = (value: string | null | undefined) => {

  const trimmed = value?.trim() ?? '';

  return trimmed ? trimmed : null;

};

const toNumber = (value: unknown) => {

  const next = Number(value ?? 0);

  return Number.isFinite(next) ? next : 0;

};

const mapOperationsItems = (items: OperationsInProcessOrderItemRow[] | null | undefined) =>

  (Array.isArray(items) ? items : []).map((item) => ({

    itemId: String(item.itemId ?? ''),

    garmentItemId: item.garmentItemId ? String(item.garmentItemId) : null,

    serviceId: item.serviceId ? String(item.serviceId) : null,

    customItemName: item.customItemName ? String(item.customItemName) : null,

    garmentName: String(item.garmentName ?? 'Item'),

    quantity: toNumber(item.quantity),

    unitPrice: toNumber(item.unitPrice),

    amount: toNumber(item.amount),

    stainCount: toNumber(item.stainCount),

    notes: item.notes ? String(item.notes) : null,

    isCustomItem: Boolean(item.isCustomItem),

    priceSource: item.priceSource ? String(item.priceSource) : null,

    baseUnitPrice: toNumber(item.baseUnitPrice),

    finalUnitPrice: toNumber(item.finalUnitPrice),

  }));

const mapOperationsInProcessRow = (row: OperationsInProcessOrderRow): InProcessBatch => {

  const hasUnallocatedBatchPayment = row.payment_allocation_status === 'unallocated_batch_payment';

  const service = {

    orderId: row.order_id,

    orderNumber: row.order_number,

    serviceId: row.service_id,

    serviceCode: row.service_code,

    serviceName: row.service_name ?? 'Service',

    currentStage: row.current_stage,

    status: row.order_status,

    pieceCount: toNumber(row.total_pieces),

    subtotal: toNumber(row.service_total),

    priority: row.priority,

    expectedDeliveryAt: row.expected_delivery_at,

    expectedDeliveryTime: row.expected_delivery_time,

    items: mapOperationsItems(row.items),

  };

  return {

    orderBatchId: row.order_batch_id,

    operationalOrderId: row.order_id,

    operationalOrderNumber: row.order_number,

    isServiceOrderRow: true,

    isExpress: Boolean(row.is_express),

    placedAt: row.placed_at ?? '',

    orderDate: row.order_date ?? row.placed_at ?? '',

    bagCount: 1,

    createdByEmployeeName: null,

    createdByEmployeeCode: null,

    createdByEmployeeRole: null,

    editCount: 0,

    lastEditedAt: null,

    lastEditedByName: null,

    lastEditedByCode: null,

    lastEditedByRole: null,

    customerName: row.customer_name,

    customerMobile: row.customer_mobile ?? '',

    customerAddress: row.customer_address ?? '',

    branchId: row.branch_id,

    branchName: row.branch_name,

    originBranchId: row.origin_branch_id,

    currentLocationBranchId: row.current_location_branch_id,

    currentLocationBranchName: row.current_location_branch_name,

    transferStatus: row.transfer_status,

    deliveryType: row.delivery_type ?? '',

    expectedDeliveryAt: row.expected_delivery_at,

    expectedDeliveryTime: row.expected_delivery_time,

    notes: row.notes,

    overallStage: row.current_stage_name ?? row.current_stage ?? row.order_status ?? 'In Process',

    batchStatus: row.batch_status ?? '',

    paymentStatus: row.payment_status ?? 'unpaid',

    paymentUnavailable: hasUnallocatedBatchPayment,

    totalPaid: toNumber(row.total_paid),

    balanceAmount: toNumber(row.balance_amount),

    grandTotal: toNumber(row.service_total),

    batchTotalPaid: toNumber(row.total_paid),

    batchBalanceAmount: toNumber(row.balance_amount),

    batchGrandTotal: toNumber(row.service_total),

    totalPieces: toNumber(row.total_pieces),

    orderIds: row.order_number ? [row.order_number] : [],

    services: [service],

    serviceOrders: [service],

  };

};

const serviceMatchesOperationsFallback = (service: InProcessService, filters: InProcessFilters) => {

  if (filters.stage) {

    const stage = filters.stage.trim().toLowerCase();

    const serviceStage = normalizeOperationalValue(service.currentStage);

    const serviceStatus = normalizeOperationalValue(service.status);

    if (serviceStage !== stage && serviceStatus !== stage) return false;

  }

  if (filters.serviceId && service.serviceId !== filters.serviceId) return false;

  const serviceStage = normalizeOperationalValue(service.currentStage);

  const serviceStatus = normalizeOperationalValue(service.status);

  return serviceStage !== 'cancelled' && serviceStatus !== 'cancelled' && serviceStage !== 'delivered' && serviceStatus !== 'delivered';

};

const batchMatchesOperationsFallback = (batch: InProcessBatch, filters: InProcessFilters) => {

  const batchStatus = normalizeOperationalValue(batch.batchStatus);

  const batchStage = normalizeOperationalValue(batch.overallStage);

  if (batchStatus === 'cancelled' || batchStatus === 'delivered' || batchStage === 'cancelled' || batchStage === 'delivered') return false;

  if (!filters.branchId) return true;

  return batch.currentLocationBranchId === filters.branchId || batch.branchId === filters.branchId;

};

const fallbackSearchValues = (batch: InProcessBatch, searchValues: string[]) => [

  batch.orderBatchId,

  batch.customerName,

  batch.customerMobile,

  ...batch.orderIds,

  ...batch.serviceOrders.map((service) => service.orderNumber),

  ...searchValues,

].map((value) => value.trim().toLowerCase()).filter(Boolean);

const compareOperationsInProcessBatches = (left: InProcessBatch, right: InProcessBatch) => {

  if (left.isExpress !== right.isExpress) return left.isExpress ? -1 : 1;

  const leftTime = new Date(left.placedAt || left.orderDate || 0).getTime();

  const rightTime = new Date(right.placedAt || right.orderDate || 0).getTime();

  const safeLeftTime = Number.isFinite(leftTime) ? leftTime : 0;

  const safeRightTime = Number.isFinite(rightTime) ? rightTime : 0;

  if (safeLeftTime !== safeRightTime) return safeRightTime - safeLeftTime;

  return (right.operationalOrderId ?? right.orderBatchId).localeCompare(left.operationalOrderId ?? left.orderBatchId);

};

const toOperationsFallbackRows = (batch: InProcessBatch, filters: InProcessFilters): InProcessBatch[] => {

  if (!batchMatchesOperationsFallback(batch, filters)) return [];

  const services = batch.serviceOrders.length > 0 ? batch.serviceOrders : batch.services;

  const servicePaidTotal = services.reduce((sum, service) => sum + toNumber(service.paidAmount), 0);

  const hasUnallocatedBatchPayment = services.length > 1 && batch.totalPaid > servicePaidTotal + 0.005;

  return services

    .filter((service) => serviceMatchesOperationsFallback(service, filters))

    .map((service) => ({

      ...batch,

      operationalOrderId: service.orderId,

      operationalOrderNumber: service.orderNumber,

      isServiceOrderRow: true,

      isGlobalSearch: true,

      expectedDeliveryAt: service.expectedDeliveryAt ?? batch.expectedDeliveryAt,

      expectedDeliveryTime: service.expectedDeliveryTime ?? batch.expectedDeliveryTime,

      overallStage: service.currentStage ?? service.status ?? batch.overallStage,

      grandTotal: service.subtotal,

      balanceAmount: hasUnallocatedBatchPayment ? batch.batchBalanceAmount ?? batch.balanceAmount : service.balanceAmount ?? batch.balanceAmount,

      paymentStatus: hasUnallocatedBatchPayment

        ? 'allocation_unknown'

        : service.balanceAmount === undefined

        ? batch.paymentStatus

        : service.balanceAmount <= 0

        ? 'paid'

        : service.paidAmount && service.paidAmount > 0

        ? 'partially_paid'

        : 'unpaid',

      paymentUnavailable: hasUnallocatedBatchPayment || batch.paymentUnavailable,

      totalPaid: hasUnallocatedBatchPayment ? batch.batchTotalPaid ?? batch.totalPaid : service.paidAmount ?? batch.totalPaid,

      batchTotalPaid: batch.batchTotalPaid ?? batch.totalPaid,

      batchBalanceAmount: batch.batchBalanceAmount ?? batch.balanceAmount,

      batchGrandTotal: batch.batchGrandTotal ?? batch.grandTotal,

      totalPieces: service.pieceCount,

      orderIds: service.orderNumber ? [service.orderNumber] : [],

      services: [service],

      serviceOrders: [service],

    }));

};

const fetchOperationsSearchFallbackBatches = async (filters: InProcessFilters): Promise<{ rows: InProcessBatch[]; totalCount: number }> => {

  const search = filters.search.trim();

  if (search.length < 3) return { rows: [], totalCount: 0 };

  const normalizedSearch = search.toLowerCase();

  const fallbackSearchPageSize = 100;

  const searchRows = await searchOperationsGlobalOrders(search, 1, fallbackSearchPageSize);

  const searchValuesByBatchId = searchRows.reduce<Record<string, string[]>>((acc, row) => {

    if (!row.orderBatchId) return acc;

    (acc[row.orderBatchId] ??= []).push(

      row.orderBatchId,

      row.orderId,

      row.orderNumber,

      row.batchNumber ?? '',

      row.customerName,

      row.customerMobile,

      row.customerAlternateMobile ?? '',

    );

    return acc;

  }, {});

  const batchIds = Array.from(new Set(

    searchRows

      .filter((row) => {

        const status = normalizeOperationalValue(row.orderStatus);

        const stage = normalizeOperationalValue(row.currentStage);

        return status !== 'cancelled' && stage !== 'cancelled' && status !== 'delivered' && stage !== 'delivered';

      })

      .map((row) => row.orderBatchId)

      .filter(Boolean),

  ));

  const hydrated = await Promise.all(

    batchIds.map(async (batchId) => {

      try {

        return await fetchOperationsOrderBatchForEdit(batchId);

      } catch (error) {

        console.warn('[operations] Unable to hydrate OM search fallback batch', { batchId, error });

        return null;

      }

    }),

  );

  const expandedRows = hydrated.flatMap((batch) => {

    if (!batch) return [];

    const searchValues = fallbackSearchValues(batch, searchValuesByBatchId[batch.orderBatchId] ?? []);

    if (!searchValues.some((value) => value.includes(normalizedSearch))) return [];

    return toOperationsFallbackRows(batch, filters);

  });

  const sortedRows = expandedRows.sort(compareOperationsInProcessBatches);

  const offset = Math.max(filters.page - 1, 0) * filters.pageSize;

  return {

    rows: sortedRows.slice(offset, offset + filters.pageSize),

    totalCount: sortedRows.length,

  };

};

const fetchOperationsInProcessBatches = async (filters: InProcessFilters): Promise<{ rows: InProcessBatch[]; totalCount: number }> => {

  const orderFilters = {
    branchId: filters.branchId || undefined,
    service: filters.serviceId || undefined,
    stage: filters.stage || undefined,
    search: filters.search || undefined,
  };

  // Always apply Expected Delivery Date locally. The RPC remains responsible
  // for active-order visibility and the other filters; this guarantees that a
  // selected date matches the displayed expected_delivery_at in India time.
  if (filters.dateFrom || filters.dateTo) {
    const fallbackRows: OperationsInProcessOrderRow[] = [];
    const fallbackPageSize = 100;
    for (let page = 0; ; page += 1) {
      const fallback = await fetchOperationsInProcessOrdersV2(orderFilters, page, fallbackPageSize);
      fallbackRows.push(...fallback.rows);
      if (fallbackRows.length >= fallback.totalCount || fallback.rows.length < fallbackPageSize) break;
    }

    const from = normalizeDateFilterValue(filters.dateFrom || filters.dateTo);
    const to = normalizeDateFilterValue(filters.dateTo || filters.dateFrom);
    const filteredRows = fallbackRows.filter((row) => {
      const expected = resolveExpectedDelivery(row.expected_delivery_at, row.placed_at ?? row.order_date);
      if (!expected) return false;
      const expectedDate = indiaDeliveryDay(expected);
      return expectedDate >= from && expectedDate <= to;
    });

    const offset = Math.max(filters.page - 1, 0) * filters.pageSize;
    return {
      rows: filteredRows.slice(offset, offset + filters.pageSize).map(mapOperationsInProcessRow),
      totalCount: filteredRows.length,
    };
  }

  const result = await fetchOperationsInProcessOrdersV2(orderFilters, filters.page - 1, filters.pageSize);

  if (result.rows.length === 0 && filters.search.trim().length >= 3) {

    return fetchOperationsSearchFallbackBatches(filters);

  }

  return {

    rows: result.rows.map(mapOperationsInProcessRow),

    totalCount: result.totalCount,

  };

};

export default function InProcessPage({

  title = 'In Process',

  subtitle = 'All customer orders that are not yet delivered',

  presetStage = '',

  includeHistoricalByDefault = false,

  scope = 'shopkeeper',

}: InProcessPageProps) {

  const navigate = useNavigate();

  const { employee } = useAuth();

  const routeDefaultsRef = useRef({ presetStage, includeHistoricalByDefault });
  const loadGenerationRef = useRef(0);

  const [filters, setFilters] = useState<InProcessFilters>(() => buildInitialFilters(presetStage));

  const [rows, setRows] = useState<InProcessBatch[]>([]);

  const [totalCount, setTotalCount] = useState(0);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  const [refreshKey, setRefreshKey] = useState(0);

  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);

  const [paymentBatch, setPaymentBatch] = useState<InProcessBatch | null>(null);

  const [receiptBatch, setReceiptBatch] = useState<InProcessBatch | null>(null);
  const [whatsAppBatch, setWhatsAppBatch] = useState<InProcessBatch | null>(null);

  const [tagBatch, setTagBatch] = useState<InProcessBatch | null>(null);

  const [deliveryBatch, setDeliveryBatch] = useState<InProcessBatch | null>(null);

  const [transferBatch, setTransferBatch] = useState<InProcessBatch | null>(null);

  const [transferBranches, setTransferBranches] = useState<import('./inProcessTypes').BranchFilterOption[]>([]);

  const [transferBranchesLoading, setTransferBranchesLoading] = useState(false);

  const [transferBranchesError, setTransferBranchesError] = useState('');

  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);

  const [filterServices, setFilterServices] = useState<ServiceOption[]>([]);

  const [filterBranches, setFilterBranches] = useState<BranchFilterOption[]>([]);

  const [filterMetadataLoading, setFilterMetadataLoading] = useState(false);

  const [filterMetadataLoaded, setFilterMetadataLoaded] = useState(false);

  const [includeHistoricalResults, setIncludeHistoricalResults] = useState(includeHistoricalByDefault);

  const [activeTransferBatchIds, setActiveTransferBatchIds] = useState<Set<string>>(new Set());

  const [transferEligibilityReady, setTransferEligibilityReady] = useState(false);

  const [snack, setSnack] = useState('');

  const [readyingOrderId, setReadyingOrderId] = useState<string | null>(null);

  const selectedBatch = useMemo(

    () => rows.find((batch) => getInProcessRowKey(batch) === selectedRowKey) ?? null,

    [rows, selectedRowKey],

  );

  const canViewMultipleBranches = useMemo(

    () => ['owner', 'admin', 'operations_manager'].includes(employee?.role ?? ''),

    [employee?.role],

  );

  const isOperationsScope = scope === 'operations';

  const newOrderPath = isOperationsScope ? '/operations/orders/new' : '/shopkeeper/orders/new';

  const transferPath = isOperationsScope ? '/operations/branch-transfers' : '/shopkeeper/branch-transfers';

  const getEditState = (batch: InProcessBatch) => ({

    editBatch: batch,

    editOrderId: batch.operationalOrderId ?? batch.serviceOrders[0]?.orderId ?? null,

  });

  useEffect(() => {

    const previousDefaults = routeDefaultsRef.current;

    if (

      previousDefaults.presetStage === presetStage &&

      previousDefaults.includeHistoricalByDefault === includeHistoricalByDefault

    ) {

      return;

    }

    routeDefaultsRef.current = { presetStage, includeHistoricalByDefault };

    setFilters(buildInitialFilters(presetStage));

    setIncludeHistoricalResults(includeHistoricalByDefault);

    setRows([]);

    setTotalCount(0);

    setSelectedRowKey(null);

    setPaymentBatch(null);

    setReceiptBatch(null);

    setTagBatch(null);

    setDeliveryBatch(null);

    setTransferBatch(null);

    setAdvancedFiltersOpen(false);

  }, [includeHistoricalByDefault, presetStage]);

  const updateFilters = useCallback((next: Partial<InProcessFilters>) => {

    setFilters((previous) => ({ ...previous, ...next }));

  }, []);

  useEffect(() => {

    let mounted = true;
    const generation = ++loadGenerationRef.current;
    const isCurrentRequest = () => mounted && generation === loadGenerationRef.current;

    setLoading(true);

    setError('');

    const shouldIncludeHistoricalResults = includeHistoricalResults || Boolean(filters.search.trim());

    const dataPromise = isOperationsScope

      ? fetchOperationsInProcessBatches(filters)

      : fetchInProcessBatches(filters, shouldIncludeHistoricalResults);

    dataPromise

      .then(async (result) => {

        if (!isCurrentRequest()) return;

        if (shopkeeperDebugEnabled) {

          console.debug('[SHOPKEEPER DEBUG] PAGE BEFORE SETROWS', {

            rowCount: result.rows.length,

            rows: result.rows.map((row) => ({

              orderBatchId: row.orderBatchId,

              displayOrderNumber: row.orderIds[0] ?? 'Items Pending',

            })),

          });

        }

        if (!isOperationsScope) {
          const globalBatchIds = Array.from(new Set(
            result.rows
              .filter((row) => row.isGlobalSearch && !row.isGlobalSearchHydrated)
              .map((row) => row.orderBatchId)
              .filter(Boolean),
          ));
          const hydratedByBatchId = new Map<string, InProcessBatch>();
          await Promise.all(globalBatchIds.map(async (batchId) => {
            try {
              const hydrated = await fetchOrderBatchForEdit(batchId);
              hydratedByBatchId.set(batchId, { ...hydrated, isGlobalSearch: true, isGlobalSearchHydrated: true });
            } catch (hydrationError) {
              console.warn('[shopkeeper] Global-search action hydration unavailable', { batchId, hydrationError });
            }
          }));
          if (!isCurrentRequest()) return;
          setRows(result.rows.map((row) => {
            const hydrated = hydratedByBatchId.get(row.orderBatchId);
            if (!hydrated) return row;
            const matchingServices = row.operationalOrderId
              ? hydrated.serviceOrders.filter((service) => service.orderId === row.operationalOrderId)
              : [];
            if (matchingServices.length !== 1) return row;
            const [matchedService] = matchingServices;
            return {
              ...hydrated,
              branchId: row.branchId,
              originBranchId: row.originBranchId,
              currentLocationBranchId: row.currentLocationBranchId,
              currentLocationBranchName: row.currentLocationBranchName,
              transferStatus: row.transferStatus,
              actionCapabilities: row.actionCapabilities,
              createdByEmployeeName: row.createdByEmployeeName,
              createdByEmployeeCode: row.createdByEmployeeCode,
              createdByEmployeeRole: row.createdByEmployeeRole,
              isHistorical: row.isHistorical,
              isExactGlobalSearch: row.isExactGlobalSearch,
              operationalOrderId: matchedService.orderId,
              operationalOrderNumber: matchedService.orderNumber,
              actualDeliveryDate: row.actualDeliveryDate ?? matchedService.actualDeliveryDate,
              deliveredAt: row.deliveredAt ?? matchedService.deliveredAt,
              isServiceOrderRow: true,
              services: [matchedService],
              serviceOrders: [matchedService],
              orderIds: [matchedService.orderNumber],
              isGlobalSearch: true,
              isGlobalSearchHydrated: true,
            };
          }));
        } else {
          if (!isCurrentRequest()) return;
          setRows(result.rows);
        }

        if (!isCurrentRequest()) return;
        setTotalCount(result.totalCount);

      })

      .catch((nextError: unknown) => {

        if (!isCurrentRequest()) return;

        setRows([]);

        setTotalCount(0);

        const nextMessage =
          nextError instanceof Error
            ? nextError.message
            : nextError && typeof nextError === 'object' && 'message' in nextError && typeof nextError.message === 'string'
              ? nextError.message
              : 'Unable to load in-process orders.';
        setError(nextMessage);

      })

      .finally(() => {

        if (isCurrentRequest()) setLoading(false);

      });

    return () => {

      mounted = false;
      loadGenerationRef.current += 1;

    };

  }, [filters, includeHistoricalResults, isOperationsScope, refreshKey]);

  useEffect(() => {

    if (employee?.role !== 'shopkeeper') return;

    setTransferBranchesLoading(true);

    setTransferBranchesError('');

    void fetchInProcessBranches()

      .then(setTransferBranches)

      .catch((nextError) => {

        setTransferBranches([]);

        setTransferBranchesError(nextError instanceof Error ? nextError.message : 'Unable to load branches. Please try again.');

      })

      .finally(() => setTransferBranchesLoading(false));

  }, [employee?.role]);

  useEffect(() => {

    if (!advancedFiltersOpen || filterMetadataLoaded) return;

    let mounted = true;

    setFilterMetadataLoading(true);

    setError('');

    Promise.all([

      fetchInProcessServices(),

      canViewMultipleBranches

        ? isOperationsScope

          ? fetchOperationsBranches().then((branches) => branches.map((branch) => ({

              id: String(branch.id ?? ''),

              branchName: String(branch.branch_name ?? 'Branch'),

            })))

          : fetchInProcessBranches()

        : Promise.resolve([]),

    ])

      .then(([nextServices, nextBranches]) => {

        if (!mounted) return;

        setFilterServices(nextServices);

        setFilterBranches(nextBranches);

        setFilterMetadataLoaded(true);

      })

      .catch((nextError: unknown) => {

        if (!mounted) return;

        setError(nextError instanceof Error ? nextError.message : 'Unable to load advanced filters.');

      })

      .finally(() => {

        if (mounted) setFilterMetadataLoading(false);

      });

    return () => {

      mounted = false;

    };

  }, [advancedFiltersOpen, canViewMultipleBranches, filterMetadataLoaded, isOperationsScope]);

  useEffect(() => {

    if (employee?.role !== 'shopkeeper' || presetStage === 'delivered' || rows.length === 0) {

      setActiveTransferBatchIds(new Set());

      setTransferEligibilityReady(employee?.role !== 'shopkeeper' || presetStage === 'delivered' || rows.length === 0);

      return;

    }

    setTransferEligibilityReady(false);

    void fetchActiveBranchTransferBatchIds(rows.map((row) => row.orderBatchId))

      .then((ids) => { setActiveTransferBatchIds(ids); setTransferEligibilityReady(true); })

      .catch(() => { setActiveTransferBatchIds(new Set(rows.map((row) => row.orderBatchId))); setTransferEligibilityReady(true); });

  }, [employee?.role, presetStage, rows]);

  const canRequestTransfer = (batch: InProcessBatch) => {

    if (isOperationsScope) return Boolean(batch.orderBatchId);

    if (employee?.role !== 'shopkeeper' || !employee.is_active || !employee.branch_id) return false;

    if (!transferEligibilityReady) return false;

    if (activeTransferBatchIds.has(batch.orderBatchId)) return false;

    if (['cancelled', 'completed', 'delivered'].includes(batch.batchStatus.toLowerCase())) return false;

    const currentLocation = batch.currentLocationBranchId ?? batch.originBranchId ?? batch.branchId;

    return currentLocation === employee.branch_id;

  };

  useEffect(() => {

    if (!shopkeeperDebugEnabled) return;

    const counts = rows.reduce<Record<string, number>>((accumulator, row) => {

      const rowKey = getInProcessRowKey(row);

      accumulator[rowKey] = (accumulator[rowKey] ?? 0) + 1;

      return accumulator;

    }, {});

    console.debug('[SHOPKEEPER DEBUG] PAGE STATE', {

      rowCount: rows.length,

      rows: rows.map((row) => ({

        orderBatchId: row.orderBatchId,

        displayOrderNumber: row.orderIds[0] ?? 'Items Pending',

        operationalOrderId: row.operationalOrderId,

      })),

      duplicateBatchCounts: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 1)),

    });

  }, [rows]);

  useEffect(() => {

    const refreshToken = window.sessionStorage.getItem(REFRESH_TOKEN_KEY);

    if (!refreshToken) return;

    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);

    setRefreshKey((value) => value + 1);

  }, []);

  const handleSortChange = (sortBy: InProcessFilters['sortBy']) => {

    setFilters((previous) => ({

      ...previous,

      sortBy,

      sortDirection: previous.sortBy === sortBy && previous.sortDirection === 'desc' ? 'asc' : 'desc',

      page: 1,

    }));

  };

  const hasSearch = Boolean(

    filters.search ||

      filters.dateFrom ||

      filters.dateTo ||

      filters.stage ||

      filters.serviceId ||

      filters.paymentStatus ||

      filters.deliveryType ||

      filters.branchId,

  );

  const toConfirmedBatch = (batch: InProcessBatch): ConfirmedOrderBatchResult => {

    const isServicePayment = Boolean(batch.operationalOrderId);

    const childOrders = isServicePayment

      ? batch.serviceOrders.filter((order) => order.orderId === batch.operationalOrderId)

      : batch.serviceOrders;

    const totalPieces = batch.totalPieces;

    const grandTotal = isServicePayment ? batch.grandTotal : batch.batchGrandTotal ?? batch.grandTotal;

    return {

      orderBatchId: batch.orderBatchId,

      orderBatchNumber: null,

      batch_status: batch.batchStatus,

      confirmed_at: null,

      customer_id: '',

      branch_id: batch.branchId,

      total_operational_orders: childOrders.length,

      total_pieces: totalPieces,

      base_subtotal: grandTotal,

      express_charge_total: 0,

      grand_total: grandTotal,

      child_orders: childOrders.map((order) => ({

        order_id: order.orderId,

        order_number: order.orderNumber,

        service_id: order.serviceId,

        service_code: order.serviceCode,

        service_name: order.serviceName,

        is_express: false,

        total_pieces: order.pieceCount,

        base_subtotal: order.subtotal,

        express_charge_total: 0,

        final_total: order.subtotal,

        current_stage: order.currentStage ?? '',

        status: order.status ?? '',

      })),

    };

  };

  const handleMarkReady = async (orderId: string) => {

    if (readyingOrderId) return;

    setReadyingOrderId(orderId);

    try {

      await markServiceOrderReady(orderId);

      setSnack('Service order marked Ready.');

      setRefreshKey((value) => value + 1);

    } catch (nextError) {

      setError(nextError instanceof Error ? nextError.message : 'Unable to mark service order ready.');

    } finally {

      setReadyingOrderId(null);

    }

  };

  const buildOrderWhatsAppUrl = async (batch: InProcessBatch, mobile: string) => {

    const reference = batch.orderIds[0];

    if (!reference) throw new Error('Order reference is unavailable.');

    const receiptLink = batch.operationalOrderId

      ? await ensureCustomerServiceReceiptLink(batch.operationalOrderId)

      : await ensureCustomerReceiptLink(batch.orderBatchId);

    const customerReceipt = await fetchCustomerReceiptByToken(receiptLink.token);

    if (batch.operationalOrderId && !customerReceipt) {

      throw new Error('Unable to load service receipt details for this order.');

    }

    const receiptDetails = batch.operationalOrderId

      ? {

          branchPhone: customerReceipt!.branchPhone,

          orderReference: customerReceipt!.orderReference || reference,

          totalPieces: customerReceipt!.totalPieces,

          totalAmount: customerReceipt!.grandTotal,

          paidAmount: customerReceipt!.totalPaid,

          pendingAmount: customerReceipt!.balanceAmount,

          paymentStatus: customerReceipt!.paymentStatus,

          services: customerReceipt!.services,

        }

      : {

          branchPhone: customerReceipt?.branchPhone,

          orderReference: customerReceipt?.orderReference || reference,

          totalPieces: customerReceipt?.totalPieces ?? batch.totalPieces,

          totalAmount: customerReceipt?.grandTotal ?? batch.grandTotal,

          paidAmount: customerReceipt?.totalPaid ?? batch.totalPaid,

          pendingAmount: customerReceipt?.balanceAmount ?? batch.balanceAmount,

          paymentStatus: customerReceipt?.paymentStatus ?? batch.paymentStatus,

          services: customerReceipt?.services ?? batch.serviceOrders,

        };

    const branchPhone = trimToNull(receiptDetails.branchPhone) ?? await fetchBranchPhoneById(batch.branchId);

    const message = buildWhatsAppReceiptMessage({

      customerName: batch.customerName,

      customerMobile: mobile,

      orderReference: receiptDetails.orderReference,

      totalPieces: receiptDetails.totalPieces,

      totalAmount: receiptDetails.totalAmount,

      paidAmount: receiptDetails.paidAmount,

      pendingAmount: receiptDetails.pendingAmount,

      paymentStatus: receiptDetails.paymentStatus as PaymentStatus,

      orderStatus: resolveBatchWhatsAppOrderStatus(batch),
      expectedDeliveryAt: customerReceipt?.expectedDeliveryAt ?? batch.expectedDeliveryAt,
      expectedDeliveryTime: customerReceipt?.expectedDeliveryTime ?? batch.expectedDeliveryTime,

      branchName: batch.branchName,

      branchPhone,

      receiptUrl: receiptLink.url,

      services: receiptDetails.services.map((order) => ({

        serviceName: order.serviceName,

        items: (order.items ?? []).map((item) => ({

          garmentName: item.garmentName,

          quantity: item.quantity,

        })),

      })),

    });

    return buildWhatsAppUrl(mobile, message);

  };

  return (

    <Box sx={{ width: '100%', maxWidth: 'none', minWidth: 0, mx: 0, px: 0, py: 1.5, boxSizing: 'border-box', overflowX: 'hidden' }}>

      <Stack

        direction={{ xs: 'column', md: 'row' }}

        sx={{ justifyContent: 'space-between', alignItems: { md: 'center' }, gap: 1.5, mb: 1.5 }}

      >

        <Box>

          <Typography variant="h4" sx={{ fontWeight: 900 }}>

            {title}

          </Typography>

          <Typography color="text.secondary">{subtitle}</Typography>

        </Box>

        <Button variant="contained" size="medium" startIcon={<AddRoundedIcon />} onClick={() => navigate(newOrderPath)} sx={{ minWidth: 132 }}>

          New Order

        </Button>

      </Stack>

      <Stack spacing={1.25}>

        <InProcessToolbar

          filters={filters}

          onFiltersChange={updateFilters}

          onAdvancedSearch={() => setAdvancedFiltersOpen(true)}

          onRefresh={() => setRefreshKey((value) => value + 1)}

          loading={loading}

        />

        {isOperationsScope ? (
          <OperationsDailyOrdersPanel
            onResetList={() => {
              setFilters(buildInitialFilters(presetStage));
              setIncludeHistoricalResults(includeHistoricalByDefault);
              setSelectedRowKey(null);
              setAdvancedFiltersOpen(false);
            }}
          />

        ) : null}

        {error && (

          <Alert severity="error" action={<Button onClick={() => setRefreshKey((value) => value + 1)}>Retry</Button>}>

            {error}

          </Alert>

        )}

        <InProcessTable

          rows={rows}

          loading={loading}

          totalCount={totalCount}

          filters={filters}

          onPageChange={(page) => updateFilters({ page })}

          onPageSizeChange={(pageSize) => updateFilters({ pageSize, page: 1 })}

          onSortChange={handleSortChange}

          onViewDetails={(batch) => setSelectedRowKey(getInProcessRowKey(batch))}

          onTagGarments={setTagBatch}

          onEditOrder={(batch) => navigate(`${isOperationsScope ? '/operations' : '/shopkeeper'}/orders/${batch.orderBatchId}/edit`, { state: getEditState(batch) })}

          onRecordPayment={setPaymentBatch}

          onPrintReceipt={setReceiptBatch}

          onMarkReady={(orderId) => void handleMarkReady(orderId)}

          onWhatsAppOrder={setWhatsAppBatch}

          onMarkDelivered={(batch) => {
            setDeliveryBatch(batch);
          }}

          canRequestTransfer={canRequestTransfer}

          currentRole={employee?.role ?? null}

          onRequestTransfer={(batch) => {

            if (isOperationsScope) {

              navigate(transferPath);

              return;

            }

            setTransferBatch(batch);

          }}

          hasSearch={hasSearch}

        />

      </Stack>

      <InProcessDetailsDrawer

        batch={selectedBatch}

        open={Boolean(selectedBatch)}

        onClose={() => setSelectedRowKey(null)}

        paymentSummaryOrderId={

          selectedBatch?.paymentUnavailable

            ? null

            : selectedBatch?.isGlobalSearch || selectedBatch?.isServiceOrderRow

            ? selectedBatch.operationalOrderId ?? null

            : null

        }

      />

      <Dialog open={advancedFiltersOpen} onClose={() => setAdvancedFiltersOpen(false)} fullWidth maxWidth="lg">

        <DialogContent sx={{ p: 1.5 }}>

          <InProcessAdvancedSearch

            filters={filters}

            services={filterServices}

            branches={filterBranches}

            showBranchFilter={canViewMultipleBranches}

            mode={isOperationsScope ? 'operations' : 'shopkeeper'}

            onSearch={(nextFilters) => {

              setIncludeHistoricalResults(true);

              setFilters(nextFilters);

              setAdvancedFiltersOpen(false);

            }}

            onClear={() => {

              setIncludeHistoricalResults(includeHistoricalByDefault);

              setFilters(buildInitialFilters(presetStage));

              setAdvancedFiltersOpen(false);

            }}

            onClose={() => setAdvancedFiltersOpen(false)}

            loading={loading || filterMetadataLoading}

          />

        </DialogContent>

      </Dialog>

      <PaymentWorkflowDialog

        open={Boolean(paymentBatch)}

        confirmedBatch={paymentBatch ? toConfirmedBatch(paymentBatch) : null}

        customerName={paymentBatch?.customerName ?? 'Customer'}

        customerMobile={paymentBatch?.customerMobile ?? ''}

        branchName={paymentBatch?.branchName ?? ''}

        branchId={paymentBatch?.branchId ?? null}

        orderDate={paymentBatch?.orderDate || paymentBatch?.placedAt || ''}

        serviceOrderId={paymentBatch?.operationalOrderId ?? null}

        onFinish={() => {

          setPaymentBatch(null);

          setRefreshKey((value) => value + 1);

        }}

      />

      {whatsAppBatch && (
        <WhatsAppRecipientDialog
          batchId={whatsAppBatch.orderBatchId}
          contactMobile={whatsAppBatch.customerMobile}
          buildUrl={(mobile) => buildOrderWhatsAppUrl(whatsAppBatch, mobile)}
          onClose={() => setWhatsAppBatch(null)}
          onOpened={() => setSnack('WhatsApp opened in a new tab.')}
        />
      )}

      <ReceiptPreviewDialog

        batch={receiptBatch}

        open={Boolean(receiptBatch)}

        onClose={() => setReceiptBatch(null)}

      />

      <TagGarmentsDialog

        batch={tagBatch}

        open={Boolean(tagBatch)}

        onClose={() => setTagBatch(null)}

      />

      <BranchTransferDialog

        open={Boolean(transferBatch)}

        batch={transferBatch}

        branches={transferBranches}

        currentBranchId={employee?.branch_id}

        branchesLoading={transferBranchesLoading}

        branchesError={transferBranchesError}

        onClose={() => setTransferBatch(null)}

        onSuccess={(message) => {

          setSnack(message);

          setRefreshKey((value) => value + 1);

          window.dispatchEvent(new Event(BRANCH_TRANSFER_REFRESH_EVENT));

        }}

      />

      <DeliverOrderDialog
        open={Boolean(deliveryBatch)}
        batch={deliveryBatch}
        onClose={() => setDeliveryBatch(null)}
        onDelivered={({ deliveryDate, mode, deliveryPersonName }) => {
          setDeliveryBatch(null);
          setSnack(
            mode === 'delivery_person' && deliveryPersonName
              ? `Order handed over to ${deliveryPersonName} on ${formatDate(deliveryDate)}.`
              : `Order delivered on ${formatDate(deliveryDate)}.`,
          );
          setRefreshKey((value) => value + 1);
        }}
      />

      <Snackbar open={Boolean(snack)} autoHideDuration={5000} onClose={() => setSnack('')} message={snack} action={<Button color="inherit" size="small" onClick={() => navigate(transferPath)}>View Transfers</Button>} />

    </Box>

  );

}
