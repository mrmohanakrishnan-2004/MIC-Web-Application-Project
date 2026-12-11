import { Alert, Box, Button, Chip, Paper, TextField, Typography } from '@mui/material';
import type { CustomerSearchResult } from '../../../types/customer';

export function CustomerOrderHeader({
  branchName,
  orderId,
  searchMode,
  searchText,
  selectedCustomer,
  searchLoading,
  searchCompleted,
  searchError,
  searchResultsCount,
  onSearchModeChange,
  onSearchTextChange,
  onAddNew,
  onRefresh,
}: {
  branchName: string;
  orderId: string;
  searchMode: 'mobile' | 'name' | 'code';
  searchText: string;
  selectedCustomer: CustomerSearchResult | null;
  searchLoading: boolean;
  searchCompleted: boolean;
  searchError: string;
  searchResultsCount: number;
  onSearchModeChange: (mode: 'mobile' | 'name' | 'code') => void;
  onSearchTextChange: (value: string) => void;
  onAddNew: () => void;
  onRefresh: () => void;
}) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, p: 1.5 }}>
      <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: '1fr', lg: '1.5fr 1fr' } }}>
        <Box>
          <TextField
            fullWidth
            size="small"
            label={
              searchMode === 'mobile'
                ? 'Search by mobile number'
                : searchMode === 'name'
                  ? 'Search by customer name'
                  : 'Search by customer ID'
            }
            value={searchText}
            onChange={(event) => onSearchTextChange(event.target.value)}
          />
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.25 }}>
            <Button variant={searchMode === 'mobile' ? 'contained' : 'outlined'} onClick={() => onSearchModeChange('mobile')}>New Order</Button>
            <Button variant={searchMode === 'name' ? 'contained' : 'outlined'} onClick={onAddNew}>New Customer</Button>
            <Button variant="outlined" onClick={onRefresh}>Refresh</Button>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
            <Chip label="Mobile" color={searchMode === 'mobile' ? 'primary' : 'default'} onClick={() => onSearchModeChange('mobile')} />
            <Chip label="Name" color={searchMode === 'name' ? 'primary' : 'default'} onClick={() => onSearchModeChange('name')} />
            <Chip label="Customer ID" color={searchMode === 'code' ? 'primary' : 'default'} onClick={() => onSearchModeChange('code')} />
          </Box>
          {searchLoading && <Alert severity="info" sx={{ mt: 1 }}>Searching customers…</Alert>}
          {searchError && <Alert severity="error" sx={{ mt: 1 }}>{searchError}</Alert>}
          {!searchLoading && searchCompleted && searchResultsCount === 0 && <Alert severity="info" sx={{ mt: 1 }}>No customer found</Alert>}
        </Box>

        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' } }}>
          <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary">Customer</Typography>
            <Typography sx={{ fontWeight: 900 }}>{selectedCustomer?.customer_name ?? 'Selected customer appears here'}</Typography>
            <Typography variant="body2" color="text.secondary">{selectedCustomer?.mobile ?? 'Mobile'}</Typography>
          </Paper>
          <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary">Order ID</Typography>
            <Typography sx={{ fontWeight: 900 }}>{orderId}</Typography>
          </Paper>
          <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary">Branch</Typography>
            <Typography sx={{ fontWeight: 900 }}>{branchName}</Typography>
          </Paper>
        </Box>
      </Box>
    </Paper>
  );
}
