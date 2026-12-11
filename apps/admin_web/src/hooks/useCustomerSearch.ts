import { useEffect, useState } from 'react';
import { searchCustomers, normalizeMobile } from '../services/customerService';
import type { CustomerSearchFilters, CustomerSearchResult } from '../types/customer';

export function useCustomerSearch(filters: CustomerSearchFilters, enabled: boolean) {
  const [results, setResults] = useState<CustomerSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const mobile = filters.mobile ? normalizeMobile(filters.mobile) : '';
    const customerCode = filters.customerCode?.trim();
    const customerName = filters.customerName?.trim();
    const shouldSearch = enabled && Boolean(mobile || customerCode || (customerName && customerName.length >= 2));

    if (!shouldSearch) {
      setResults([]);
      setError('');
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const data = await searchCustomers({ mobile, customerCode, customerName });
        if (active) setResults(data);
      } catch (err) {
        if (active) setError((err as { message?: string }).message ?? 'Unable to search customers');
      } finally {
        if (active) setLoading(false);
      }
    }, customerName && customerName.length >= 2 && !mobile && !customerCode ? 300 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filters.mobile, filters.customerCode, filters.customerName, enabled]);

  return { results, loading, error, setResults };
}
