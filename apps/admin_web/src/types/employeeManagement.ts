export type EmployeeCreateRole =
  | 'admin'
  | 'operations_manager'
  | 'shopkeeper'
  | 'washing_staff'
  | 'ironing_staff'
  | 'delivery_person';

export type EmployeeManagementBranch = {
  id: string;
  branch_name: string;
};

export type EmployeeManagementListRow = {
  id: string;
  employee_code: string;
  employee_name: string;
  email: string | null;
  mobile: string | null;
  role: string;
  branch_id: string | null;
  branch_name: string | null;
  is_active: boolean;
  created_at: string;
};

export type EmployeeManagementListFilters = {
  search?: string | null;
  branchId?: string | null;
  role?: string | null;
  isActive?: boolean | null;
};

export type EmployeeManagementFormState = {
  employeeName: string;
  employeeCode: string;
  email: string;
  mobile: string;
  branchId: string;
  role: EmployeeCreateRole | '';
  temporaryPassword: string;
  confirmPassword: string;
  isActive: boolean;
};

export type CreateEmployeeUserRequest = {
  employeeName: string;
  employeeCode: string;
  email?: string;
  mobile: string;
  branchId: string;
  role: EmployeeCreateRole;
  temporaryPassword: string;
  isActive: boolean;
};

export type UpdateEmployeeUserRequest = {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  email?: string;
  mobile: string;
  branchId: string;
  role: EmployeeCreateRole;
  isActive: boolean;
};

export type ResetEmployeePasswordRequest = {
  employeeId: string;
  newPassword: string;
};

export type CreateEmployeeUserResponse = {
  employee: {
    id: string;
    employee_name: string;
    employee_code: string;
    email: string | null;
    mobile: string | null;
    role: string;
    branch_id: string | null;
    is_active: boolean;
    auth_user_id: string;
    branch_name: string | null;
  };
};

export type EmployeeManagementErrorCode =
  | 'UNAUTHORIZED'
  | 'INACTIVE_CALLER'
  | 'FORBIDDEN_ROLE'
  | 'INVALID_BRANCH'
  | 'INVALID_ROLE'
  | 'INVALID_INPUT'
  | 'DUPLICATE_EMAIL'
  | 'DUPLICATE_MOBILE'
  | 'DUPLICATE_EMPLOYEE_CODE'
  | 'DUPLICATE_USERNAME'
  | 'INVALID_EMPLOYEE'
  | 'PASSWORD_RESET_FAILED'
  | 'WEAK_PASSWORD'
  | 'AUTH_CREATE_FAILED'
  | 'AUTH_UPDATE_FAILED'
  | 'EMPLOYEE_INSERT_FAILED'
  | 'EMPLOYEE_UPDATE_FAILED'
  | 'INTERNAL_ERROR';

export type EmployeeManagementErrorBody = {
  error: {
    code: EmployeeManagementErrorCode;
    message: string;
  };
};
