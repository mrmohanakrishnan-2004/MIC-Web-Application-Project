import { supabase } from '../lib/supabase';
import { normalizeMobile } from './customerService';
import type {
  CreateEmployeeUserRequest,
  CreateEmployeeUserResponse,
  EmployeeManagementBranch,
  EmployeeManagementListFilters,
  EmployeeManagementErrorBody,
  EmployeeManagementListRow,
  ResetEmployeePasswordRequest,
  UpdateEmployeeUserRequest,
} from '../types/employeeManagement';

export class EmployeeManagementError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'EmployeeManagementError';
    this.code = code;
  }
}

const normalizeEmail = (value: string) => value.trim().toLowerCase();
const normalizeSearch = (value?: string | null) => {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
};

export const normalizeEmployeeCode = (value: string) => value.trim().toUpperCase().replace(/\s+/g, '');

export const normalizeEmployeeMobile = (value: string) => {
  const digits = normalizeMobile(value);
  return /^\d{10}$/.test(digits) ? `+91${digits}` : '';
};

export const generateEmployeeUsername = (employeeCode: string) =>
  `emp_${normalizeEmployeeCode(employeeCode).toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

const parseFunctionError = async (error: unknown) => {
  const maybeError = error as { context?: Response; message?: string };
  if (maybeError?.context) {
    try {
      const body = (await maybeError.context.clone().json()) as Partial<EmployeeManagementErrorBody> | null;
      if (body?.error?.code && body?.error?.message) {
        return body.error;
      }
    } catch {
      // fall through
    }
  }

  return {
    code: 'INTERNAL_ERROR',
    message: maybeError?.message ?? 'Unable to complete request',
  } as const;
};

export async function fetchActiveBranches(): Promise<EmployeeManagementBranch[]> {
  const { data, error } = await supabase
    .from('branches')
    .select('id, branch_name')
    .eq('is_active', true)
    .order('branch_name');

  if (error) throw error;

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ''),
    branch_name: String(row.branch_name ?? ''),
  }));
}

export async function fetchEmployeeList(filters: EmployeeManagementListFilters = {}): Promise<EmployeeManagementListRow[]> {
  const { data, error } = await supabase.rpc('employee_management_list', {
    p_search: normalizeSearch(filters.search),
    p_branch_id: filters.branchId ?? null,
    p_role: normalizeSearch(filters.role),
    p_is_active: filters.isActive ?? null,
  });

  if (error) throw error;

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
    return {
      id: String(row.id ?? ''),
      employee_code: String(row.employee_code ?? ''),
      employee_name: String(row.employee_name ?? ''),
      email: row.email == null ? null : String(row.email),
      mobile: row.mobile == null ? null : String(row.mobile),
      role: String(row.role ?? ''),
      branch_id: row.branch_id == null ? null : String(row.branch_id),
      branch_name: row.branch_name == null ? null : String(row.branch_name),
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at ?? ''),
    };
  });
}

export async function createEmployeeUser(payload: CreateEmployeeUserRequest) {
  const normalizedEmail = normalizeEmail(payload.email ?? '');
  const normalizedCode = normalizeEmployeeCode(payload.employeeCode);
  const normalizedMobile = normalizeMobile(payload.mobile);

  const { data, error } = await supabase.functions.invoke<CreateEmployeeUserResponse>('create-employee-user', {
    body: {
      employeeName: payload.employeeName.trim(),
      employeeCode: normalizedCode,
      email: normalizedEmail || undefined,
      mobile: normalizedMobile,
      branchId: payload.branchId,
      role: payload.role,
      temporaryPassword: payload.temporaryPassword,
      isActive: payload.isActive,
    },
  });

  if (error) {
    const parsed = await parseFunctionError(error);
    throw new EmployeeManagementError(parsed.code, parsed.message);
  }

  if ((data as unknown as { error?: { code?: string; message?: string } } | null | undefined)?.error) {
    const responseError = (data as unknown as { error: { code: string; message: string } }).error;
    throw new EmployeeManagementError(responseError.code, responseError.message);
  }

  if (!data?.employee) {
    throw new EmployeeManagementError('INTERNAL_ERROR', 'Unable to create employee');
  }

  return data.employee;
}

export async function updateEmployeeUser(payload: UpdateEmployeeUserRequest) {
  const normalizedEmail = normalizeEmail(payload.email ?? '');
  const normalizedCode = normalizeEmployeeCode(payload.employeeCode);
  const normalizedMobile = normalizeMobile(payload.mobile);

  const { data, error } = await supabase.functions.invoke<CreateEmployeeUserResponse>('create-employee-user', {
    body: {
      action: 'update',
      employeeId: payload.employeeId,
      employeeName: payload.employeeName.trim(),
      employeeCode: normalizedCode,
      email: normalizedEmail || undefined,
      mobile: normalizedMobile,
      branchId: payload.branchId,
      role: payload.role,
      isActive: payload.isActive,
    },
  });

  if (error) {
    const parsed = await parseFunctionError(error);
    throw new EmployeeManagementError(parsed.code, parsed.message);
  }

  if ((data as unknown as { error?: { code?: string; message?: string } } | null | undefined)?.error) {
    const responseError = (data as unknown as { error: { code: string; message: string } }).error;
    throw new EmployeeManagementError(responseError.code, responseError.message);
  }

  if (!data?.employee) {
    throw new EmployeeManagementError('INTERNAL_ERROR', 'Unable to update employee');
  }

  return data.employee;
}

export async function resetEmployeePassword(payload: ResetEmployeePasswordRequest) {
  const { data, error } = await supabase.functions.invoke<{ ok: true }>('create-employee-user', {
    body: {
      action: 'reset_password',
      employeeId: payload.employeeId,
      newPassword: payload.newPassword,
    },
  });

  if (error) {
    const parsed = await parseFunctionError(error);
    throw new EmployeeManagementError(parsed.code, parsed.message);
  }

  if ((data as unknown as { error?: { code?: string; message?: string } } | null | undefined)?.error) {
    const responseError = (data as unknown as { error: { code: string; message: string } }).error;
    throw new EmployeeManagementError(responseError.code, responseError.message);
  }

  return data;
}
