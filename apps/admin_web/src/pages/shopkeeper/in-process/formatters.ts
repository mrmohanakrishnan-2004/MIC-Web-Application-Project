import type { InProcessBatch } from './inProcessTypes';
import { shopkeeperDebugEnabled } from '../shopkeeperDebug';

const DELIVERED_BATCH_STATUSES = new Set([
  'delivered',
  'completed',
  'cancelled',
]);

export const hasCompletedDelivery = (batch: InProcessBatch) => {
  const service = batch.serviceOrders.find((order) => order.orderId === batch.operationalOrderId);
  return [service?.currentStage, service?.status, batch.overallStage, batch.batchStatus]
    .some((status) => ['delivered', 'completed'].includes(status?.trim().toLowerCase() ?? ''));
};

export const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value);

export const formatDate = (value: string | null | undefined) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
};

export const formatExpectedDeliveryDate = (placedAt: string | null | undefined) => {
  if (!placedAt) return '—';
  const date = new Date(placedAt);
  if (Number.isNaN(date.getTime())) return '—';

  date.setUTCDate(date.getUTCDate() + 7);
  return formatDate(date.toISOString());
};

export const formatTime = (value: string | null | undefined) => {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
};

export const formatTimeFromTimeValue = (
  timeValue: string | null | undefined,
) => {
  if (!timeValue) return '';

  const [hours = '0', minutes = '0'] = timeValue.split(':');

  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

export const formatLabel = (value: string | null | undefined) =>
  value
    ? value
        .replaceAll('_', ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase())
    : '—';

export const formatServiceStage = (
  stageValue: string | null | undefined,
  batchOverallStage: string | null | undefined,
  serviceText: string,
) => {
  const stage = (stageValue ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  const overallStage = (batchOverallStage ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (stage === 'ready' || overallStage === 'ready' || overallStage === 'ready for delivery') return 'Ironing Ready';
  if (serviceText.toLowerCase().includes('laundry') && (stage === 'waiting for ironing' || stage === 'ironing' || overallStage === 'waiting for ironing' || overallStage === 'ironing')) return 'Washing Ready';
  return formatLabel(stageValue ?? batchOverallStage);
};

export const isOverdue = (
  expectedAt: string | null,
  expectedTime: string | null,
  batchStatus: string,
) => {
  if (
    !expectedAt ||
    ['completed', 'delivered', 'cancelled'].includes(batchStatus)
  ) {
    return false;
  }

  const delivery = new Date(expectedAt);

  if (expectedTime) {
    const [hours = '0', minutes = '0'] = expectedTime.split(':');

    delivery.setHours(Number(hours), Number(minutes), 0, 0);
  }

  return (
    !Number.isNaN(delivery.getTime()) &&
    delivery.getTime() <= Date.now()
  );
};

const toIndiaDateKey = (value: string | Date) =>
  new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(typeof value === 'string' ? new Date(value) : value);

const toEpochDay = (dateKey: string) => {
  const [year = '0', month = '0', day = '0'] = dateKey.split('-');

  return (
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
    ) / 86400000
  );
};

export const isOverduePriority = (
  expectedAt: string | null,
  batchStatus: string,
) => {
  if (
    !expectedAt ||
    ['completed', 'delivered', 'cancelled'].includes(batchStatus)
  ) {
    return false;
  }

  const expectedDate = toIndiaDateKey(expectedAt);
  const todayDate = toIndiaDateKey(new Date());

  return toEpochDay(todayDate) - toEpochDay(expectedDate) >= 2;
};

export const isShopkeeperDeliveryEligible = (
  batch: Pick<
    InProcessBatch,
    | 'batchStatus'
    | 'paymentStatus'
    | 'balanceAmount'
    | 'serviceOrders'
    | 'overallStage'
  >,
) => {
  const normalize = (value: string | null | undefined) =>
    (value ?? '')
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ');

  const batchStatus = normalize(batch.batchStatus);
  const overallStage = normalize(batch.overallStage);

  // Ignore cancelled child/service orders when checking whether
  // the active work in this batch has finished.
  const activeServiceOrders = batch.serviceOrders.filter((order) => {
    const status = normalize(order.status);
    const stage = normalize(order.currentStage);

    return status !== 'cancelled' && stage !== 'cancelled';
  });

  const readyStages = new Set([
    'ready',
    'ready for delivery',
    'completed',
    'delivered',
  ]);

  const allActiveChildrenReady =
    activeServiceOrders.length > 0 &&
    activeServiceOrders.every((order) => {
      const stage = normalize(order.currentStage ?? order.status);

      return readyStages.has(stage);
    });

  // Some UI/data paths may expose Ready as "ready",
  // "ready_for_delivery", or "Ready for Delivery".
  //
  // Child readiness is also authoritative for a mixed-service batch.
  const overallReady =
    overallStage === 'ready' ||
    overallStage === 'ready for delivery' ||
    allActiveChildrenReady;

  const validBatchStatus =
    batchStatus !== 'draft' &&
    !DELIVERED_BATCH_STATUSES.has(batchStatus);

  const finalResult =
    validBatchStatus &&
    activeServiceOrders.length > 0 &&
    overallReady &&
    allActiveChildrenReady;

  if (shopkeeperDebugEnabled) {
    console.debug('[DELIVERY DEBUG]', {
      batchStatus,
      overallStage,
      validBatchStatus,
      overallReady,
      activeServiceOrderCount: activeServiceOrders.length,
      allActiveChildrenReady,
      childStages: activeServiceOrders.map((order) => ({
        orderId: order.orderId,
        currentStage: normalize(
          order.currentStage ?? order.status,
        ),
      })),
      finalResult,
    });
  }

  return finalResult;
};

export const getBatchDisplayReference = (
  batch: Pick<
    InProcessBatch,
    'orderIds' | 'orderBatchId' | 'batchStatus'
  >,
) => {
  if (batch.orderIds.length > 0) return batch.orderIds[0];

  if (batch.batchStatus === 'draft') return 'Items Pending';

  return 'Order reference unavailable';
};
