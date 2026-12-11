import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { supabase } from '../../lib/supabase';
import {
  fetchActiveOrders,
  fetchOperationsQueueOrders,
  fetchOperationsDashboardPreviewRows,
  fetchOperationsDashboardSnapshot,
  fetchBranches,
  fetchGarmentAlerts,
  fetchSortingTaggingDashboard,
  fetchStageSummary,
  fetchStaffWorkload,
} from '../../services/operationsService';
import { fetchActiveServices } from '../../services/orderService';
import type {
  ActiveOrder,
  GarmentAlert,
  SortingTaggingQueueItem,
  StageSummary,
  StaffWorkload,
} from '../../types/operations';
import type { ServiceOption } from '../../types/order';
import type { OperationsBranchOption } from './operationsDashboardTypes';
import {
  hasMeaningfulHumanChange,
  isCreationFinalizationRow,
} from '../shopkeeper/orderEditHistoryUtils';

type OperationsDashboardData = {
  orders: ActiveOrder[];
  totalCount: number;
  summary: { received: number; inProcess: number; waitingWashing: number; waitingIroning: number; ready: number; delayed: number; requestedTransfer: number; total: number } | null;
  stages: StageSummary[];
  alerts: GarmentAlert[];
  staff: StaffWorkload[];
  queue: SortingTaggingQueueItem[];
  branches: OperationsBranchOption[];
  services: ServiceOption[];
  loading: boolean;
  branchesLoading: boolean;
  branchesError: string | null;
  servicesLoading: boolean;
  servicesError: string | null;
  error: string | null;
  alertsError: string | null;
  lastUpdatedAt: string | null;
  refetch: () => Promise<void>;
};

const nowIso = () => new Date().toISOString();

const errorMessage = (value: unknown, fallback: string) =>
  value instanceof Error ? value.message : fallback;

const isPermanentAccessError = (message: string) =>
  /permission denied|not authorized|forbidden|401|403/i.test(message);

// Queue routes mount separate hook instances. Keep the small queue slices and
// in-flight requests at module scope so navigation does not refetch/reblank.
const queueCache = new Map<string, ActiveOrder[]>();
const queueTotalCountCache = new Map<string, number>();
const queueRequests = new Map<string, Promise<{ rows: ActiveOrder[]; totalCount: number }>>();
let branchesCache: OperationsBranchOption[] | null = null;
let branchesRequest: Promise<OperationsBranchOption[]> | null = null;
let servicesCache: ServiceOption[] | null = null;
let servicesRequest: Promise<ServiceOption[]> | null = null;
let stageSummaryCache: StageSummary[] | null = null;
let stageSummaryRequest: Promise<StageSummary[]> | null = null;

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

const fetchCachedStageSummary = async () => {
  if (stageSummaryCache) return stageSummaryCache;
  if (!stageSummaryRequest) {
    stageSummaryRequest = Promise.resolve(fetchStageSummary()).then((rows) => {
      stageSummaryCache = rows;
      return rows;
    });
  }

  try {
    return await stageSummaryRequest;
  } finally {
    stageSummaryRequest = null;
  }
};

type DashboardLoadOptions = {
  mode?: 'full' | 'dashboard' | 'queue';
  filters?: { dateScope?: 'today' | 'all'; search?: string; service?: string; stage?: string; priority?: string };
  queueKey?: string;
  page?: number;
  pageSize?: number;
};

export function useOperationsDashboardData(branchId?: string, enabled = true, options?: DashboardLoadOptions): OperationsDashboardData {
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<OperationsDashboardData['summary']>(null);
  const [stages, setStages] = useState<StageSummary[]>([]);
  const [alerts, setAlerts] = useState<GarmentAlert[]>([]);
  const [staff, setStaff] = useState<StaffWorkload[]>([]);
  const [queue, setQueue] = useState<SortingTaggingQueueItem[]>([]);
  const [branches, setBranches] = useState<OperationsBranchOption[]>([]);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState<string | null>(null);
  const [servicesError, setServicesError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const blockedAccessRef = useRef(false);

  const resetData = useCallback(() => {
    setOrders([]);
    setTotalCount(0);
    setSummary(null);
    setStages([]);
    setAlerts([]);
    setStaff([]);
    setQueue([]);
    setBranches([]);
    setServices([]);
    setError(null);
    setAlertsError(null);
    setBranchesError(null);
    setServicesError(null);
    setLastUpdatedAt(null);
  }, []);

  const loadBranches = useCallback(async () => {
    if (!enabled || blockedAccessRef.current) return;

    setBranchesLoading(true);
    setBranchesError(null);
    try {
      if (branchesCache) {
        setBranches(branchesCache);
        return;
      }
      if (!branchesRequest) {
        branchesRequest = (async () => {
          const rows = await fetchBranches();
          branchesCache = rows;
          return rows;
        })();
      }
      const rows = await branchesRequest;
      setBranches(rows);
    } catch (branchLoadError) {
      const message = errorMessage(branchLoadError, 'Unable to load operations branches.');
      setBranches([]);
      setBranchesError(message);
      if (isPermanentAccessError(message)) {
        blockedAccessRef.current = true;
      }
    } finally {
      setBranchesLoading(false);
      branchesRequest = null;
    }
  }, [enabled]);

  const loadServices = useCallback(async () => {
    if (!enabled || blockedAccessRef.current) return;

    setServicesLoading(true);
    setServicesError(null);
    try {
      if (servicesCache) {
        setServices(servicesCache);
        return;
      }
      if (!servicesRequest) {
        servicesRequest = (async () => {
          const rows = await fetchActiveServices();
          servicesCache = rows;
          return rows;
        })();
      }
      const rows = await servicesRequest;
      setServices(rows);
    } catch (serviceLoadError) {
      const message = errorMessage(serviceLoadError, 'Unable to load operations services.');
      setServices([]);
      setServicesError(message);
    } finally {
      setServicesLoading(false);
      servicesRequest = null;
    }
  }, [enabled]);

  const loadData = useCallback(async () => {
    if (!enabled || blockedAccessRef.current) return;

    setLoading(true);
    setError(null);
    setAlertsError(null);

    if (options?.mode === 'dashboard') {
      const scope = {
        branchId,
        dateScope: options.filters?.dateScope ?? 'all',
        service: options.filters?.service || undefined,
        stage: options.filters?.stage || undefined,
        priority: options.filters?.priority || undefined,
        search: options.filters?.search || undefined,
      };
      const [snapshotResult, previewResult] = await Promise.allSettled([
        fetchOperationsDashboardSnapshot(scope),
        fetchOperationsDashboardPreviewRows(scope),
      ]);
      if (snapshotResult.status === 'fulfilled') {
        setSummary(snapshotResult.value.summary);
        setStages(snapshotResult.value.stages);
      }
      if (previewResult.status === 'fulfilled') {
        setOrders(previewResult.value);
        const previewBatchIds = Array.from(new Set(previewResult.value.map((order) => String(order.order_batch_id ?? '')).filter(Boolean)));
        if (previewBatchIds.length > 0) {
          void fetchEditHistorySummaryByBatchIds(previewBatchIds).then((editSummaries) => {
            setOrders((currentOrders) => currentOrders.map((order) => {
              const edit = editSummaries[String(order.order_batch_id ?? '')];
              return edit ? { ...order, edit_count: edit.editCount, last_edited_at: edit.lastEditedAt, last_edited_by_name: edit.lastEditedByName, last_edited_by_code: edit.lastEditedByCode, last_edited_by_role: edit.lastEditedByRole } : order;
            }));
          }).catch(() => undefined);
        }
      }
      setAlerts([]);
      setStaff([]);
      setQueue([]);
      setError(snapshotResult.status === 'rejected' ? errorMessage(snapshotResult.reason, 'Unable to load operations dashboard.') : previewResult.status === 'rejected' ? errorMessage(previewResult.reason, 'Unable to load operations dashboard previews.') : null);
      setLastUpdatedAt(nowIso());
      setLoading(false);
      return;
    }

    if (options?.mode === 'queue') {
      try {
        const queueKey = options.queueKey ?? 'received';
        const cacheKey = [
          branchId ?? 'all',
          options.filters?.dateScope ?? 'all',
          options.filters?.service ?? '',
          options.filters?.stage ?? '',
          options.filters?.priority ?? '',
          options.filters?.search ?? '',
          queueKey,
          options.page ?? 0,
          options.pageSize ?? 25,
        ].join('|');
        const cachedOrders = queueCache.get(cacheKey);
        if (cachedOrders) {
          setOrders(cachedOrders);
          setTotalCount(queueTotalCountCache.get(cacheKey) ?? cachedOrders.length);
          setLoading(false);
        }
        let request = queueRequests.get(cacheKey);
        if (!request) {
          request = fetchOperationsQueueOrders(
            {
              branchId,
              dateScope: options.filters?.dateScope,
              service: options.filters?.service,
              stage: options.filters?.stage,
              priority: options.filters?.priority,
              search: options.filters?.search,
            },
            queueKey,
            options.page ?? 0,
            options.pageSize ?? 25,
          );
          queueRequests.set(cacheKey, request);
        }
        const [queueResult, queueStagesResult] = await Promise.all([
          request,
          fetchCachedStageSummary().catch((stageError: unknown) => {
            setError(errorMessage(stageError, 'Unable to load operations stage summary.'));
            return [] as StageSummary[];
          }),
        ]);
        queueRequests.delete(cacheKey);
        queueCache.set(cacheKey, queueResult.rows);
        queueTotalCountCache.set(cacheKey, queueResult.totalCount);
        setOrders(queueResult.rows);
        setTotalCount(queueResult.totalCount);
        setStages(queueStagesResult);
        setAlerts([]);
        setStaff([]);
        setQueue([]);
        setError(null);
        setLastUpdatedAt(nowIso());
      } catch (queueError) {
        setOrders([]);
        setTotalCount(0);
        setError(errorMessage(queueError, 'Unable to load operations orders.'));
      } finally {
        setLoading(false);
      }
      return;
    }

    const [ordersResult, stagesResult, alertsResult, staffResult, queueResult] = await Promise.allSettled([
      fetchActiveOrders(branchId),
      fetchStageSummary(),
      fetchGarmentAlerts(branchId),
      fetchStaffWorkload(branchId),
      fetchSortingTaggingDashboard(branchId),
    ]);

    let fatalError: string | null = null;

    if (ordersResult.status === 'fulfilled') {
      const editSummaries = await fetchEditHistorySummaryByBatchIds(
        ordersResult.value.map((order) => String(order.order_batch_id ?? '')),
      );
      setOrders(
        ordersResult.value.map((order) => {
          const summary = editSummaries[String(order.order_batch_id ?? '')] ?? {
            editCount: 0,
            lastEditedAt: null,
            lastEditedByName: null,
            lastEditedByCode: null,
            lastEditedByRole: null,
          };
          return {
            ...order,
            edit_count: summary.editCount,
            last_edited_at: summary.lastEditedAt,
            last_edited_by_name: summary.lastEditedByName,
            last_edited_by_code: summary.lastEditedByCode,
            last_edited_by_role: summary.lastEditedByRole,
          };
        }),
      );
    } else {
      setOrders([]);
      const message = errorMessage(ordersResult.reason, 'Unable to load operations orders.');
      fatalError = message;
      if (isPermanentAccessError(message)) blockedAccessRef.current = true;
    }

    if (stagesResult.status === 'fulfilled') {
      setStages(stagesResult.value);
    } else {
      setStages([]);
      const message = errorMessage(stagesResult.reason, 'Unable to load operations stage summary.');
      fatalError = fatalError ?? message;
      if (isPermanentAccessError(message)) blockedAccessRef.current = true;
    }

    if (alertsResult.status === 'fulfilled') {
      setAlerts(alertsResult.value);
    } else {
      setAlerts([]);
      const message = errorMessage(alertsResult.reason, 'Some dashboard alerts could not be loaded.');
      setAlertsError(message);
      if (isPermanentAccessError(message)) blockedAccessRef.current = true;
    }

    if (staffResult.status === 'fulfilled') {
      setStaff(staffResult.value);
    } else {
      setStaff([]);
      const message = errorMessage(staffResult.reason, 'Unable to load staff workload.');
      fatalError = fatalError ?? message;
      if (isPermanentAccessError(message)) blockedAccessRef.current = true;
    }

    if (queueResult.status === 'fulfilled') {
      setQueue(queueResult.value);
    } else {
      setQueue([]);
      const message = errorMessage(queueResult.reason, 'Unable to load sorting and tagging queue.');
      fatalError = fatalError ?? message;
      if (isPermanentAccessError(message)) blockedAccessRef.current = true;
    }

    setError(fatalError);
    setLastUpdatedAt(nowIso());
    setLoading(false);
  }, [
    branchId,
    enabled,
    options?.mode,
    options?.filters?.dateScope,
    options?.filters?.service,
    options?.filters?.stage,
    options?.filters?.priority,
    options?.filters?.search,
    options?.queueKey,
    options?.page,
    options?.pageSize,
  ]);

  useEffect(() => {
    if (!enabled) {
      blockedAccessRef.current = false;
      resetData();
      setLoading(false);
      setBranchesLoading(false);
      setServicesLoading(false);
      return;
    }

    void loadBranches();
    void loadServices();
    void loadData();
  }, [enabled, loadBranches, loadServices, loadData, resetData]);

  useEffect(() => {
    if (!enabled || blockedAccessRef.current) return;

    const channel = supabase
      .channel('operations-dashboard-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_batches' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_stage_history' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_assignments' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'garment_alerts' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_handovers' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sorting_tagging_queue' }, loadData)
      .subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, [enabled, loadData]);

  const refetch = useCallback(async () => {
    if (!enabled || blockedAccessRef.current) return;
    await loadData();
  }, [enabled, loadData]);

  return useMemo(
    () => ({
      orders,
      totalCount,
      summary,
      stages,
      alerts,
      staff,
      queue,
      branches,
      services,
      loading,
      branchesLoading,
      branchesError,
      servicesLoading,
      servicesError,
      error,
      alertsError,
      lastUpdatedAt,
      refetch,
    }),
    [
      alerts,
      alertsError,
      branches,
      branchesLoading,
      branchesError,
      services,
      servicesLoading,
      servicesError,
      error,
      lastUpdatedAt,
      loading,
      orders,
      totalCount,
      summary,
      queue,
      refetch,
      stages,
      staff,
    ],
  );
}
