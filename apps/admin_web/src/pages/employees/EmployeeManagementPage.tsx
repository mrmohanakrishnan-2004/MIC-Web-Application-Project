import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  Paper,
  Snackbar,
  Stack,
  Typography,
} from '@mui/material';

import { useAuth } from '../../auth/AuthProvider';
import { AddEmployeeDialog } from './components/AddEmployeeDialog';
import { EmployeeListTable } from './components/EmployeeListTable';
import { ResetEmployeePasswordDialog } from './components/ResetEmployeePasswordDialog';
import {
  createEmployeeUser,
  fetchActiveBranches,
  fetchEmployeeList,
  normalizeEmployeeCode,
  resetEmployeePassword,
  updateEmployeeUser,
} from '../../services/employeeManagementService';
import type {
  EmployeeCreateRole,
  EmployeeManagementBranch,
  EmployeeManagementFormState,
  EmployeeManagementListRow,
} from '../../types/employeeManagement';
import { normalizeMobile } from '../../services/customerService';

const ownerRoleOptions: Array<{ value: EmployeeCreateRole; label: string }> = [
  { value: 'admin', label: 'Admin' },
  { value: 'operations_manager', label: 'Operations Manager' },
  { value: 'shopkeeper', label: 'Shopkeeper' },
  { value: 'washing_staff', label: 'Washing Staff' },
  { value: 'ironing_staff', label: 'Ironing Staff' },
  { value: 'delivery_person', label: 'Delivery Person' },
];

const adminRoleOptions: Array<{ value: EmployeeCreateRole; label: string }> = [
  { value: 'shopkeeper', label: 'Shopkeeper' },
  { value: 'washing_staff', label: 'Washing Staff' },
  { value: 'ironing_staff', label: 'Ironing Staff' },
  { value: 'delivery_person', label: 'Delivery Person' },
];

const emptyForm: EmployeeManagementFormState = {
  employeeName: '',
  employeeCode: '',
  email: '',
  mobile: '',
  branchId: '',
  role: '',
  temporaryPassword: '',
  confirmPassword: '',
  isActive: true,
};

const passwordStrengthIssues = (password: string) => {
  const issues: string[] = [];
  if (password.length < 10) issues.push('at least 10 characters');
  if (!/[A-Z]/.test(password)) issues.push('one uppercase letter');
  if (!/[a-z]/.test(password)) issues.push('one lowercase letter');
  if (!/[0-9]/.test(password)) issues.push('one number');
  if (!/[^A-Za-z0-9]/.test(password)) issues.push('one symbol');
  return issues;
};

const normalizeEmail = (value: string) => value.trim().toLowerCase();

export default function EmployeeManagementPage() {
  const { employee } = useAuth();
  const isOwner = employee?.role === 'owner';
  const isAdmin = employee?.role === 'admin';
  const roleOptions = isOwner ? ownerRoleOptions : adminRoleOptions;

  const [branches, setBranches] = useState<EmployeeManagementBranch[]>([]);
  const [employees, setEmployees] = useState<EmployeeManagementListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<'create' | 'edit'>('create');
  const [dialogSaving, setDialogSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [editingEmployee, setEditingEmployee] = useState<EmployeeManagementListRow | null>(null);
  const [resetPasswordOpen, setResetPasswordOpen] = useState(false);
  const [resetPasswordSaving, setResetPasswordSaving] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState('');
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState('');
  const [form, setForm] = useState<EmployeeManagementFormState>(emptyForm);

  const currentBranchLabel = useMemo(() => {
    if (!employee?.branch_id) return employee?.branch_name ?? 'Assigned branch';
    return employee.branch_name ?? 'Assigned branch';
  }, [employee?.branch_id, employee?.branch_name]);

  const branchOptions = useMemo(() => {
    if (isOwner) return branches;
    if (employee?.branch_id && currentBranchLabel) {
      return [{ id: employee.branch_id, branch_name: currentBranchLabel }];
    }
    return branches.slice(0, 1);
  }, [branches, currentBranchLabel, employee?.branch_id, isOwner]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const [branchRows, employeeRows] = await Promise.all([
        fetchActiveBranches(),
        fetchEmployeeList({
          branchId: isAdmin && employee?.branch_id ? employee.branch_id : null,
        }),
      ]);
      setBranches(branchRows);
      setEmployees(employeeRows);
      if (isAdmin && employee?.branch_id) {
        setForm((current) => (current.branchId ? current : { ...current, branchId: employee.branch_id ?? '' }));
      }
    } catch (err) {
      setPageError((err as { message?: string }).message ?? 'Unable to load employee management data.');
    } finally {
      setLoading(false);
    }
  }, [employee?.branch_id, isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (isOwner) return;
    if (!employee?.branch_id) return;
    setForm((current) => (current.branchId ? current : { ...current, branchId: employee.branch_id ?? '' }));
  }, [employee?.branch_id, isOwner]);

  const resetForm = useCallback(() => {
    setForm({
      ...emptyForm,
      branchId: isOwner ? '' : employee?.branch_id ?? '',
    });
    setDialogError('');
  }, [employee?.branch_id, isOwner]);

  const openCreateDialog = () => {
    setDialogMode('create');
    setEditingEmployee(null);
    resetForm();
    setDialogError('');
    setDialogOpen(true);
  };

  const openEditDialog = (row: EmployeeManagementListRow) => {
    setDialogMode('edit');
    setEditingEmployee(row);
    setForm({
      employeeName: row.employee_name,
      employeeCode: row.employee_code,
      email: row.email ?? '',
      mobile: row.mobile ?? '',
      branchId: row.branch_id ?? employee?.branch_id ?? '',
      role: row.role as EmployeeCreateRole,
      temporaryPassword: '',
      confirmPassword: '',
      isActive: row.is_active,
    });
    setDialogError('');
    setDialogOpen(true);
  };

  const openResetPasswordDialog = (row: EmployeeManagementListRow) => {
    setEditingEmployee(row);
    setResetPasswordValue('');
    setResetPasswordConfirm('');
    setResetPasswordError('');
    setResetPasswordOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    resetForm();
    setDialogMode('create');
    setEditingEmployee(null);
  };

  const validateForm = () => {
    const employeeName = form.employeeName.trim();
    const employeeCode = normalizeEmployeeCode(form.employeeCode);
    const email = normalizeEmail(form.email);
    const mobile = normalizeMobile(form.mobile);
    const selectedRole = String(form.role).trim().toLowerCase();
    const selectedBranchId = String(form.branchId).trim();
    const password = form.temporaryPassword;
    const confirmPassword = form.confirmPassword;

    if (!employeeName) return 'Employee name is required.';
    if (!employeeCode) return 'Employee code is required.';
    if (selectedRole === 'owner' && !email) {
      return 'Email is required for owner accounts.';
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
    if (!mobile || mobile.length !== 10) return 'Enter a valid 10-digit mobile number.';
    if (!selectedBranchId) return isOwner ? 'Select an active branch.' : 'Assigned branch is required.';
    if (!selectedRole) return 'Select a role.';

    if (isOwner) {
      if (!ownerRoleOptions.some((role) => role.value === selectedRole)) return 'Invalid role selected.';
    } else if (isAdmin) {
      if (!adminRoleOptions.some((role) => role.value === selectedRole)) return 'Invalid role selected.';
      if (employee?.branch_id && selectedBranchId !== employee.branch_id) {
        return 'Admin branch selection is locked to the assigned branch.';
      }
    }

    if (dialogMode === 'create') {
      if (!password) return 'Temporary password is required.';
      const issues = passwordStrengthIssues(password);
      if (issues.length > 0) return `Temporary password must include ${issues.join(', ')}.`;
      if (password !== confirmPassword) return 'Password and confirmation do not match.';
    }

    return null;
  };

  const handleSubmit = async () => {
    const validationError = validateForm();
    if (validationError) {
      setDialogError(validationError);
      return;
    }

    setDialogSaving(true);
    setDialogError('');
    try {
      const selectedRole = String(form.role).trim().toLowerCase() as EmployeeCreateRole;
      const selectedBranchId = String(form.branchId).trim();
      if (dialogMode === 'edit' && editingEmployee) {
        const updated = await updateEmployeeUser({
          employeeId: editingEmployee.id,
          employeeName: form.employeeName.trim(),
          employeeCode: normalizeEmployeeCode(form.employeeCode),
          email: normalizeEmail(form.email) || undefined,
          mobile: normalizeMobile(form.mobile),
          branchId: selectedBranchId,
          role: selectedRole as EmployeeCreateRole,
          isActive: form.isActive,
        });
        setSuccessMessage(`Employee ${updated.employee_name} updated successfully.`);
      } else {
        const created = await createEmployeeUser({
          employeeName: form.employeeName.trim(),
          employeeCode: normalizeEmployeeCode(form.employeeCode),
          email: normalizeEmail(form.email) || undefined,
          mobile: normalizeMobile(form.mobile),
          branchId: selectedBranchId,
          role: selectedRole as EmployeeCreateRole,
          temporaryPassword: form.temporaryPassword,
          isActive: form.isActive,
        });

        setSuccessMessage(`Employee ${created.employee_name} created successfully.`);
      }
      setDialogOpen(false);
      resetForm();
      setDialogMode('create');
      setEditingEmployee(null);
      await loadData().catch((err) => {
        setPageError((err as { message?: string }).message ?? 'Employee saved, but the list could not be refreshed.');
      });
    } catch (err) {
      setDialogError((err as { message?: string }).message ?? 'Unable to save employee.');
    } finally {
      setDialogSaving(false);
    }
  };

  const validateResetPassword = () => {
    if (!editingEmployee) return 'No employee selected.';
    if (!resetPasswordValue) return 'New password is required.';
    const issues = passwordStrengthIssues(resetPasswordValue);
    if (issues.length > 0) return `New password must include ${issues.join(', ')}.`;
    if (resetPasswordValue !== resetPasswordConfirm) return 'Password and confirmation do not match.';
    return null;
  };

  const handleResetPassword = async () => {
    const validationError = validateResetPassword();
    if (validationError) {
      setResetPasswordError(validationError);
      return;
    }

    setResetPasswordSaving(true);
    setResetPasswordError('');
    try {
      if (!editingEmployee) throw new Error('No employee selected.');
      await resetEmployeePassword({
        employeeId: editingEmployee.id,
        newPassword: resetPasswordValue,
      });
      setSuccessMessage(`Password reset for ${editingEmployee.employee_name}.`);
      setResetPasswordOpen(false);
      setEditingEmployee(null);
    } catch (err) {
      setResetPasswordError((err as { message?: string }).message ?? 'Unable to reset password.');
    } finally {
      setResetPasswordSaving(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, lg: 3 }, width: '100%', boxSizing: 'border-box' }}>
      <Stack spacing={2}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, alignItems: 'flex-start' }}>
          <Box>
            <Typography variant="overline" color="text.secondary">
              Employee Management
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, lineHeight: 1.1 }}>
              Manage employee login credentials
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Create secure employee logins with role and branch controls.
            </Typography>
          </Box>

          <Button variant="contained" onClick={openCreateDialog}>
            Add Employee
          </Button>
        </Box>

        {pageError ? <Alert severity="error">{pageError}</Alert> : null}

        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Stack spacing={1}>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              Employees
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isOwner
                ? 'Owner sees employees across all active branches.'
                : 'Admin sees employees in the assigned branch only.'}
            </Typography>
            <Divider />
            {loading ? (
              <Box sx={{ minHeight: 200, display: 'grid', placeItems: 'center' }}>
                <CircularProgress />
              </Box>
            ) : (
              <EmployeeListTable
                rows={employees}
                canEdit={Boolean(isOwner || isAdmin)}
                canResetPasswords={Boolean(isOwner)}
                onEdit={openEditDialog}
                onResetPassword={openResetPasswordDialog}
              />
            )}
          </Stack>
        </Paper>
      </Stack>

      <AddEmployeeDialog
        open={dialogOpen}
        saving={dialogSaving}
        isOwner={isOwner}
        title={dialogMode === 'create' ? 'Add Employee' : 'Edit Employee'}
        submitLabel={dialogMode === 'create' ? 'Create Employee' : 'Save Changes'}
        branchOptions={branchOptions}
        branchLockedLabel={currentBranchLabel}
        roleOptions={roleOptions}
        form={form}
        formError={dialogError}
        infoMessage={isAdmin ? 'Branch is locked to your assigned branch.' : ''}
        showPasswordFields={dialogMode === 'create'}
        employeeCodeLocked={dialogMode === 'edit'}
        onClose={closeDialog}
        onSubmit={() => void handleSubmit()}
        onFieldChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))}
      />

      <ResetEmployeePasswordDialog
        open={resetPasswordOpen}
        saving={resetPasswordSaving}
        employee={editingEmployee}
        password={resetPasswordValue}
        confirmPassword={resetPasswordConfirm}
        formError={resetPasswordError}
        onClose={() => {
          setResetPasswordOpen(false);
          setEditingEmployee(null);
          setResetPasswordError('');
        }}
        onSubmit={() => void handleResetPassword()}
        onPasswordChange={setResetPasswordValue}
        onConfirmPasswordChange={setResetPasswordConfirm}
      />

      <Snackbar
        open={Boolean(successMessage)}
        autoHideDuration={4000}
        onClose={() => setSuccessMessage('')}
        message={successMessage}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
  );
}
