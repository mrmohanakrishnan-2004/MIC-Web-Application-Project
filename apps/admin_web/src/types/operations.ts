export type Priority = 'normal' | 'high' | 'urgent';
export interface OperationStage { id: string; name: string; code: string; display_order: number; expected_duration_minutes: number }
export interface ActiveOrder {
  order_id: string;
  order_batch_id?: string | null;
  order_number: string;
  customer_name: string;
  customer_mobile?: string | null;
  notes?: string | null;
  branch_id: string;
  branch_name: string;
  current_location_branch_id?: string | null;
  created_at?: string | null;
  origin_branch_id?: string | null;
  origin_branch_code?: string | null;
  is_main_branch_order?: boolean;
  service_id?: string | null;
  service_code?: string | null;
  service_name?: string | null;
  edit_count?: number;
  last_edited_at?: string | null;
  last_edited_by_name?: string | null;
  last_edited_by_code?: string | null;
  last_edited_by_role?: string | null;
  order_status?: string | null;
  confirmed_at?: string | null;
  handed_over_at?: string | null;
  acknowledged_at?: string | null;
  delivery_type?: string | null;
  is_express?: boolean;
  express?: boolean;
  express_charge_total?: number | string | null;
  transfer_status?: string | null;
  transfer_reference_at?: string | null;
  current_stage?: string | null;
  elapsed_minutes?: number | null;
  is_transfer_overdue?: boolean;
  overdue_reason?: string | null;
  total_garments: number;
  stage_id: string | null;
  current_stage_name: string | null;
  stage_started_at: string | null;
  minutes_in_current_stage: number;
  expected_duration_minutes: number;
  is_waiting_too_long: boolean;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  assigned_staff_mobile?: string | null;
  responsible_employee_id?: string | null;
  responsible_employee_name?: string | null;
  responsible_employee_mobile?: string | null;
  expected_delivery_at: string | null;
  is_delayed: boolean;
  priority: Priority;
  open_alert_count: number;
  has_count_mismatch: boolean;
  has_missing_garment: boolean;
  total_count?: number;
}
export interface StageSummary { stage_id: string; stage_name: string; display_order: number; active_order_count: number; garment_count: number; delayed_order_count: number; assigned_staff_count: number }
export interface StaffWorkload { staff_id: string; staff_name: string; employee_code: string; role: string; branch_id: string; branch_name: string; active_order_count: number; active_garment_count: number; workload_percentage: number; availability_status: string; shift_name: string | null; current_stage_name: string | null }
export interface GarmentAlert { id: string; order_id: string; alert_type: string; expected_count: number | null; actual_count: number | null; mismatch_quantity: number | null; severity: string; status: string; description: string | null; reported_at: string; order?: { order_number: string; customers?: { customer_name: string } } }
export interface OrderHandover { id: string; handed_over_at: string; garment_count: number | null; expected_garment_count: number | null; mismatch_quantity: number; has_missing_garment: boolean; notes: string | null; operation_stages?: { name: string }; from_staff?: { employee_name: string }; to_staff?: { employee_name: string } }
export interface SortingTaggingQueueItem { id: string; order_id: string; order_number: string; customer_name: string; garment_count: number; branch_id: string; current_task: string; queue_position: number | null; assigned_staff_name: string | null; waiting_since: string; priority: Priority; status: string; expected_delivery_at: string | null }
export interface OperationsDashboardSummary { activeOrders: number; delayedOrders: number; countMismatchAlerts: number; missingGarmentAlerts: number; waitingTooLong: number; deliveriesDueToday: number; availableStaff: number; overloadedStaff: number }
export interface ReassignStaffRequest { orderId: string; stageId: string; newStaffId: string; reason: string; notes: string }
