import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';

import { PasswordField } from '../../../components/PasswordField';
import type { EmployeeManagementBranch, EmployeeManagementFormState, EmployeeCreateRole } from '../../../types/employeeManagement';

type AddEmployeeDialogProps = {
  open: boolean;
  saving: boolean;
  isOwner: boolean;
  title: string;
  submitLabel: string;
  branchOptions: EmployeeManagementBranch[];
  branchLockedLabel: string;
  roleOptions: Array<{ value: EmployeeCreateRole; label: string }>;
  form: EmployeeManagementFormState;
  formError: string;
  infoMessage: string;
  showPasswordFields: boolean;
  employeeCodeLocked?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onFieldChange: <K extends keyof EmployeeManagementFormState>(field: K, value: EmployeeManagementFormState[K]) => void;
};

export function AddEmployeeDialog({
  open,
  saving,
  isOwner,
  title,
  submitLabel,
  branchOptions,
  branchLockedLabel,
  roleOptions,
  form,
  formError,
  infoMessage,
  showPasswordFields,
  employeeCodeLocked = false,
  onClose,
  onSubmit,
  onFieldChange,
}: AddEmployeeDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          {infoMessage ? <Alert severity="info">{infoMessage}</Alert> : null}
          {formError ? <Alert severity="error">{formError}</Alert> : null}

          <TextField
            label="Employee Name"
            value={form.employeeName}
            onChange={(event) => onFieldChange('employeeName', event.target.value)}
            fullWidth
          />

          <TextField
            label="Employee Code"
            value={form.employeeCode}
            onChange={(event) => onFieldChange('employeeCode', event.target.value)}
            fullWidth
            slotProps={{
              input: {
                readOnly: employeeCodeLocked,
              },
            }}
          />

          <TextField
            label="Email"
            type="email"
            value={form.email}
            onChange={(event) => onFieldChange('email', event.target.value)}
            helperText="Optional for login; kept for employee contact details."
            fullWidth
          />

          <TextField
            label="Mobile"
            value={form.mobile}
            onChange={(event) => onFieldChange('mobile', event.target.value)}
            fullWidth
          />

          <FormControl fullWidth>
            <InputLabel id="employee-branch-label">Branch</InputLabel>
            <Select
              labelId="employee-branch-label"
              label="Branch"
              value={form.branchId}
              disabled={!isOwner}
              onChange={(event) => onFieldChange('branchId', String(event.target.value))}
            >
              {branchOptions.map((branch) => (
                <MenuItem key={branch.id} value={branch.id}>
                  {branch.branch_name}
                </MenuItem>
              ))}
            </Select>
            {!isOwner ? <FormHelperText>{branchLockedLabel}</FormHelperText> : null}
          </FormControl>

          <FormControl fullWidth>
            <InputLabel id="employee-role-label">Role</InputLabel>
            <Select
              labelId="employee-role-label"
              label="Role"
              value={form.role}
              onChange={(event) => onFieldChange('role', String(event.target.value) as EmployeeCreateRole)}
            >
              {roleOptions.map((role) => (
                <MenuItem key={role.value} value={role.value}>
                  {role.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {showPasswordFields ? (
            <>
              <PasswordField
                label="Temporary Password"
                value={form.temporaryPassword}
                onChange={(value) => onFieldChange('temporaryPassword', value)}
                autoComplete="new-password"
              />

              <PasswordField
                label="Confirm Password"
                value={form.confirmPassword}
                onChange={(value) => onFieldChange('confirmPassword', value)}
                autoComplete="new-password"
              />
            </>
          ) : null}

          <FormControlLabel
            control={
              <Switch
                checked={form.isActive}
                onChange={(event) => onFieldChange('isActive', event.target.checked)}
              />
            }
            label="Active Status"
          />

          {!isOwner ? (
            <Box sx={{ borderRadius: 1, bgcolor: 'action.hover', px: 1.5, py: 1 }}>
              <Typography variant="caption" color="text.secondary">
                The branch is locked to your assigned branch.
              </Typography>
            </Box>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="contained" onClick={onSubmit} disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
