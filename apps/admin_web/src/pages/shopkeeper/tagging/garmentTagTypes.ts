export type GarmentTagStatus = 'active' | 'void';

export type GarmentPieceTag = {
  id: string;
  orderBatchId: string;
  orderId: string;
  orderItemId: string | null;
  sourceOrderItemId: string;
  tagCode: string;
  qrPayload: string;
  pieceSequence: number;
  pieceNumber: number;
  pieceTotal: number;
  orderNumber: string;
  orderDate: string;
  customerId: string | null;
  customerName: string;
  customerMobile: string | null;
  branchId: string;
  branchName: string;
  garmentName: string;
  serviceId: string | null;
  serviceCode: string | null;
  serviceName: string;
  currentStage: string | null;
  tagStatus: GarmentTagStatus;
  createdByEmployeeId: string | null;
  voidedAt: string | null;
  voidedByEmployeeId: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GarmentPieceTagSyncSummary = {
  orderBatchId: string;
  orderNumber: string | null;
  expectedPieceCount: number;
  activeTagCount: number;
  activeTagCountMatchesPieces: boolean;
};

export type GarmentTagLookupResult = {
  tagCode: string;
  qrPayload: string;
  tagStatus: GarmentTagStatus;
  orderBatchId: string;
  orderId: string;
  orderItemId: string | null;
  sourceOrderItemId: string;
  orderNumber: string;
  orderDate: string;
  customerId: string | null;
  customerName: string;
  customerMobile: string | null;
  branchId: string;
  branchName: string;
  garmentName: string;
  serviceName: string;
  serviceCode: string | null;
  pieceSequence: number;
  pieceNumber: number;
  pieceTotal: number;
  currentStage: string | null;
  batchStatus: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};
