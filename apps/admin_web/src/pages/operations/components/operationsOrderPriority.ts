import type { ActiveOrder } from '../../../types/operations';

export const isDelayedOrder = (order: ActiveOrder) => Boolean(order.is_delayed || order.is_transfer_overdue);

export const isExpressOrder = (order: ActiveOrder) => {
  if (order.is_express === true) return true;
  if (order.express === true) return true;
  if (typeof order.express_charge_total === 'number' && order.express_charge_total > 0) return true;
  if (typeof order.priority === 'string' && order.priority.trim().toLowerCase() === 'urgent') return true;
  return false;
};

export const getActiveOrderSortTimestamp = (order: ActiveOrder) =>
  order.stage_started_at ??
  order.transfer_reference_at ??
  order.confirmed_at ??
  order.created_at ??
  order.expected_delivery_at ??
  null;

export const compareOperationalOrders = (a: ActiveOrder, b: ActiveOrder) => {
  const aGroup = isDelayedOrder(a) && isExpressOrder(a) ? 0 : isExpressOrder(a) ? 1 : 2;
  const bGroup = isDelayedOrder(b) && isExpressOrder(b) ? 0 : isExpressOrder(b) ? 1 : 2;
  if (aGroup !== bGroup) return aGroup - bGroup;

  const aTimestamp = getActiveOrderSortTimestamp(a);
  const bTimestamp = getActiveOrderSortTimestamp(b);
  const aTime = aTimestamp ? new Date(aTimestamp).getTime() : Number.POSITIVE_INFINITY;
  const bTime = bTimestamp ? new Date(bTimestamp).getTime() : Number.POSITIVE_INFINITY;
  if (aTime !== bTime) return bTime - aTime;

  return b.order_number.localeCompare(a.order_number);
};
