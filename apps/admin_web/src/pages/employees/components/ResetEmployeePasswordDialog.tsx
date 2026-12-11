import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';

import { PasswordField } from '../../../components/PasswordField';
import type { EmployeeManagementListRow } from '../../../types/employeeManagement';

type ResetEmployeePasswordDialogProps = {
  open: boolean;
  saving: boolean;
  employee: EmployeeManagementListRow | null;
  password: string;
  confirmPassword: string;
  formError: string;
  onClose: () => void;
  onSubmit: () => void;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
};

export function ResetEmployeePasswordDialog({
  open,
  saving,
  employee,
  password,
  confirmPassword,
  formError,
  onClose,
  onSubmit,
  onPasswordChange,
  onConfirmPasswordChange,
}: ResetEmployeePasswordDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Reset Employee Password</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          {employee ? (
            <Alert severity="info">
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {employee.employee_name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {employee.employee_code} · {employee.role.replaceAll('_', ' ')}
              </Typography>
            </Alert>
          ) : null}
          {formError ? <Alert severity="error">{formError}</Alert> : null}
          <PasswordField
            label="New Password"
            value={password}
            onChange={onPasswordChange}
            required
            autoComplete="new-password"
          />
          <PasswordField
            label="Confirm Password"
            value={confirmPassword}
            onChange={onConfirmPasswordChange}
            required
            autoComplete="new-password"
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="contained" onClick={onSubmit} disabled={saving}>
          {saving ? 'Saving...' : 'Reset Password'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
