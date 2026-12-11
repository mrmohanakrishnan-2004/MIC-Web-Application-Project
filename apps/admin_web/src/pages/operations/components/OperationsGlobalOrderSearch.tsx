import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  InputAdornment,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  Typography,
} from '@mui/material';

import { searchOperationsGlobalOrders, type OperationsGlobalOrderSearchResult } from '../../../services/operationsService';
import type { ActiveOrder } from '../../../types/operations';
import OperationsOrderDetailsDrawer from '../OperationsOrderDetailsDrawer';
import PaymentManagement from '../PaymentManagement';

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);

const label = (value: string | null | undefined) =>
  value ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '-';

const toActiveOrder = (row: OperationsGlobalOrderSearchResult): ActiveOrder => ({
  order_id: row.orderId,
  order_batch_id: row.orderBatchId,
  order_number: row.orderNumber,
  customer_name: row.customerName,
  branch_id: row.branchId,
  branch_name: row.branchName,
  created_at: row.createdAt,
  service_id: null,
  service_code: row.serviceCode,
  service_name: row.serviceName,
  order_status: row.orderStatus,
  confirmed_at: null,
  delivery_type: null,
  transfer_status: null,
  current_stage: row.currentStage,
  is_express: row.isExpress,
  elapsed_minutes: null,
  total_garments: row.totalPieces,
  stage_id: null,
  current_stage_name: row.currentStage,
  stage_started_at: null,
  minutes_in_current_stage: 0,
  expected_duration_minutes: 0,
  is_waiting_too_long: false,
  assigned_staff_id: null,
  assigned_staff_name: null,
  expected_delivery_at: null,
  is_delayed: false,
  priority: 'normal',
  open_alert_count: 0,
  has_count_mismatch: false,
  has_missing_garment: false,
});

export default function OperationsGlobalOrderSearch() {
  const [query, setQuery] = useState('');
  const [paymentOrder, setPaymentOrder] = useState<OperationsGlobalOrderSearchResult | null>(null);
  const [rows, setRows] = useState<OperationsGlobalOrderSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<ActiveOrder | null>(null);
  const [page, setPage] = useState(0);
  const pageSize = 30;

  const totalCount = useMemo(() => rows[0]?.totalCount ?? 0, [rows]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const term = query.trim();
    setHasSearched(true);
    setError(null);

    if (term.length < 2) {
      setRows([]);
      setError('Enter at least two characters.');
      return;
    }

    setLoading(true);
    try {
      setPage(0);
      setRows(await searchOperationsGlobalOrders(term, 1, pageSize));
    } catch (nextError) {
      setRows([]);
      setError(nextError instanceof Error ? nextError.message : 'Unable to search orders.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 3 }}>
      <Box component="form" onSubmit={handleSubmit}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.25} sx={{ alignItems: { md: 'center' } }}>
          <TextField
            fullWidth
            size="small"
            label="Global Order Search"
            placeholder="Search CM1, CM2, TN, Franchise, order ID, customer or mobile"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Button type="submit" variant="contained" disabled={loading} sx={{ minWidth: 116 }}>
            {loading ? <CircularProgress size={20} color="inherit" /> : 'Search'}
          </Button>
        </Stack>
      </Box>

      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        Searches across CM1, CM2, TN and Franchise orders. Open any result to verify payment, correct the payment type, or update historical delivery/payment dates.
      </Typography>

      {error ? (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {error}
        </Alert>
      ) : null}

      {rows.length > 0 ? (
        <TablePagination
          component="div"
          count={totalCount}
          page={page}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[pageSize]}
          onPageChange={async (_event, nextPage) => {
            const term = query.trim();
            setLoading(true);
            setError(null);
            try {
              setRows(await searchOperationsGlobalOrders(term, nextPage + 1, pageSize));
              setPage(nextPage);
            } catch (nextError) {
              setRows([]);
              setError(nextError instanceof Error ? nextError.message : 'Unable to search orders.');
            } finally {
              setLoading(false);
            }
          }}
        />
      ) : null}

      {hasSearched && !loading && !error ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.25 }}>
          {rows.length === 0
            ? 'No matching orders found.'
            : `Showing ${rows.length}${totalCount > rows.length ? ` of ${totalCount}` : ''} matching orders.`}
        </Typography>
      ) : null}

      {rows.length > 0 ? (
        <Box sx={{ mt: 1.5, overflowX: 'auto' }}>
          <Table size="small" aria-label="Operations global order search results" sx={{ minWidth: 920 }}>
            <TableHead>
              <TableRow>
                <TableCell>Order / Batch</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Branch</TableCell>
                <TableCell>Service</TableCell>
                <TableCell>Stage</TableCell>
                <TableCell align="right">Pieces</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Paid</TableCell>
                <TableCell align="right">Due</TableCell>
                <TableCell>Type</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.resultType}-${row.orderId}`} hover>
                  <TableCell>
                    <Stack spacing={0.4} sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 800 }}>
                        {row.orderNumber}
                      </Typography>
                      {row.isExpress ? (
                        <Chip
                          size="small"
                          label="EXPRESS"
                          color="warning"
                          sx={{ width: 'fit-content', fontWeight: 800 }}
                        />
                      ) : null}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {row.batchNumber ?? row.orderBatchId}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{row.customerName}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {row.customerMobile || row.customerAlternateMobile || '-'}
                    </Typography>
                  </TableCell>
                  <TableCell>{row.branchName}</TableCell>
                  <TableCell>{row.serviceName ?? row.serviceCode ?? '-'}</TableCell>
                  <TableCell>{label(row.currentStage ?? row.orderStatus ?? row.batchStatus)}</TableCell>
                  <TableCell align="right">{row.totalPieces}</TableCell>
                  <TableCell align="right">{formatCurrency(row.grandTotal)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.totalPaid)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.balanceAmount)}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={row.isHistorical ? 'Historical' : 'Current'}
                      color={row.isHistorical ? 'default' : 'primary'}
                      variant={row.isHistorical ? 'outlined' : 'filled'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => setPaymentOrder(row)}>Manage payment</Button>
                    <Button
                      size="small"
                      startIcon={<VisibilityRoundedIcon fontSize="small" />}
                      onClick={() => setSelectedOrder(toActiveOrder(row))}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      ) : null}

      <OperationsOrderDetailsDrawer
        order={selectedOrder}
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
      />
      {paymentOrder && <PaymentManagement key={paymentOrder.orderId} orderId={paymentOrder.orderId} orderLabel={paymentOrder.orderNumber} branch={paymentOrder.branchName} customer={paymentOrder.customerName} onClose={() => setPaymentOrder(null)} />}
    </Paper>
  );
}
