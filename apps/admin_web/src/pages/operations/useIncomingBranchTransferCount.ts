import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { fetchIncomingBranchTransferCount } from '../shopkeeper/in-process/inProcessService';

export const useIncomingBranchTransferCount = (branchId: string | null | undefined) => {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!branchId) {
      setCount(0);
      return;
    }

    try {
      setCount(await fetchIncomingBranchTransferCount(branchId));
    } catch {
      setCount(0);
    }
  }, [branchId]);

  useEffect(() => {
    void refresh();

    if (!branchId) return undefined;

    const channel = supabase
      .channel(`operations-incoming-branch-transfers-${branchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_handovers' }, refresh)
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [branchId, refresh]);

  return count;
};
