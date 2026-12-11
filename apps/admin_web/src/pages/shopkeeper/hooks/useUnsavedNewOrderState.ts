import { useCallback, useEffect, useRef } from 'react';

import type { CustomerSearchResult } from '../../../types/customer';
import type { CustomerRegistrationInput } from '../../../types/customer';
import type { OrderBatchDraftResult, OrderDeliveryType, OrderDraftItem } from '../../../types/order';
import type { FabCustomCategory, FabGarment, FabSearchMode } from '../fab-ui/fabUiTypes';

export const UNSAVED_NEW_ORDER_DRAFT_VERSION = 2 as const;

export type UnsavedNewOrderDraft = {
  version: typeof UNSAVED_NEW_ORDER_DRAFT_VERSION;
  searchMode: FabSearchMode;
  searchValue: string;
  searchResults: CustomerSearchResult[];
  searchCompleted: boolean;
  searchError: string;
  selectedCustomer: CustomerSearchResult | null;
  activeBatch?: OrderBatchDraftResult | null;
  selectedServiceId: string;
  items: OrderDraftItem[];
  deliveryType: OrderDeliveryType;
  isExpressDelivery: boolean;
  orderDate: string;
  expectedDeliveryAt: string;
  expectedDeliveryTime: string;
  notes: string;
  customName: string;
  customCategory: FabCustomCategory;
  customQuantity: string;
  customRate: string;
  customNoPrint: boolean;
  customNoCount: boolean;
  customError: string;
  manualPriceGarment: FabGarment | null;
  manualPriceValue: string;
  manualQuantity: string;
  manualStainCount: string;
  manualPriceNote: string;
  manualPriceError: string;
  manualPriceKind: 'stain_removal' | 'missing_catalogue_price';
  bagCount: number;
  serviceTabsUnlocked: boolean;
  editingPriceKey: string | null;
  activeCartItemKey: string | null;
  customerDialogOpen: boolean;
  customerForm: CustomerRegistrationInput;
};

export function buildUnsavedNewOrderStorageKey(authUserId: string | null | undefined, branchId: string | null | undefined) {
  if (!authUserId || !branchId) return null;
  return `admin_web:shopkeeper:new-order:v${UNSAVED_NEW_ORDER_DRAFT_VERSION}:${authUserId}:${branchId}`;
}

export function hasMeaningfulUnsavedNewOrderState(snapshot: UnsavedNewOrderDraft | null, defaultOrderDate: string) {
  if (!snapshot) return false;
  return Boolean(
    snapshot.selectedCustomer ||
      snapshot.searchValue.trim() ||
      snapshot.searchResults.length > 0 ||
      snapshot.selectedServiceId ||
      snapshot.items.length > 0 ||
      snapshot.expectedDeliveryAt ||
      snapshot.expectedDeliveryTime ||
      snapshot.notes.trim() ||
      snapshot.isExpressDelivery ||
      snapshot.deliveryType !== 'customer_pickup' ||
      snapshot.customName.trim() ||
      snapshot.customQuantity !== '1' ||
      snapshot.customRate.trim() ||
      snapshot.customNoPrint ||
      snapshot.customNoCount ||
      snapshot.manualPriceGarment ||
      snapshot.manualPriceValue.trim() ||
      snapshot.manualQuantity !== '1' ||
      snapshot.manualStainCount !== '1' ||
      snapshot.manualPriceNote.trim() ||
      snapshot.serviceTabsUnlocked ||
      snapshot.bagCount !== 1 ||
      snapshot.editingPriceKey ||
      snapshot.activeCartItemKey ||
      snapshot.customerDialogOpen ||
      snapshot.customerForm.customerName.trim() ||
      snapshot.customerForm.mobile.trim() ||
      snapshot.customerForm.alternateMobile?.trim() ||
      snapshot.customerForm.addressLine1?.trim() ||
      snapshot.customerForm.addressLine2?.trim() ||
      snapshot.customerForm.area?.trim() ||
      snapshot.customerForm.city?.trim() ||
      snapshot.customerForm.state?.trim() ||
      snapshot.customerForm.postalCode?.trim() ||
      snapshot.customerForm.landmark?.trim() ||
      snapshot.customerForm.notes?.trim() ||
      snapshot.orderDate !== defaultOrderDate,
  );
}

export function readUnsavedNewOrderState(storageKey: string | null): UnsavedNewOrderDraft | null {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UnsavedNewOrderDraft> | null;
    if (!parsed || parsed.version !== UNSAVED_NEW_ORDER_DRAFT_VERSION) return null;
    return parsed as UnsavedNewOrderDraft;
  } catch {
    return null;
  }
}

export function writeUnsavedNewOrderState(storageKey: string | null, draft: UnsavedNewOrderDraft) {
  if (!storageKey || typeof window === 'undefined') return;
  window.sessionStorage.setItem(storageKey, JSON.stringify(draft));
}

export function clearUnsavedNewOrderState(storageKey: string | null) {
  if (!storageKey || typeof window === 'undefined') return;
  window.sessionStorage.removeItem(storageKey);
}

type UseUnsavedNewOrderStateOptions = {
  storageKey: string | null;
  enabled: boolean;
  snapshot: UnsavedNewOrderDraft | null;
  shouldPersist: boolean;
  onRestore: (snapshot: UnsavedNewOrderDraft) => void;
};

export function useUnsavedNewOrderState({
  storageKey,
  enabled,
  snapshot,
  shouldPersist,
  onRestore,
}: UseUnsavedNewOrderStateOptions) {
  const restoredKeyRef = useRef<string | null>(null);
  const latestSnapshotRef = useRef<UnsavedNewOrderDraft | null>(snapshot);
  const latestShouldPersistRef = useRef(shouldPersist);
  latestSnapshotRef.current = snapshot;
  latestShouldPersistRef.current = shouldPersist;

  useEffect(() => {
    if (!enabled || !storageKey) {
      restoredKeyRef.current = null;
      return;
    }
    if (restoredKeyRef.current === storageKey) return;
    restoredKeyRef.current = storageKey;
    const stored = readUnsavedNewOrderState(storageKey);
    if (stored) {
      onRestore(stored);
    }
  }, [enabled, onRestore, storageKey]);

  useEffect(() => {
    if (!enabled || !storageKey) return;
    if (!shouldPersist || !snapshot) {
      clearUnsavedNewOrderState(storageKey);
      return;
    }
    const handle = window.setTimeout(() => {
      writeUnsavedNewOrderState(storageKey, snapshot);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [enabled, shouldPersist, snapshot, storageKey]);

  useEffect(
    () => () => {
      if (!enabled || !storageKey) return;
      if (!latestShouldPersistRef.current || !latestSnapshotRef.current) return;
      writeUnsavedNewOrderState(storageKey, latestSnapshotRef.current);
    },
    [enabled, storageKey],
  );

  const clearStoredState = useCallback(() => {
    clearUnsavedNewOrderState(storageKey);
  }, [storageKey]);

  return { clearStoredState };
}
