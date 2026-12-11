import { supabase } from '../../lib/supabase';
import type {
  StagingIntegrationTestCreateInput,
  StagingIntegrationTestDeleteResult,
  StagingIntegrationTestRow,
  StagingIntegrationTestUpdateInput,
} from './stagingIntegrationTest.types';

const firstRow = <T,>(data: unknown, rpcName: string): T => {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error(`${rpcName} returned no data`);
  return row as T;
};

const isStagingIntegrationTestStatus = (value: unknown): value is StagingIntegrationTestRow['status'] =>
  value === 'active' || value === 'completed';

const isStagingIntegrationTestRow = (value: unknown): value is StagingIntegrationTestRow => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.message === 'string' &&
    isStagingIntegrationTestStatus(row.status) &&
    typeof row.created_by === 'string' &&
    typeof row.created_at === 'string' &&
    typeof row.updated_at === 'string'
  );
};

export const createStagingIntegrationTest = async (
  input: StagingIntegrationTestCreateInput,
): Promise<StagingIntegrationTestRow> => {
  const result = await supabase.rpc('create_staging_integration_test', {
    p_message: input.message,
  });
  if (result.error) throw result.error;
  return firstRow<StagingIntegrationTestRow>(result.data, 'create_staging_integration_test');
};

export const listStagingIntegrationTests = async (): Promise<StagingIntegrationTestRow[]> => {
  const result = await supabase.rpc('list_staging_integration_tests');
  if (result.error) throw result.error;
  const rows = Array.isArray(result.data) ? result.data : [];
  if (!rows.every(isStagingIntegrationTestRow)) {
    throw new Error('Staging Integration Test returned an unexpected response shape.');
  }
  return rows;
};

export const updateStagingIntegrationTest = async (
  input: StagingIntegrationTestUpdateInput,
): Promise<StagingIntegrationTestRow> => {
  const result = await supabase.rpc('update_staging_integration_test', {
    p_id: input.id,
    p_message: input.message,
    p_status: input.status,
  });
  if (result.error) throw result.error;
  return firstRow<StagingIntegrationTestRow>(result.data, 'update_staging_integration_test');
};

export const deleteStagingIntegrationTest = async (id: string): Promise<StagingIntegrationTestDeleteResult> => {
  const result = await supabase.rpc('delete_staging_integration_test', {
    p_id: id,
  });
  if (result.error) throw result.error;
  return firstRow<StagingIntegrationTestDeleteResult>(result.data, 'delete_staging_integration_test');
};
