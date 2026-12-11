import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

export type FranchiseOrder = {
  order_id: string; order_number: string; order_batch_id: string;
  customer_name: string | null; branch_name: string; service_name: string | null;
  stage: string; created_at: string;
};
type Result = { count: number; rows: FranchiseOrder[] };

export function useFranchiseOrders(page: number, size: number, refresh?: string | null) {
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const response = await supabase.rpc('operations_franchise_orders', {p_page: page, p_size: size});
        if (response.error) throw new Error(response.error.message);
        if (active) { setData(response.data as Result); setError(''); }
      } catch (e) {
        if (active) { setData(null); setError(e instanceof Error ? e.message : 'Unable to load franchise orders.'); }
      } finally { pending = false; }
    }
    setData(null);
    setError('');
    void load();
    const refreshVisible = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(refreshVisible,60000);
    document.addEventListener('visibilitychange',refreshVisible);
    return () => { active=false; window.clearInterval(timer); document.removeEventListener('visibilitychange',refreshVisible); };
  }, [page,size,attempt,refresh]);
  return { data, error, retry: () => setAttempt(n=>n+1) };
}
