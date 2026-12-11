export type OrderSourceType = 'walk_in' | 'home_pickup';
export type OrderDeliveryType = 'customer_pickup' | 'home_delivery';
export type OrderPriority = 'normal' | 'urgent';

export type ServiceOption = {
  id: string;
  service_code: string;
  service_name: string;
};

export type GarmentOption = {
  id: string;
  item_code: string;
  item_name: string;
  category: 'men' | 'women' | 'kids' | 'household';
  display_order: number;
};

export type BranchServicePrice = {
  branch_id: string;
  garment_item_id: string;
  service_id: string;
  price: number;
};

export type OrderDraftItem = {
  tempId: string;
  create_request_id?: string;
  order_item_id?: string;
  order_id?: string;
  order_number?: string;
  garment_item_id: string | null;
  custom_item_name: string | null;
  service_id: string;
  garment_name: string;
  service_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  base_unit_price?: number;
  express_charge_unit?: number;
  express_charge_rate?: number | null;
  system_calculated_unit_price?: number;
  final_unit_price?: number;
  base_line_total?: number;
  express_charge_total?: number;
  final_line_total?: number;
  price_source?: string | null;
  price_override_reason?: string | null;
  stain_count?: number;
  notes: string;
  is_custom: boolean;
  is_price_overridden?: boolean;
};

export type OrderDraftState = {
  customerId: string | null;
  sourceType: OrderSourceType;
  deliveryType: OrderDeliveryType;
  priority: OrderPriority;
  expectedDeliveryAt: string;
  expectedDeliveryTime: string;
  stainCount: number;
  notes: string;
  selectedServiceId: string | null;
  items: OrderDraftItem[];
};

export type CreateShopkeeperOrderInput = {
  customerId: string;
  sourceType: OrderSourceType;
  deliveryType: OrderDeliveryType;
  priority: OrderPriority;
  expectedDeliveryAt: string;
  expectedDeliveryTime?: string;
  stainCount: number;
  notes?: string;
  items: Array<{
    garment_item_id: string | null;
    custom_item_name: string | null;
    service_id: string;
    quantity: number;
    unit_price: number;
    notes?: string;
    is_custom: boolean;
  }>;
  saveAsDraft?: boolean;
};

export type CreateShopkeeperOrderResult = {
  order_id: string;
  order_number: string;
  customer_id: string;
  branch_id: string;
  item_count: number;
  grand_total: number;
  current_stage: string;
};

export type ConfirmedChildOrderResult = {
  order_id: string;
  order_number: string;
  service_id: string | null;
  service_code: string | null;
  service_name: string;
  is_express: boolean;
  total_pieces: number | string | null;
  base_subtotal: number | string | null;
  express_charge_total: number | string | null;
  final_total: number | string | null;
  current_stage: string;
  status: string;
};

export type ConfirmOrderBatchResult = {
  batch_id: string;
  batch_status: string;
  confirmed_at: string | null;
  customer_id: string;
  branch_id: string;
  total_operational_orders: number | string | null;
  total_pieces: number | string | null;
  base_subtotal: number | string | null;
  express_charge_total: number | string | null;
  grand_total: number | string | null;
  child_orders: ConfirmedChildOrderResult[];
};

export type OrderBatchDraftResult = {
  id: string;
  batch_number: string | null;
  customer_id: string;
  branch_id: string;
  created_by_employee_id: string | null;
  order_date: string;
  source_type: OrderSourceType;
  delivery_type: OrderDeliveryType;
  expected_delivery_at: string | null;
  expected_delivery_time: string | null;
  is_express: boolean;
  total_pieces: number | string | null;
  base_subtotal: number | string | null;
  express_charge_total: number | string | null;
  grand_total: number | string | null;
  notes: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type OrderItemMutationResult = {
  batch_id: string;
  order_id: string | null;
  order_number?: string | null;
  order_item_id?: string | null;
  item_quantity?: number | string | null;
  remaining_pieces?: number | string | null;
  order_total_pieces?: number | string | null;
  order_base_subtotal?: number | string | null;
  order_express_charge_total?: number | string | null;
  order_final_total?: number | string | null;
  order_total?: number | string | null;
  batch_total_pieces?: number | string | null;
  batch_base_subtotal?: number | string | null;
  batch_express_charge_total?: number | string | null;
  batch_grand_total?: number | string | null;
  batch_total?: number | string | null;
};

export type StartShopkeeperOrderInput = {
  customerId: string;
  sourceType: OrderSourceType;
  deliveryType: OrderDeliveryType;
  priority: OrderPriority;
  expectedDeliveryAt?: string;
  expectedDeliveryTime?: string;
  isExpress?: boolean;
  bagCount?: number;
  stainCount?: number;
  notes?: string;
};

export type SaveShopkeeperOrderItemsInput = {
  orderId: string;
  items: Array<{
    garment_item_id: string | null;
    custom_item_name: string | null;
    service_id: string | null;
    quantity: number;
    unit_price: number;
    notes?: string;
    is_custom: boolean;
  }>;
  confirm?: boolean;
  notes?: string;
  expectedDeliveryAt?: string;
  expectedDeliveryTime?: string;
  sourceType?: OrderSourceType;
  deliveryType?: OrderDeliveryType;
  priority?: OrderPriority;
  stainCount?: number;
};

export type OrderSummary = {
  orderId: string;
  orderNumber: string;
  totalItems: number;
  grandTotal: number;
  currentStage: string;
};

export type OrderEditHistoryRow = {
  id: string;
  eventTxid: number;
  sourceTable: 'order_batches' | 'orders' | 'order_items';
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  orderBatchId: string;
  orderId: string | null;
  orderItemId: string | null;
  actorEmployeeId: string;
  actorEmployeeCode: string;
  actorEmployeeName: string;
  actorRole: string;
  orderStateSnapshot: string;
  paymentStateSnapshot: string;
  deliveryStateSnapshot: string;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  occurredAt: string;
  createdAt: string;
};
