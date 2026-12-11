import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

export type UpcomingOrder = {
  order_id: string; order_batch_id: string; order_number: string; customer_name: string;
  current_stage: string | null; customer_mobile: string | null; order_status: string | null;
  branch_name: string; service_name: string; current_stage_name: string; expected_at: string | null;
};
type Result = { count: number; from_date?: string; through_date?: string; rows: UpcomingOrder[] };
type Scope = { branchId: string; service: string; stage: string; priority: string; search: string };

export function useUpcomingDeliveries({branchId,service,stage,priority,search}: Scope, page: number, size: number, refresh?: string | null, orderQuery = '') {
  const [data,setData] = useState<Result | null>(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const response = orderQuery
          ? await supabase.rpc('operations_delivery_order_search', {p_query: orderQuery, p_page: page, p_size: size})
          : await supabase.rpc('operations_upcoming_deliveries',{
          p_branch: branchId && branchId !== 'all' ? branchId : null, p_service: service || null,
          p_stage: stage || null, p_priority: priority || null, p_search: search || null, p_page: page, p_size: size,
        });
        if (response.error) throw Error(response.error.message);
        if (active) { setData(response.data as Result); setError(''); }
      } catch (e) {
        if (active) { setData(null); setError(String(e)); }
      } finally { pending = false; }
    }
    setData(null); setError(''); void load();
    const refreshVisible = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(refreshVisible,60000);
    document.addEventListener('visibilitychange',refreshVisible);
    return () => { active=false; window.clearInterval(timer); document.removeEventListener('visibilitychange',refreshVisible); };
  },[branchId,service,stage,priority,search,page,size,retry,refresh,orderQuery]);
  return {data,error,reload:()=>setRetry(n=>n+1)};
}
