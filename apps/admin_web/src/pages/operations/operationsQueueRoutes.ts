import type { OperationsDashboardFilterState } from './components/OperationsFilterToolbar';
import type { OperationsQueueKey } from './operationsQueueUtils';

export const queueKeyToPathSegment = (queueKey: OperationsQueueKey) => queueKey;

export const buildOperationsQueuePath = (queueKey: OperationsQueueKey, filters?: Partial<OperationsDashboardFilterState>) => {
  const searchParams = new URLSearchParams();
  if (filters?.dateScope) searchParams.set('dateScope', filters.dateScope);
  if (filters && 'branchId' in filters) {
    searchParams.set('branchId', filters.branchId || 'all');
  }
  if (filters?.service) searchParams.set('service', filters.service);
  if (filters?.stage) searchParams.set('stage', filters.stage);
  if (filters?.priority) searchParams.set('priority', filters.priority);
  if (filters?.search) searchParams.set('search', filters.search);

  const query = searchParams.toString();
  return `/operations/queue/${queueKey}${query ? `?${query}` : ''}`;
};
