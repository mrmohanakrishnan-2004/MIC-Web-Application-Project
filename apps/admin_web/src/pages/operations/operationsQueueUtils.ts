import type { ActiveOrder } from '../../types/operations';
import type { OperationsDashboardFilterState } from './components/OperationsFilterToolbar';

export type OperationsQueueKey = 'received' | 'in-process' | 'waiting-washing' | 'waiting-ironing' | 'ready' | 'delayed';

export const normalizeStage = (value: string | null | undefined) =>
  (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');

export const getStageText = (order: ActiveOrder) => order.current_stage ?? order.current_stage_name ?? null;

export const isStage = (order: ActiveOrder, matcher: (stage: string) => boolean) =>
  matcher(normalizeStage(getStageText(order)));

export const isReceived = (order: ActiveOrder) =>
  normalizeStage(getStageText(order)) === 'received';

export const isReady = (order: ActiveOrder) => isStage(order, (stage) => stage === 'ready' || stage.includes('ready'));

export const isWaitingForWashing = (order: ActiveOrder) =>
  normalizeStage(getStageText(order)) === 'waiting for washing';

export const isWaitingForIroning = (order: ActiveOrder) =>
  normalizeStage(getStageText(order)) === 'waiting for ironing';

export const isInMainBranchProcess = (order: ActiveOrder) =>
  Boolean(
    [
      'sorting',
      'tagging',
      'waiting for washing',
      'washing',
      'drying',
      'waiting for ironing',
      'ironing',
      'quality check',
      'packing',
    ].some((knownStage) => normalizeStage(getStageText(order)).includes(knownStage)) ||
      ['in_transit', 'overdue_not_received'].includes(order.transfer_status ?? ''),
  ) &&
  !isReceived(order) &&
  !isReady(order);

export const isDelayed = (order: ActiveOrder) => Boolean(order.is_delayed);

export const filterOrdersForQueue = (orders: ActiveOrder[], queueKey: OperationsQueueKey) => {
  switch (queueKey) {
    case 'received':
      return orders.filter(isReceived);
    case 'in-process':
      return orders.filter(isInMainBranchProcess);
    case 'waiting-washing':
      return orders.filter(isWaitingForWashing);
    case 'waiting-ironing':
      return orders.filter(isWaitingForIroning);
    case 'ready':
      return orders.filter(isReady);
    case 'delayed':
      return orders.filter(isDelayed);
    default:
      return orders;
  }
};

export const getQueueTitle = (queueKey: OperationsQueueKey) => {
  switch (queueKey) {
    case 'received':
      return 'Received';
    case 'in-process':
      return 'In Process';
    case 'waiting-washing':
      return 'Waiting for Washing';
    case 'waiting-ironing':
      return 'Waiting for Ironing';
    case 'ready':
      return 'Ready for Delivery';
    case 'delayed':
      return 'Delayed Orders';
    default:
      return 'Operations Orders';
  }
};

export const getQueueSubtitle = (queueKey: OperationsQueueKey) => {
  switch (queueKey) {
    case 'received':
      return "Today's live queue of orders confirmed as received and ready for production movement.";
    case 'in-process':
      return 'Orders currently active in washing, ironing, quality check, packing, or related stages.';
    case 'waiting-washing':
      return 'Orders explicitly marked by the backend as waiting for washing.';
    case 'waiting-ironing':
      return 'Orders explicitly marked by the backend as waiting for ironing.';
    case 'ready':
      return 'Completed processing, ready for handover.';
    case 'delayed':
      return 'Warning category based on delivery due date.';
    default:
      return 'Orders represented by this dashboard category.';
  }
};

export const queueToDashboardKey = (queueKey: OperationsQueueKey) => {
  switch (queueKey) {
    case 'received':
      return 'received';
    case 'in-process':
      return 'inProcess';
    case 'waiting-washing':
      return 'waitingWashing';
    case 'waiting-ironing':
      return 'waitingIroning';
    case 'ready':
      return 'ready';
    case 'delayed':
      return 'delayed';
    default:
      return 'received';
  }
};

const getActiveOrderSortTimestamp = (order: ActiveOrder) =>
  order.stage_started_at ??
  order.confirmed_at ??
  order.expected_delivery_at ??
  order.created_at ??
  null;

const isSameLocalDay = (value: string | null | undefined, referenceDate = new Date()) => {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return (
    date.getFullYear() === referenceDate.getFullYear() &&
    date.getMonth() === referenceDate.getMonth() &&
    date.getDate() === referenceDate.getDate()
  );
};

export const filterOperationsDashboardOrders = (
  orders: ActiveOrder[],
  filters: OperationsDashboardFilterState,
) => {
  const searchTerm = filters.search.trim().toLowerCase();

  return orders.filter((order) => {
    if (filters.dateScope === 'today') {
      const matchesToday = isSameLocalDay(getActiveOrderSortTimestamp(order));
      if (!matchesToday) return false;
    }

    if (filters.branchId && order.current_location_branch_id !== filters.branchId) return false;
    if (filters.service) {
      const serviceText = [order.service_id, order.service_code, order.service_name].filter(Boolean).join(' ');
      if (!serviceText.toLowerCase().includes(filters.service.toLowerCase())) return false;
    }

    if (filters.stage && normalizeStage(getStageText(order)) !== normalizeStage(filters.stage)) {
      return false;
    }

    if (filters.priority && order.priority !== filters.priority) {
      return false;
    }

    if (searchTerm) {
      const searchableText = [order.order_number, order.customer_name].join(' ').toLowerCase();
      if (!searchableText.includes(searchTerm)) return false;
    }

    return true;
  });
};
