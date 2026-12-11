export type DeliveryTaskType = 'pickup_delivery' | 'home_delivery' | 'branch_transfer';

export type DeliveryTaskStatus =
  | 'assigned'
  | 'ready_for_pickup'
  | 'in_transit'
  | 'completed'
  | 'problem_reported'
  | 'not_assigned'
  | 'not_ready';

export type DeliveryBottomTab = 'tasks' | 'scan' | 'history' | 'profile';

export interface DeliveryLocation {
  label: string;
  address: string;
  area: string;
  mapUrl?: string;
  latitude?: number;
  longitude?: number;
}

export interface DeliveryTask {
  id: string;
  orderId: string;
  displayOrderId: string;
  taskType: DeliveryTaskType;
  status: DeliveryTaskStatus;
  currentStage: string;
  customerName?: string;
  customerMobile?: string;
  dressCount: number;
  area: string;
  pickupLocation?: DeliveryLocation;
  deliveryLocation?: DeliveryLocation;
  branchName: string;
  assignedEmployeeName: string;
}

export interface DeliveryHistoryItem {
  id: string;
  orderId: string;
  customerName: string;
  branchName: string;
  area: string;
  dressCount: number;
  taskType: DeliveryTaskType;
  status: DeliveryTaskStatus;
  completedTime: string;
}

export type DeliveryLocationPreview = DeliveryLocation;

export type DeliveryHistoryActivityType = 'created_order' | 'completed_order' | 'problem';

export interface DeliveryHistoryActivity {
  id: string;
  activityType: DeliveryHistoryActivityType;
  orderId: string;
  taskType?: DeliveryTaskType;
  customerName?: string;
  customerMobile?: string;
  area?: string;
  dressCount?: number;
  bagCount?: number;
  createdAt?: string;
  completedAt?: string;
  reportedAt?: string;
  createdBy?: string;
  problemType?: string;
  status: string;
}

export interface DeliveryPickupDraft {
  customerName: string;
  mobile: string;
  address?: string;
  area?: string;
  mapLink?: string;
  dressCount: number;
  bagCount: number;
  notes?: string;
}

export interface DeliveryPickupCreated {
  previewOrderId: string;
  taskType: 'pickup_delivery';
  customerName: string;
  mobile: string;
  address?: string;
  area?: string;
  mapLink?: string;
  dressCount: number;
  bagCount: number;
  notes?: string;
}
