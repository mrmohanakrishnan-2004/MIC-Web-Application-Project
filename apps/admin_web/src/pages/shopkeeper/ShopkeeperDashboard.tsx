import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Skeleton,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import PersonAddAltRoundedIcon from '@mui/icons-material/PersonAddAltRounded';
import PlayCircleOutlineRoundedIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../../auth/AuthProvider';
import { fetchShopkeeperCustomerSummary, normalizeMobile } from '../../services/customerService';
import { useCustomerRegistration } from '../../hooks/useCustomerRegistration';
import { useCustomerSearch } from '../../hooks/useCustomerSearch';
import type { CustomerRegistrationInput, CustomerSearchResult, ShopkeeperCustomerSummary } from '../../types/customer';
import { fetchInProcessBatches, fetchOrderBatchForEdit } from './in-process/inProcessService';
import type { InProcessBatch, InProcessFilters } from './in-process/inProcessTypes';
import { formatDate, formatServiceStage, formatTimeFromTimeValue, isOverdue } from './in-process/formatters';
import InProcessDetailsDrawer from './in-process/InProcessDetailsDrawer';

const emptySummary: ShopkeeperCustomerSummary = {
  customersRegisteredToday: 0,
  returningCustomersToday: 0,
  ordersCreatedToday: 0,
  pendingCustomerPickups: 0,
  pendingPayments: 0,
  expressOrdersToday: 0,
};

function SummaryCard({ title, value }: { title: string; value: number }) {
  return (
    <Card sx={{ minHeight: 112 }}>
      <CardContent>
        <Typography variant="body2" color="text.secondary">{title}</Typography>
        <Typography variant="h4" sx={{ mt: 1, fontWeight: 800 }}>{value}</Typography>
      </CardContent>
    </Card>
  );
}

function CustomerRow({ customer, onSelect }: { customer: CustomerSearchResult; onSelect: (customer: CustomerSearchResult) => void }) {
  return (
    <Card variant="outlined" sx={{ mb: 2 }}>
      <CardContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
            <Box>
              <Typography variant="h6">{customer.customer_name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {customer.mobile}
              </Typography>
            </Box>
            <Button variant="contained" onClick={() => onSelect(customer)}>Select Customer</Button>
          </Box>
          <Typography variant="body2">
            Alternate: {customer.alternate_mobile ?? '—'} · Email: {customer.email ?? '—'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {customer.address_summary ?? 'No address recorded'}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button size="small" variant="outlined" disabled>View History</Button>
            <Button size="small" variant="outlined" disabled>Start Order</Button>
            <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
              Last visit: {customer.last_visit_at ? new Date(customer.last_visit_at).toLocaleString() : '—'}
            </Typography>
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
}

const dashboardInProcessFilters: InProcessFilters = {
  search: '',
  dateFrom: '',
  dateTo: '',
  stage: '',
  serviceId: '',
  paymentStatus: '',
  deliveryType: '',
  branchId: '',
  sortBy: 'delivery',
  sortDirection: 'asc',
  page: 1,
  pageSize: 8,
};

const deliveryTime = (batch: InProcessBatch) =>
  [formatDate(batch.expectedDeliveryAt), formatTimeFromTimeValue(batch.expectedDeliveryTime)]
    .filter((part) => part && part !== 'â€”')
    .join(' ') || 'â€”';

const activeStage = (batch: InProcessBatch) =>
  batch.serviceOrders[0]?.currentStage ?? batch.serviceOrders[0]?.status ?? batch.overallStage;

const dashboardStageLabel = (batch: InProcessBatch) => formatServiceStage(
  activeStage(batch),
  batch.overallStage,
  batch.serviceOrders.map((service) => `${service.serviceCode ?? ''} ${service.serviceName ?? ''}`).join(' '),
);

const sortDashboardBatches = (rows: InProcessBatch[]) =>
  [...rows].sort((a, b) => {
    const aOverdue = isOverdue(a.expectedDeliveryAt, a.expectedDeliveryTime, a.batchStatus);
    const bOverdue = isOverdue(b.expectedDeliveryAt, b.expectedDeliveryTime, b.batchStatus);
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

    const aDue = a.expectedDeliveryAt ? new Date(a.expectedDeliveryAt).getTime() : Number.POSITIVE_INFINITY;
    const bDue = b.expectedDeliveryAt ? new Date(b.expectedDeliveryAt).getTime() : Number.POSITIVE_INFINITY;
    if (aDue !== bDue) return aDue - bDue;

    return new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
  });

const isDueSoon = (batch: InProcessBatch) => {
  if (!batch.expectedDeliveryAt) return false;
  const due = new Date(batch.expectedDeliveryAt);
  if (batch.expectedDeliveryTime) {
    const [hours = '0', minutes = '0'] = batch.expectedDeliveryTime.split(':');
    due.setHours(Number(hours), Number(minutes), 0, 0);
  }
  if (Number.isNaN(due.getTime())) return false;
  const now = Date.now();
  return due.getTime() >= now && due.getTime() <= now + 24 * 60 * 60 * 1000;
};

const editableStages = new Set(['confirmed', 'received', 'waiting for washing', 'waiting for ironing']);
const normalizedStage = (value: string | null | undefined) =>
  (value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
const canEditDashboardOrder = (batch: InProcessBatch) =>
  batch.isHistorical !== true &&
  ((normalizedStage(batch.batchStatus) === 'confirmed' &&
    batch.serviceOrders.every((order) => editableStages.has(normalizedStage(order.currentStage ?? order.status)))) ||
    (['completed', 'delivered'].includes(normalizedStage(batch.batchStatus)) && Boolean(batch.createdByEmployeeCode)));

export default function ShopkeeperDashboard() {
  const navigate = useNavigate();
  const { employee, isLoading } = useAuth();
  const [summary, setSummary] = useState<ShopkeeperCustomerSummary>(emptySummary);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [inProcessRows, setInProcessRows] = useState<InProcessBatch[]>([]);
  const [loadingInProcess, setLoadingInProcess] = useState(true);
  const [inProcessError, setInProcessError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [searchMobile, setSearchMobile] = useState('');
  const [searchName, setSearchName] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSearchResult | null>(null);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [snack, setSnack] = useState('');
  const [form, setForm] = useState<CustomerRegistrationInput>({ customerName: '', mobile: '' });
  const [formError, setFormError] = useState('');
  const [detailsBatch, setDetailsBatch] = useState<InProcessBatch | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [editSelectionBatch, setEditSelectionBatch] = useState<InProcessBatch | null>(null);
  const [editSelectionOrderId, setEditSelectionOrderId] = useState('');
  const registration = useCustomerRegistration();
  const search = useCustomerSearch({ mobile: searchMobile, customerName: searchName }, !isLoading && Boolean(employee));

  const branchName = employee?.branch_name ?? 'Assigned branch';
  const today = useMemo(() => new Date().toLocaleDateString(), []);
  const previewInProcessRows = useMemo(() => inProcessRows.slice(0, 8), [inProcessRows]);

  const loadSummary = async () => {
    setRefreshing(true);
    try {
      setSummary(await fetchShopkeeperCustomerSummary());
    } finally {
      setRefreshing(false);
      setLoadingSummary(false);
    }
  };

  const loadInProcess = async () => {
    setLoadingInProcess(true);
    setInProcessError('');
    try {
      const result = await fetchInProcessBatches(dashboardInProcessFilters);
      setInProcessRows(sortDashboardBatches(result.rows));
    } catch (error) {
      setInProcessRows([]);
      setInProcessError(error instanceof Error ? error.message : 'Unable to load in-process orders.');
    } finally {
      setLoadingInProcess(false);
    }
  };

  const viewDetails = async (batch: InProcessBatch) => {
    setDetailsLoading(true);
    try {
      setDetailsBatch(await fetchOrderBatchForEdit(batch.orderBatchId));
    } catch (error) {
      setDetailsBatch({
        ...batch,
        detailsLoadError: error instanceof Error ? error.message : 'Unable to load order details.',
      });
    } finally {
      setDetailsLoading(false);
    }
  };

  const editOrder = (batch: InProcessBatch, orderId: string) => {
    navigate(`/shopkeeper/orders/${batch.orderBatchId}/edit`, {
      state: {
        editBatch: batch,
        editOrderId: orderId,
      },
    });
  };

  const requestEditOrder = (batch: InProcessBatch) => {
    if (!canEditDashboardOrder(batch)) return;
    if (batch.serviceOrders.length > 1) {
      setEditSelectionBatch(batch);
      setEditSelectionOrderId('');
      return;
    }
    const orderId = batch.serviceOrders[0]?.orderId;
    if (orderId) editOrder(batch, orderId);
  };

  useEffect(() => {
    void loadSummary();
    void loadInProcess();
  }, []);

  useEffect(() => {
    const refreshTokenKey = 'shopkeeper:in-process-refresh-token';
    let handledToken = '';
    const refreshIfNeeded = () => {
      const token = window.sessionStorage.getItem(refreshTokenKey);
      if (!token || token === handledToken) return;
      handledToken = token;
      window.sessionStorage.removeItem(refreshTokenKey);
      void loadInProcess();
    };
    window.addEventListener('focus', refreshIfNeeded);
    window.addEventListener('pageshow', refreshIfNeeded);
    return () => {
      window.removeEventListener('focus', refreshIfNeeded);
      window.removeEventListener('pageshow', refreshIfNeeded);
    };
  }, []);

  const validateForm = () => {
    const name = form.customerName.trim();
    if (name.length < 2) return 'Customer name must be at least 2 meaningful characters.';
    const mobile = normalizeMobile(form.mobile);
    if (mobile.length !== 10) return 'Mobile number must normalize to 10 digits.';
    if (form.alternateMobile && normalizeMobile(form.alternateMobile) === mobile) return 'Alternate mobile cannot match the primary mobile.';
    if (form.email && !/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(form.email)) return 'Enter a valid email address.';
    if (form.postalCode && !/^\d{6}$/.test(form.postalCode)) return 'Postal code must be 6 digits.';
    return '';
  };

  const submitRegistration = async () => {
    const error = validateForm();
    if (error) {
      setFormError(error);
      return;
    }

    try {
      const result = await registration.submit({
        customerName: form.customerName.trim(),
        mobile: form.mobile,
        alternateMobile: form.alternateMobile?.trim(),
        email: form.email?.trim(),
        addressLine1: form.addressLine1?.trim(),
        addressLine2: form.addressLine2?.trim(),
        area: form.area?.trim(),
        city: form.city?.trim(),
        state: form.state?.trim(),
        postalCode: form.postalCode?.trim(),
        landmark: form.landmark?.trim(),
        notes: form.notes?.trim(),
      });
      setSelectedCustomer({
        ...result,
        address_summary: [result.address_line1, result.address_line2, result.area, result.city, result.state, result.postal_code, result.landmark].filter(Boolean).join(', '),
        last_visit_at: null,
        total_orders: 0,
        pending_balance: 0,
      });
      setSnack('Customer created.');
      setCustomerDialogOpen(false);
      setForm({ customerName: '', mobile: '' });
      void loadSummary();
    } catch {
      setFormError(registration.error || 'Unable to register customer.');
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 3 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800 }}>Shopkeeper Dashboard</Typography>
          <Typography color="text.secondary">Search customers, register walk-in customers and prepare new laundry orders.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Typography variant="body2" color="text.secondary">{branchName}</Typography>
          <Typography variant="body2" color="text.secondary">{today}</Typography>
          <Button startIcon={<RefreshRoundedIcon />} variant="outlined" onClick={() => { void loadSummary(); void loadInProcess(); }} disabled={refreshing || loadingInProcess}>Refresh</Button>
          <Button startIcon={<PersonAddAltRoundedIcon />} variant="contained" onClick={() => setCustomerDialogOpen(true)}>New Customer</Button>
          <Button startIcon={<PlayCircleOutlineRoundedIcon />} variant="outlined" onClick={() => navigate('/shopkeeper/orders/new')}>Start New Order</Button>
          <Button variant="outlined" onClick={() => navigate('/shopkeeper/legacy-dashboard')}>Open Legacy Dashboard</Button>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, mb: 3 }}>
        {loadingSummary ? Array.from({ length: 6 }).map((_, index) => (
          <Card key={index}><CardContent><Typography color="text.secondary">Loading...</Typography></CardContent></Card>
        )) : (
          <>
            <SummaryCard title="Customers Registered Today" value={summary.customersRegisteredToday} />
            <SummaryCard title="Returning Customers Today" value={summary.returningCustomersToday} />
            <SummaryCard title="Orders Created Today" value={summary.ordersCreatedToday} />
            <SummaryCard title="Pending Customer Pickups" value={summary.pendingCustomerPickups} />
            <SummaryCard title="Pending Payments" value={summary.pendingPayments} />
            <SummaryCard title="Express Orders Today" value={summary.expressOrdersToday} />
          </>
        )}
      </Box>

      <Paper sx={{ p: 2, mb: 3 }} variant="outlined">
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 900 }}>In Process</Typography>
            <Typography variant="body2" color="text.secondary">Current branch work that is confirmed and not yet delivered.</Typography>
          </Box>
          <Button variant="contained" onClick={() => navigate('/shopkeeper/in-process')}>View All In Process</Button>
        </Box>

        {inProcessError && (
          <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={() => void loadInProcess()}>Retry</Button>}>
            {inProcessError}
          </Alert>
        )}

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1.25, mb: 2 }}>
          {loadingInProcess ? (
            Array.from({ length: 4 }).map((_, index) => (
              <Card key={index} variant="outlined"><CardContent><Skeleton width="70%" /><Skeleton height={34} /></CardContent></Card>
            ))
          ) : (
            <>
              <SummaryCard title="Active In Process Orders" value={inProcessRows.length} />
              <SummaryCard title="Garments In Process" value={inProcessRows.reduce((sum, row) => sum + row.totalPieces, 0)} />
              <SummaryCard title="Delayed Orders" value={inProcessRows.filter((row) => isOverdue(row.expectedDeliveryAt, row.expectedDeliveryTime, row.batchStatus)).length} />
              <SummaryCard title="Due Within 24 Hours" value={inProcessRows.filter(isDueSoon).length} />
            </>
          )}
        </Box>

        <TableContainer sx={{ overflowX: 'hidden' }}>
          <Table size="small" sx={{ tableLayout: 'fixed' }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: '22%' }}>Order Number</TableCell>
                <TableCell sx={{ width: '22%' }}>Customer</TableCell>
                <TableCell align="right" sx={{ width: '12%' }}>Dress Count</TableCell>
                <TableCell sx={{ width: '16%' }}>Current Stage</TableCell>
                <TableCell sx={{ width: '18%' }}>Delivery Due</TableCell>
                <TableCell sx={{ width: '10%' }}>Status</TableCell>
                <TableCell sx={{ width: '20%' }} align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loadingInProcess && Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>
                  {Array.from({ length: 7 }).map((__, cellIndex) => (
                    <TableCell key={cellIndex}><Skeleton /></TableCell>
                  ))}
                </TableRow>
              ))}
              {!loadingInProcess && previewInProcessRows.map((batch) => {
                const overdue = isOverdue(batch.expectedDeliveryAt, batch.expectedDeliveryTime, batch.batchStatus);
                const canEdit = canEditDashboardOrder(batch);
                return (
                  <TableRow key={batch.orderBatchId} hover onClick={() => navigate('/shopkeeper/in-process')} sx={{ cursor: 'pointer' }}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 900 }} noWrap>{batch.orderIds.join(', ') || 'â€”'}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 800 }} noWrap>{batch.customerName || 'â€”'}</Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>{batch.customerMobile}</Typography>
                    </TableCell>
                    <TableCell align="right">{batch.totalPieces}</TableCell>
                    <TableCell>{dashboardStageLabel(batch)}</TableCell>
                    <TableCell>
                      <Typography variant="body2" color={overdue ? 'error.main' : 'text.primary'} noWrap>{deliveryTime(batch)}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={overdue ? 'error' : 'primary'} label={overdue ? 'Delayed' : dashboardStageLabel(batch)} />
                    </TableCell>
                    <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                      <Button size="small" onClick={() => void viewDetails(batch)} disabled={detailsLoading}>View Details</Button>
                      <Button size="small" onClick={() => requestEditOrder(batch)} disabled={!canEdit}>Edit Order</Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {!loadingInProcess && !inProcessError && inProcessRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    <Typography sx={{ fontWeight: 800 }}>No orders are currently in process</Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <InProcessDetailsDrawer
        batch={detailsBatch}
        open={Boolean(detailsBatch)}
        onClose={() => setDetailsBatch(null)}
        paymentSummaryOrderId={detailsBatch?.operationalOrderId ?? null}
      />

      <Dialog open={Boolean(editSelectionBatch)} onClose={() => setEditSelectionBatch(null)} fullWidth maxWidth="sm">
        <DialogTitle>Select service to edit</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            This batch contains multiple services. Select the intended service order before editing.
          </Typography>
          <Box sx={{ display: 'grid', gap: 1 }}>
            {editSelectionBatch?.serviceOrders.map((order) => (
              <Button
                key={order.orderId}
                variant={editSelectionOrderId === order.orderId ? 'contained' : 'outlined'}
                onClick={() => setEditSelectionOrderId(order.orderId)}
                sx={{ justifyContent: 'space-between' }}
              >
                {order.orderNumber} · {order.serviceName}
              </Button>
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditSelectionBatch(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!editSelectionOrderId || !editSelectionBatch}
            onClick={() => {
              if (!editSelectionBatch || !editSelectionOrderId) return;
              const batch = editSelectionBatch;
              const orderId = editSelectionOrderId;
              setEditSelectionBatch(null);
              editOrder(batch, orderId);
            }}
          >
            Edit Selected Order
          </Button>
        </DialogActions>
      </Dialog>

      <Paper sx={{ p: 2, mb: 3 }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Typography variant="h6">Customer Search</Typography>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' } }}>
            <TextField fullWidth label="Mobile Number" value={searchMobile} onChange={(e) => setSearchMobile(e.target.value)} helperText="Exact mobile search" />
            <TextField fullWidth label="Customer Name" value={searchName} onChange={(e) => setSearchName(e.target.value)} helperText="At least 2 characters" />
          </Box>
          {search.loading && <Typography color="text.secondary">Searching customers...</Typography>}
          {search.error && <Alert severity="error">{search.error}</Alert>}
          {!search.loading && !search.error && search.results.length === 0 && (searchMobile || searchName) && <Alert severity="info">No customers found.</Alert>}
          <Divider />
          <Box>
            {search.results.map((customer) => (
              <CustomerRow key={customer.id} customer={customer} onSelect={setSelectedCustomer} />
            ))}
          </Box>
        </Box>
      </Paper>

      {selectedCustomer && (
        <Paper sx={{ p: 2 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>Selected Customer</Typography>
          <Typography>{selectedCustomer.customer_name}</Typography>
          <Typography color="text.secondary">{selectedCustomer.mobile}</Typography>
        </Paper>
      )}

      <Dialog open={customerDialogOpen} onClose={() => setCustomerDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Register Customer</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' } }}>
              <TextField fullWidth label="Customer Name" value={form.customerName} onChange={(e) => setForm((current) => ({ ...current, customerName: e.target.value }))} />
              <TextField fullWidth label="Mobile Number" value={form.mobile} onChange={(e) => setForm((current) => ({ ...current, mobile: e.target.value }))} />
              <TextField fullWidth label="Alternate Mobile Number" value={form.alternateMobile ?? ''} onChange={(e) => setForm((current) => ({ ...current, alternateMobile: e.target.value }))} />
              <TextField fullWidth label="Email" value={form.email ?? ''} onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))} />
              <TextField fullWidth label="Address Line 1" value={form.addressLine1 ?? ''} onChange={(e) => setForm((current) => ({ ...current, addressLine1: e.target.value }))} />
              <TextField fullWidth label="Address Line 2" value={form.addressLine2 ?? ''} onChange={(e) => setForm((current) => ({ ...current, addressLine2: e.target.value }))} />
              <TextField fullWidth label="Area" value={form.area ?? ''} onChange={(e) => setForm((current) => ({ ...current, area: e.target.value }))} />
              <TextField fullWidth label="City" value={form.city ?? ''} onChange={(e) => setForm((current) => ({ ...current, city: e.target.value }))} />
              <TextField fullWidth label="State" value={form.state ?? ''} onChange={(e) => setForm((current) => ({ ...current, state: e.target.value }))} />
              <TextField fullWidth label="Postal Code" value={form.postalCode ?? ''} onChange={(e) => setForm((current) => ({ ...current, postalCode: e.target.value }))} />
              <TextField fullWidth label="Landmark" value={form.landmark ?? ''} onChange={(e) => setForm((current) => ({ ...current, landmark: e.target.value }))} />
              <TextField fullWidth multiline minRows={3} label="Notes" value={form.notes ?? ''} onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))} />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomerDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => void submitRegistration()} disabled={registration.loading}>Save Customer</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={Boolean(snack)} autoHideDuration={3000} onClose={() => setSnack('')} message={snack} />
    </Box>
  );
}

