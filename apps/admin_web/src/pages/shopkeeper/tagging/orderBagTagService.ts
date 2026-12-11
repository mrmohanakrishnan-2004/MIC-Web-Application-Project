import { supabase } from '../../../lib/supabase';
import type { OrderBagTag, OrderBagTagLookupResult } from './orderBagTagTypes';

type RpcRow = Record<string, unknown>;

const asRows = (value: unknown): RpcRow[] => {
  if (Array.isArray(value)) return value as RpcRow[];
  if (!value || typeof value !== 'object') return [];
  const wrapper = value as Record<string, unknown>;
  if (Array.isArray(wrapper.rows)) return wrapper.rows as RpcRow[];
  if (Array.isArray(wrapper.data)) return wrapper.data as RpcRow[];
  return [wrapper as RpcRow];
};

const asNumber = (value: unknown) => Number(value ?? 0);

const mapBagTagRow = (row: RpcRow): OrderBagTag => ({
  id: String(row.id ?? ''),
  orderBatchId: String(row.order_batch_id ?? ''),
  tagCode: String(row.tag_code ?? ''),
  qrPayload: String(row.qr_payload ?? ''),
  bagNumber: asNumber(row.bag_number),
  bagTotal: asNumber(row.bag_total),
  orderNumber: String(row.order_number ?? ''),
  orderDate: String(row.order_date ?? ''),
  customerId: row.customer_id ? String(row.customer_id) : null,
  customerName: String(row.customer_name ?? ''),
  customerMobile: row.customer_mobile ? String(row.customer_mobile) : null,
  branchId: String(row.branch_id ?? ''),
  branchName: String(row.branch_name ?? ''),
  totalPieces: asNumber(row.total_pieces),
  currentStage: row.current_stage ? String(row.current_stage) : null,
  batchStatus: String(row.batch_status ?? ''),
  tagStatus: String(row.tag_status ?? 'active') as OrderBagTag['tagStatus'],
  createdByEmployeeId: row.created_by_employee_id ? String(row.created_by_employee_id) : null,
  voidedAt: row.voided_at ? String(row.voided_at) : null,
  voidedByEmployeeId: row.voided_by_employee_id ? String(row.voided_by_employee_id) : null,
  voidReason: row.void_reason ? String(row.void_reason) : null,
  createdAt: String(row.created_at ?? ''),
  updatedAt: String(row.updated_at ?? ''),
});

const mapBagLookupRow = (row: RpcRow): OrderBagTagLookupResult => ({
  tagCode: String(row.tag_code ?? ''),
  qrPayload: String(row.qr_payload ?? ''),
  tagStatus: String(row.tag_status ?? 'active') as OrderBagTagLookupResult['tagStatus'],
  orderBatchId: String(row.order_batch_id ?? ''),
  bagNumber: asNumber(row.bag_number),
  bagTotal: asNumber(row.bag_total),
  orderNumber: String(row.order_number ?? ''),
  orderDate: String(row.order_date ?? ''),
  customerId: row.customer_id ? String(row.customer_id) : null,
  customerName: String(row.customer_name ?? ''),
  customerMobile: row.customer_mobile ? String(row.customer_mobile) : null,
  branchId: String(row.branch_id ?? ''),
  branchName: String(row.branch_name ?? ''),
  totalPieces: asNumber(row.total_pieces),
  currentStage: row.current_stage ? String(row.current_stage) : null,
  batchStatus: String(row.batch_status ?? ''),
  createdAt: String(row.created_at ?? ''),
  voidedAt: row.voided_at ? String(row.voided_at) : null,
  voidReason: row.void_reason ? String(row.void_reason) : null,
});

export async function ensureOrderBagTags(orderBatchId: string): Promise<OrderBagTag[]> {
  const { data, error } = await supabase.rpc('ensure_order_bag_tags', {
    p_order_batch_id: orderBatchId,
  });

  if (error) throw error;
  return asRows(data).map(mapBagTagRow);
}

export async function lookupOrderBagTag(scanValue: string): Promise<OrderBagTagLookupResult | null> {
  const { data, error } = await supabase.rpc('lookup_order_bag_tag', {
    p_scan_value: scanValue,
  });

  if (error) throw error;
  const rows = asRows(data);
  return rows.length > 0 ? mapBagLookupRow(rows[0]) : null;
}
