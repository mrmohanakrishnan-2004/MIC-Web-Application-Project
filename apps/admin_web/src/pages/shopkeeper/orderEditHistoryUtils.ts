import type { OrderEditHistoryRow } from '../../types/order';

export type HistoryGroup = {
  txid: number;
  occurredAt: string;
  actorEmployeeName: string;
  actorEmployeeCode: string;
  actorRole: string;
  orderStateSnapshot: string;
  paymentStateSnapshot: string;
  deliveryStateSnapshot: string;
  rows: OrderEditHistoryRow[];
};

type HistoryRowLike = {
  operation: string;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
};

export const SYSTEM_KEYS = new Set([
  'id',
  'created_at',
  'updated_at',
  'edited_at',
  'last_edited_by',
  'order_edit_version',
  'order_locked_at',
  'order_locked_by',
]);

export const WORKFLOW_KEYS = new Set([
  'status',
  'batch_status',
  'current_stage',
  'overall_stage',
  'confirmed_at',
  'confirmed_by_employee_id',
  'source_type',
  'service_order_sequence',
  'payment_status',
  'delivery_status',
  'delivered_at',
  'delivered_by_employee_id',
  'cancelled_at',
  'cancelled_by_employee_id',
]);

export const ITEM_PRIMARY_KEYS = new Set([
  'quantity',
  'unit_price',
  'final_unit_price',
  'service_name',
  'service_code',
  'notes',
]);

export const ORDER_PRIMARY_KEYS = new Set([
  'bag_count',
  'delivery_type',
  'customer_name',
  'customer_mobile',
  'customer_address',
  'notes',
  'discount',
]);

export const DERIVED_KEYS = new Set([
  'total_pieces',
  'piece_count',
  'subtotal',
  'base_subtotal',
  'total_amount',
  'grand_total',
  'final_total',
  'order_total',
  'balance_amount',
  'amount',
]);

export const normalizeSnapshot = (snapshot: Record<string, unknown> | null) => {
  if (!snapshot) return {};
  return Object.fromEntries(Object.entries(snapshot).filter(([key]) => !SYSTEM_KEYS.has(key)));
};

const getSnapshotStatus = (snapshot: Record<string, unknown>) =>
  String(snapshot.status ?? snapshot.batch_status ?? snapshot.current_stage ?? snapshot.overall_stage ?? '').toLowerCase();

export const groupRowsByEventTxid = (rows: OrderEditHistoryRow[]): HistoryGroup[] => {
  const groups = new Map<number, HistoryGroup>();
  rows.forEach((row) => {
    const existing = groups.get(row.eventTxid);
    if (existing) {
      existing.rows.push(row);
      return;
    }

    groups.set(row.eventTxid, {
      txid: row.eventTxid,
      occurredAt: row.occurredAt,
      actorEmployeeName: row.actorEmployeeName,
      actorEmployeeCode: row.actorEmployeeCode,
      actorRole: row.actorRole,
      orderStateSnapshot: row.orderStateSnapshot,
      paymentStateSnapshot: row.paymentStateSnapshot,
      deliveryStateSnapshot: row.deliveryStateSnapshot,
      rows: [row],
    });
  });

  return Array.from(groups.values()).sort((left, right) => {
    const leftTime = new Date(left.occurredAt).getTime();
    const rightTime = new Date(right.occurredAt).getTime();
    if (leftTime !== rightTime) return leftTime - rightTime;
    return left.txid - right.txid;
  });
};

export const hasMeaningfulHumanChange = (row: HistoryRowLike) => {
  if (row.operation === 'INSERT' || row.operation === 'DELETE') return true;

  const before = normalizeSnapshot(row.beforeSnapshot);
  const after = normalizeSnapshot(row.afterSnapshot);
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

  for (const key of keys) {
    if (SYSTEM_KEYS.has(key) || WORKFLOW_KEYS.has(key)) continue;
    if (key.endsWith('_id')) continue;

    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;

    if (ITEM_PRIMARY_KEYS.has(key) || ORDER_PRIMARY_KEYS.has(key) || DERIVED_KEYS.has(key)) return true;
  }

  return false;
};

export const isCreationFinalizationRow = (row: HistoryRowLike) => {
  const before = normalizeSnapshot(row.beforeSnapshot);
  const after = normalizeSnapshot(row.afterSnapshot);
  const beforeStatus = getSnapshotStatus(before);
  const afterStatus = getSnapshotStatus(after);
  const beforeConfirmedAt = before.confirmed_at;
  const afterConfirmedAt = after.confirmed_at;

  return (
    (beforeStatus === 'draft' && afterStatus === 'confirmed') ||
    (beforeStatus === 'draft' &&
      ['received', 'waiting_for_washing', 'waiting_for_ironing', 'ready', 'out_for_delivery'].includes(afterStatus)) ||
    (beforeConfirmedAt == null && afterConfirmedAt != null)
  );
};

export const formatMoney = (value: unknown) => {
  const numeric = typeof value === 'number' ? value : Number(value ?? 0);
  if (!Number.isFinite(numeric)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(numeric);
};

export const formatValue = (key: string, value: unknown) => {
  if (value === null || value === undefined || value === '') return '—';
  if (DERIVED_KEYS.has(key) || key === 'unit_price' || key === 'final_unit_price') return formatMoney(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
};

export const humanizeEnum = (value: string) =>
  value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

export const getItemName = (snapshot: Record<string, unknown> | null) =>
  (snapshot?.garment_name as string | undefined) ??
  (snapshot?.custom_item_name as string | undefined) ??
  (snapshot?.item_name as string | undefined) ??
  'Item';

export const getServiceName = (snapshot: Record<string, unknown> | null) =>
  (snapshot?.service_name as string | undefined) ??
  (snapshot?.service_code as string | undefined) ??
  (snapshot?.service as string | undefined) ??
  null;

export const summarizeCreationGroups = (groups: HistoryGroup[]) => {
  const itemLines: string[] = [];
  const totalPiecesCandidates: Array<{ value: string; txid: number }> = [];
  const orderAmountCandidates: Array<{ value: string; txid: number }> = [];
  const paymentCandidates: Array<{ value: string; txid: number }> = [];
  const deliveryCandidates: Array<{ value: string; txid: number }> = [];

  groups.forEach((group) => {
    group.rows.forEach((row) => {
      const after = normalizeSnapshot(row.afterSnapshot);
      const before = normalizeSnapshot(row.beforeSnapshot);
      const snapshot = row.operation === 'DELETE' ? before : after;

      if (row.sourceTable === 'order_items' && row.operation === 'INSERT') {
        const itemName = getItemName(row.afterSnapshot);
        const quantity = after.quantity ?? after.piece_count ?? after.total_pieces;
        const service = getServiceName(row.afterSnapshot);
        const unitPrice = after.unit_price ?? after.final_unit_price;
        const amount = after.amount ?? after.total_amount;

        if (quantity !== undefined) {
          const serviceText = service ? ` · ${humanizeEnum(service)}` : '';
          itemLines.push(`${itemName} × ${formatValue('quantity', quantity)}${serviceText}`);
        }
        if (unitPrice !== undefined) itemLines.push(`${formatMoney(unitPrice)} each`);
        if (amount !== undefined) itemLines.push(formatMoney(amount));
      }

      const totalPieces = after.total_pieces ?? after.piece_count ?? after.total_dress_count;
      if (totalPieces !== undefined) totalPiecesCandidates.push({ value: formatValue('total_pieces', totalPieces), txid: group.txid });

      const orderAmount = after.grand_total ?? after.total_amount ?? after.order_total ?? after.subtotal ?? after.base_subtotal ?? after.amount;
      if (orderAmount !== undefined) orderAmountCandidates.push({ value: formatMoney(orderAmount), txid: group.txid });

      const paymentStatus = group.paymentStateSnapshot || snapshot.payment_status;
      if (paymentStatus) paymentCandidates.push({ value: humanizeEnum(String(paymentStatus)), txid: group.txid });

      const deliveryType = after.delivery_type ?? before.delivery_type;
      if (deliveryType !== undefined) deliveryCandidates.push({ value: humanizeEnum(String(deliveryType)), txid: group.txid });
    });
  });

  const latestByTx = <T extends { value: string; txid: number }>(items: T[]) =>
    items.sort((left, right) => left.txid - right.txid).at(-1)?.value ?? null;

  return {
    itemLines: Array.from(new Set(itemLines)),
    totalPieces: latestByTx(totalPiecesCandidates),
    orderAmount: latestByTx(orderAmountCandidates),
    payment: latestByTx(paymentCandidates),
    delivery: latestByTx(deliveryCandidates),
  };
};
