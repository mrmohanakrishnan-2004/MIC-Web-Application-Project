import { supabase } from '../../../lib/supabase';
import type { GarmentPieceTag, GarmentTagLookupResult } from './garmentTagTypes';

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

const mapTagRow = (row: RpcRow): GarmentPieceTag => ({
  id: String(row.id ?? ''),
  orderBatchId: String(row.order_batch_id ?? ''),
  orderId: String(row.order_id ?? ''),
  orderItemId: row.order_item_id ? String(row.order_item_id) : null,
  sourceOrderItemId: String(row.source_order_item_id ?? ''),
  tagCode: String(row.tag_code ?? ''),
  qrPayload: String(row.qr_payload ?? ''),
  pieceSequence: asNumber(row.piece_sequence),
  pieceNumber: asNumber(row.piece_number),
  pieceTotal: asNumber(row.piece_total),
  orderNumber: String(row.order_number ?? ''),
  orderDate: String(row.order_date ?? ''),
  customerId: row.customer_id ? String(row.customer_id) : null,
  customerName: String(row.customer_name ?? ''),
  customerMobile: row.customer_mobile ? String(row.customer_mobile) : null,
  branchId: String(row.branch_id ?? ''),
  branchName: String(row.branch_name ?? ''),
  garmentName: String(row.garment_name ?? ''),
  serviceId: row.service_id ? String(row.service_id) : null,
  serviceCode: row.service_code ? String(row.service_code) : null,
  serviceName: String(row.service_name ?? ''),
  currentStage: row.current_stage ? String(row.current_stage) : null,
  tagStatus: String(row.tag_status ?? 'active') as GarmentPieceTag['tagStatus'],
  createdByEmployeeId: row.created_by_employee_id ? String(row.created_by_employee_id) : null,
  voidedAt: row.voided_at ? String(row.voided_at) : null,
  voidedByEmployeeId: row.voided_by_employee_id ? String(row.voided_by_employee_id) : null,
  voidReason: row.void_reason ? String(row.void_reason) : null,
  createdAt: String(row.created_at ?? ''),
  updatedAt: String(row.updated_at ?? ''),
});

const mapLookupRow = (row: RpcRow): GarmentTagLookupResult => ({
  tagCode: String(row.tag_code ?? ''),
  qrPayload: String(row.qr_payload ?? ''),
  tagStatus: String(row.tag_status ?? 'active') as GarmentTagLookupResult['tagStatus'],
  orderBatchId: String(row.order_batch_id ?? ''),
  orderId: String(row.order_id ?? ''),
  orderItemId: row.order_item_id ? String(row.order_item_id) : null,
  sourceOrderItemId: String(row.source_order_item_id ?? ''),
  orderNumber: String(row.order_number ?? ''),
  orderDate: String(row.order_date ?? ''),
  customerId: row.customer_id ? String(row.customer_id) : null,
  customerName: String(row.customer_name ?? ''),
  customerMobile: row.customer_mobile ? String(row.customer_mobile) : null,
  branchId: String(row.branch_id ?? ''),
  branchName: String(row.branch_name ?? ''),
  garmentName: String(row.garment_name ?? ''),
  serviceName: String(row.service_name ?? ''),
  serviceCode: row.service_code ? String(row.service_code) : null,
  pieceSequence: asNumber(row.piece_sequence),
  pieceNumber: asNumber(row.piece_number),
  pieceTotal: asNumber(row.piece_total),
  currentStage: row.current_stage ? String(row.current_stage) : null,
  batchStatus: String(row.batch_status ?? ''),
  createdAt: String(row.created_at ?? ''),
  voidedAt: row.voided_at ? String(row.voided_at) : null,
  voidReason: row.void_reason ? String(row.void_reason) : null,
});

export async function ensureGarmentPieceTags(orderBatchId: string, orderId?: string | null): Promise<GarmentPieceTag[]> {
  const { data, error } = orderId
    ? await supabase.rpc('ensure_service_order_garment_piece_tags', {
        p_order_id: orderId,
      })
    : await supabase.rpc('ensure_garment_piece_tags', {
        p_order_batch_id: orderBatchId,
      });

  if (error) throw error;
  return asRows(data).map(mapTagRow);
}

export async function lookupGarmentTag(scanValue: string): Promise<GarmentTagLookupResult | null> {
  const { data, error } = await supabase.rpc('lookup_garment_tag', {
    p_scan_value: scanValue,
  });

  if (error) throw error;
  const rows = asRows(data);
  return rows.length > 0 ? mapLookupRow(rows[0]) : null;
}
