import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { searchShopkeeperOrderHistory, type AdvancedOrderSearchFilters, type AdvancedOrderSearchRow } from '../../services/orderService';
import { OrderEditHistorySection } from './order-history/OrderEditHistorySection';

type OrderSearchLocationState = {
  from?: string;
};

type SearchForm = Required<AdvancedOrderSearchFilters>;

const fallbackRoute = '/shopkeeper/orders/new';

const emptyForm: SearchForm = {
  customerCode: '',
  customerName: '',
  mobile: '',
  orderNumber: '',
  dateFrom: '',
  dateTo: '',
  currentStage: '',
  paymentStatus: '',
};

const stageOptions = ['received', 'washing', 'drying', 'dry_cleaning', 'ironing', 'packing', 'ready', 'delivered', 'cancelled'];
const paymentStatusOptions = ['unpaid', 'partially_paid', 'paid'];

const money = (value: number | null) => (value == null || !Number.isFinite(value) ? 'Not Available' : `₹${value.toFixed(2)}`);
const label = (value: string | null | undefined) => value ? value.replaceAll('_', ' ') : 'Not Available';

export default function ShopkeeperOrderSearchPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState<SearchForm>(emptyForm);
  const [rows, setRows] = useState<AdvancedOrderSearchRow[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<AdvancedOrderSearchRow | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const from = (location.state as OrderSearchLocationState | null)?.from;

  const trimmedFilters = useMemo<AdvancedOrderSearchFilters>(() => ({
    customerCode: form.customerCode.trim(),
    customerName: form.customerName.trim(),
    mobile: form.mobile.trim(),
    orderNumber: form.orderNumber.trim(),
    dateFrom: form.dateFrom,
    dateTo: form.dateTo,
    currentStage: form.currentStage,
    paymentStatus: form.paymentStatus,
  }), [form]);

  const hasAnyFilter = Object.values(trimmedFilters).some(Boolean);

  const customerGroups = useMemo(() => {
    const groups = new Map<string, { customerId: string; customerCode: string; customerName: string; mobile: string; rows: AdvancedOrderSearchRow[] }>();
    rows.forEach((row) => {
      const current = groups.get(row.customerId) ?? {
        customerId: row.customerId,
        customerCode: row.customerCode,
        customerName: row.customerName,
        mobile: row.mobile,
        rows: [],
      };
      current.rows.push(row);
      groups.set(row.customerId, current);
    });
    return Array.from(groups.values());
  }, [rows]);

  const visibleRows = selectedCustomerId ? rows.filter((row) => row.customerId === selectedCustomerId) : rows;
  const selectedCustomerSummary = useMemo(() => {
    if (customerGroups.length === 1) return customerGroups[0];
    if (selectedCustomerId) return customerGroups.find((customer) => customer.customerId === selectedCustomerId) ?? null;
    return null;
  }, [customerGroups, selectedCustomerId]);

  const summary = useMemo(() => {
    if (!selectedCustomerSummary) return null;
    const customerRows = selectedCustomerSummary.rows;
    const uniqueOrders = new Set(customerRows.map((row) => row.orderId));
    const activeOrders = customerRows.filter((row) => !['delivered', 'cancelled', 'completed'].includes(row.currentStage) && !['delivered', 'cancelled', 'completed'].includes(row.status));
    const completedOrders = customerRows.filter((row) => ['delivered', 'completed'].includes(row.currentStage) || ['delivered', 'completed'].includes(row.status));
    return {
      totalOrders: uniqueOrders.size,
      activeOrders: activeOrders.length,
      completedOrders: completedOrders.length,
      pendingBalance: customerRows.reduce((sum, row) => sum + (row.balanceAmount ?? 0), 0),
    };
  }, [selectedCustomerSummary]);

  const updateForm = (key: keyof SearchForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const runSearch = async () => {
    if (!hasAnyFilter || loading) return;
    setLoading(true);
    setError('');
    setHasSearched(true);
    setSelectedCustomerId(null);
    try {
      const result = await searchShopkeeperOrderHistory(trimmedFilters);
      setRows(result);
    } catch {
      setRows([]);
      setError('Unable to search customer and order history. Please check the details and try again.');
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setForm(emptyForm);
    setRows([]);
    setSelectedCustomerId(null);
    setSelectedOrder(null);
    setHasSearched(false);
    setError('');
  };

  const goBack = () => {
    navigate(from || fallbackRoute);
  };

  return (
    <Box sx={{ width: '100%', minHeight: '100%', bgcolor: '#f3f6fb', p: { xs: 1.5, md: 2.5 }, boxSizing: 'border-box' }}>
      <Paper variant="outlined" sx={{ width: '100%', maxWidth: 1500, mx: 'auto', p: { xs: 2, md: 3 }, borderRadius: 2, display: 'grid', gap: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', gap: 1.5, flexDirection: { xs: 'column', sm: 'row' } }}>
          <Box>
            <Typography variant="h4" sx={{ fontWeight: 900, lineHeight: 1.1 }}>
              Advanced Customer Search
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.75 }}>
              Search customers and view their active and previous orders.
            </Typography>
          </Box>
          <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={goBack} sx={{ height: 40, alignSelf: { xs: 'flex-start', sm: 'center' } }}>
            Back to New Order
          </Button>
        </Box>

        <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, display: 'grid', gap: 1.25 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1 }}>
            <TextField label="Customer ID" size="small" value={form.customerCode} onChange={(event) => updateForm('customerCode', event.target.value)} />
            <TextField label="Customer Name" size="small" value={form.customerName} onChange={(event) => updateForm('customerName', event.target.value)} />
            <TextField label="Mobile Number" size="small" value={form.mobile} onChange={(event) => updateForm('mobile', event.target.value)} />
            <TextField label="Order ID" size="small" value={form.orderNumber} onChange={(event) => updateForm('orderNumber', event.target.value)} />
            <TextField label="From Date" type="date" size="small" value={form.dateFrom} onChange={(event) => updateForm('dateFrom', event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="To Date" type="date" size="small" value={form.dateTo} onChange={(event) => updateForm('dateTo', event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Current Stage" select size="small" value={form.currentStage} onChange={(event) => updateForm('currentStage', event.target.value)}>
              <MenuItem value="">Any stage</MenuItem>
              {stageOptions.map((stage) => <MenuItem key={stage} value={stage}>{label(stage)}</MenuItem>)}
            </TextField>
            <TextField label="Payment Status" select size="small" value={form.paymentStatus} onChange={(event) => updateForm('paymentStatus', event.target.value)}>
              <MenuItem value="">Any payment status</MenuItem>
              {paymentStatusOptions.map((status) => <MenuItem key={status} value={status}>{label(status)}</MenuItem>)}
            </TextField>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, flexWrap: 'wrap' }}>
            <Button variant="contained" startIcon={<SearchRoundedIcon />} onClick={() => void runSearch()} disabled={!hasAnyFilter || loading}>
              {loading ? 'Searching...' : 'Search Orders'}
            </Button>
            <Button variant="outlined" startIcon={<ClearRoundedIcon />} onClick={clearFilters} disabled={loading}>
              Clear Filters
            </Button>
            <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={goBack}>
              Back to New Order
            </Button>
          </Box>
        </Paper>

        {error && <Alert severity="error">{error}</Alert>}
        {!hasSearched && !loading && (
          <Alert severity="info">Enter at least one search value to find a customer or order.</Alert>
        )}
        {loading && <Alert severity="info">Searching customer and order history...</Alert>}
        {hasSearched && !loading && !error && rows.length === 0 && (
          <Alert severity="info">No customers or orders matched the entered search details.</Alert>
        )}

        {customerGroups.length > 1 && !selectedCustomerId && (
          <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, display: 'grid', gap: 1 }}>
            <Typography sx={{ fontWeight: 900 }}>Matching Customers</Typography>
            <Box sx={{ display: 'grid', gap: 0.75 }}>
              {customerGroups.map((customer) => (
                <Box key={customer.customerId} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'center', p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                  <Box>
                    <Typography sx={{ fontWeight: 800 }}>{customer.customerName}</Typography>
                    <Typography variant="caption" color="text.secondary">{customer.customerCode} · {customer.mobile} · {customer.rows.length} order rows</Typography>
                  </Box>
                  <Button size="small" variant="contained" onClick={() => setSelectedCustomerId(customer.customerId)}>Select Customer</Button>
                </Box>
              ))}
            </Box>
          </Paper>
        )}

        {selectedCustomerSummary && summary && (
          <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
            <Typography sx={{ fontWeight: 900, mb: 1 }}>Customer Summary</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(7, minmax(0, 1fr))' }, gap: 1 }}>
              {[
                ['Customer ID', selectedCustomerSummary.customerCode],
                ['Customer Name', selectedCustomerSummary.customerName],
                ['Mobile Number', selectedCustomerSummary.mobile],
                ['Total Orders', String(summary.totalOrders)],
                ['Active Orders', String(summary.activeOrders)],
                ['Completed / Delivered', String(summary.completedOrders)],
                ['Total Pending Balance', money(summary.pendingBalance)],
              ].map(([title, value]) => (
                <Box key={title} sx={{ p: 1, bgcolor: 'background.default', borderRadius: 1 }}>
                  <Typography variant="caption" color="text.secondary">{title}</Typography>
                  <Typography sx={{ fontWeight: 900 }} noWrap>{value}</Typography>
                </Box>
              ))}
            </Box>
          </Paper>
        )}

        {visibleRows.length > 0 && (
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5, maxHeight: 560 }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow>
                  {['Order ID', 'Order Date', 'Customer ID', 'Customer Name', 'Mobile Number', 'Total Pieces', 'Services', 'Current Stage', 'Payment Status', 'Total Amount', 'Paid Amount', 'Balance Amount', 'Delivery Type', ''].map((heading) => (
                    <TableCell key={heading}>{heading}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.orderId} hover sx={{ cursor: 'pointer' }} onClick={() => setSelectedOrder(row)}>
                    <TableCell sx={{ fontWeight: 900 }}>{row.orderNumber}</TableCell>
                    <TableCell>{row.orderDate ? new Date(row.orderDate).toLocaleDateString() : 'Not Available'}</TableCell>
                    <TableCell>{row.customerCode}</TableCell>
                    <TableCell>{row.customerName}</TableCell>
                    <TableCell>{row.mobile}</TableCell>
                    <TableCell align="right">{row.totalPieces}</TableCell>
                    <TableCell>{row.services.length ? row.services.map((service) => <Chip key={service} size="small" label={service} sx={{ mr: 0.5, mb: 0.25 }} />) : 'Not Available'}</TableCell>
                    <TableCell>{label(row.currentStage)}</TableCell>
                    <TableCell>{label(row.paymentStatus)}</TableCell>
                    <TableCell align="right">{money(row.totalAmount)}</TableCell>
                    <TableCell align="right">{money(row.paidAmount)}</TableCell>
                    <TableCell align="right">{money(row.balanceAmount)}</TableCell>
                    <TableCell>{label(row.deliveryType)}</TableCell>
                    <TableCell>
                      <Button size="small" startIcon={<VisibilityRoundedIcon />} onClick={(event) => { event.stopPropagation(); setSelectedOrder(row); }}>
                        View
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={Boolean(selectedOrder)} onClose={() => setSelectedOrder(null)} maxWidth="md" fullWidth>
        <DialogTitle>Order Details</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 1.25 }}>
          {selectedOrder && (
            <>
              <Typography sx={{ fontWeight: 900 }}>{selectedOrder.orderNumber}</Typography>
              <Typography>{selectedOrder.customerName} · {selectedOrder.mobile} · {selectedOrder.customerCode}</Typography>
              <Typography>Order Date: {selectedOrder.orderDate ? new Date(selectedOrder.orderDate).toLocaleDateString() : 'Not Available'}</Typography>
              <Typography>Total Pieces: {selectedOrder.totalPieces}</Typography>
              <Typography>Selected Services: {selectedOrder.services.length ? selectedOrder.services.join(', ') : 'Not Available'}</Typography>
              <Typography>Current Stage: {label(selectedOrder.currentStage)}</Typography>
              <Typography>Delivery Type: {label(selectedOrder.deliveryType)}</Typography>
              <Typography>Notes: {selectedOrder.notes || 'Not Available'}</Typography>
              <Typography>Payment Status: {label(selectedOrder.paymentStatus)}</Typography>
              <Typography>Total Amount: {money(selectedOrder.totalAmount)}</Typography>
              <Typography>Paid Amount: {money(selectedOrder.paidAmount)}</Typography>
              <Typography>Balance Amount: {money(selectedOrder.balanceAmount)}</Typography>
              <OrderEditHistorySection orderBatchId={selectedOrder.batchId} />
              <Alert severity="info">This view is read-only. Editing, payment changes, stage changes and customer changes are not available here.</Alert>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedOrder(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
