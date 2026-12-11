import { Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';

import type { EmployeeManagementListRow } from '../../../types/employeeManagement';

type EmployeeListTableProps = {
  rows: EmployeeManagementListRow[];
  canEdit: boolean;
  canResetPasswords: boolean;
  onEdit: (row: EmployeeManagementListRow) => void;
  onResetPassword: (row: EmployeeManagementListRow) => void;
};

export function EmployeeListTable({ rows, canEdit, canResetPasswords, onEdit, onResetPassword }: EmployeeListTableProps) {
  return (
    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Email</TableCell>
            <TableCell>Mobile</TableCell>
            <TableCell>Role</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length > 0 ? (
            rows.map((row) => (
              <TableRow key={row.id} hover>
                <TableCell sx={{ fontWeight: 700 }}>{row.employee_code}</TableCell>
                <TableCell>{row.employee_name}</TableCell>
                <TableCell>{row.email ?? '—'}</TableCell>
                <TableCell>{row.mobile ?? '—'}</TableCell>
                <TableCell sx={{ textTransform: 'capitalize' }}>{row.role.replaceAll('_', ' ')}</TableCell>
                <TableCell>{row.branch_name ?? '—'}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={row.is_active ? 'success' : 'default'}
                    variant={row.is_active ? 'filled' : 'outlined'}
                    label={row.is_active ? 'Active' : 'Inactive'}
                  />
                </TableCell>
                <TableCell>
                  <Stack direction="row" spacing={1}>
                    {canEdit ? (
                      <Button size="small" variant="outlined" onClick={() => onEdit(row)}>
                        Edit
                      </Button>
                    ) : null}
                    {canResetPasswords ? (
                      <Button size="small" variant="outlined" onClick={() => onResetPassword(row)}>
                        Reset Password
                      </Button>
                    ) : null}
                  </Stack>
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={8}>
                <Box sx={{ py: 4, textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary">
                    No employees found.
                  </Typography>
                </Box>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
