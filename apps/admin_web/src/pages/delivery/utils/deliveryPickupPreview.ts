import type { DeliveryPickupCreated, DeliveryPickupDraft } from '../types/deliveryUiTypes';

let previewPickupSequence = 146;

export function createPreviewPickupOrderId() {
  const sequence = String(previewPickupSequence).padStart(6, '0');
  previewPickupSequence += 1;
  return `MIC1-${sequence}-D`;
}

export function createPreviewPickupRecord(draft: DeliveryPickupDraft): DeliveryPickupCreated {
  return {
    previewOrderId: createPreviewPickupOrderId(),
    taskType: 'pickup_delivery',
    customerName: draft.customerName,
    mobile: draft.mobile,
    address: draft.address,
    area: draft.area,
    mapLink: draft.mapLink,
    dressCount: draft.dressCount,
    bagCount: draft.bagCount,
    notes: draft.notes,
  };
}

// TODO: Replace frontend preview order-ID generation with backend atomic order-ID generation after Delivery backend approval.
