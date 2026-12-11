import { useCallback, useEffect, useState } from 'react';
import {
  createStagingIntegrationTest,
  deleteStagingIntegrationTest,
  listStagingIntegrationTests,
  updateStagingIntegrationTest,
} from './stagingIntegrationTest.service';
import type {
  StagingIntegrationTestRow,
  StagingIntegrationTestStatus,
} from './stagingIntegrationTest.types';

export function useStagingIntegrationTest() {
  const [rows, setRows] = useState<StagingIntegrationTestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listStagingIntegrationTests();
      setRows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staging integration tests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(async (message: string) => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await createStagingIntegrationTest({ message });
      setSuccess('Test record created.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create test record.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const update = useCallback(async (id: string, message: string, status: StagingIntegrationTestStatus) => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await updateStagingIntegrationTest({ id, message, status });
      setSuccess('Test record updated.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update test record.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const remove = useCallback(async (id: string) => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await deleteStagingIntegrationTest(id);
      setSuccess('Test record deleted.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete test record.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  return {
    rows,
    loading,
    error,
    success,
    setError,
    setSuccess,
    refresh,
    create,
    update,
    remove,
  };
}
