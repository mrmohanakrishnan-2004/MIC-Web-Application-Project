import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../../../auth/AuthProvider';
import type { CustomerRegistrationInput } from '../../../types/customer';
import type { UnsavedNewOrderDraft } from '../hooks/useUnsavedNewOrderState';
import {
  buildUnsavedNewOrderStorageKey,
  clearUnsavedNewOrderState,
  readUnsavedNewOrderState,
  writeUnsavedNewOrderState,
} from '../hooks/useUnsavedNewOrderState';

type ShopkeeperNewOrderContextValue = {
  draftSnapshot: UnsavedNewOrderDraft | null;
  setDraftSnapshot: (snapshot: UnsavedNewOrderDraft | null) => void;
  clearDraftSnapshot: () => void;
  storageKey: string | null;
  requestSafeLeave: (destination: string) => void;
  registerSafeLeaveHandler: (handler: ((destination: string) => void) | null) => () => void;
};

const ShopkeeperNewOrderContext = createContext<ShopkeeperNewOrderContextValue | undefined>(undefined);

export function ShopkeeperNewOrderProvider({ children }: { children: ReactNode }) {
  const { employee } = useAuth();
  const navigate = useNavigate();
  const storageKey = useMemo(
    () => buildUnsavedNewOrderStorageKey(employee?.auth_user_id ?? null, employee?.branch_id ?? null),
    [employee?.auth_user_id, employee?.branch_id],
  );

  const [draftSnapshot, setDraftSnapshot] = useState<UnsavedNewOrderDraft | null>(() =>
    readUnsavedNewOrderState(storageKey),
  );
  const latestDraftSnapshotRef = useRef<UnsavedNewOrderDraft | null>(draftSnapshot);
  latestDraftSnapshotRef.current = draftSnapshot;
  const safeLeaveHandlerRef = useRef<((destination: string) => void) | null>(null);

  useEffect(() => {
    setDraftSnapshot(readUnsavedNewOrderState(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    if (!draftSnapshot) return;

    const handle = window.setTimeout(() => {
      writeUnsavedNewOrderState(storageKey, draftSnapshot);
    }, 250);

    return () => window.clearTimeout(handle);
  }, [draftSnapshot, storageKey]);

  useEffect(
    () => () => {
      if (!storageKey) return;
      if (!latestDraftSnapshotRef.current) {
        clearUnsavedNewOrderState(storageKey);
        return;
      }
      writeUnsavedNewOrderState(storageKey, latestDraftSnapshotRef.current);
    },
    [storageKey],
  );

  const clearDraftSnapshot = useCallback(() => {
    setDraftSnapshot(null);
    clearUnsavedNewOrderState(storageKey);
  }, [storageKey]);

  const registerSafeLeaveHandler = useCallback((handler: ((destination: string) => void) | null) => {
    safeLeaveHandlerRef.current = handler;
    return () => {
      if (safeLeaveHandlerRef.current === handler) {
        safeLeaveHandlerRef.current = null;
      }
    };
  }, []);

  const requestSafeLeave = useCallback((destination: string) => {
    const handler = safeLeaveHandlerRef.current;
    if (handler) {
      handler(destination);
      return;
    }
    navigate(destination);
  }, [navigate]);

  const value = useMemo<ShopkeeperNewOrderContextValue>(
    () => ({
      draftSnapshot,
      setDraftSnapshot,
      clearDraftSnapshot,
      storageKey,
      requestSafeLeave,
      registerSafeLeaveHandler,
    }),
    [clearDraftSnapshot, draftSnapshot, registerSafeLeaveHandler, requestSafeLeave, storageKey],
  );

  return <ShopkeeperNewOrderContext.Provider value={value}>{children}</ShopkeeperNewOrderContext.Provider>;
}

export function useShopkeeperNewOrder() {
  const value = useContext(ShopkeeperNewOrderContext);
  if (!value) {
    throw new Error('useShopkeeperNewOrder must be used within ShopkeeperNewOrderProvider');
  }
  return value;
}

export const emptyNewCustomerForm: CustomerRegistrationInput = {
  customerName: '',
  mobile: '',
};
