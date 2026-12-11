export type OrderBagTagStatus = 'active' | 'void';

export type OrderBagTag = {
  id: string;
  orderBatchId: string;
  tagCode: string;
  qrPayload: string;
  bagNumber: number;
  bagTotal: number;
  orderNumber: string;
  orderDate: string;
  customerId: string | null;
  customerName: string;
  customerMobile: string | null;
  branchId: string;
  branchName: string;
  totalPieces: number;
  currentStage: string | null;
  batchStatus: string;
  tagStatus: OrderBagTagStatus;
  createdByEmployeeId: string | null;
  voidedAt: string | null;
  voidedByEmployeeId: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderBagTagLookupResult = {
  tagCode: string;
  qrPayload: string;
  tagStatus: OrderBagTagStatus;
  orderBatchId: string;
  bagNumber: number;
  bagTotal: number;
  orderNumber: string;
  orderDate: string;
  customerId: string | null;
  customerName: string;
  customerMobile: string | null;
  branchId: string;
  branchName: string;
  totalPieces: number;
  currentStage: string | null;
  batchStatus: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};
