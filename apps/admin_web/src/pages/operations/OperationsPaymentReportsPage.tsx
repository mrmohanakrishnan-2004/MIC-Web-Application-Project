import { useEffect, useMemo, useState } from 'react';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import DailyPaymentManagement from './DailyPaymentManagement';
import { useAuth } from '../../auth/AuthProvider';
import {
  fetchAllOperationsPaymentReportRows,
  fetchBranches,
  fetchOperationsPaymentReportRows,
  fetchOperationsPaymentReportSummary,
  fetchOperationsOrderExportRows,
  type OperationsOrderExportRow,
  type OperationsPaymentMethodFilter,
  type OperationsPaymentReportFilters,
  type OperationsPaymentReportRow,
  type OperationsPaymentReportSummary,
  type OperationsReportOrderType,
} from '../../services/operationsService';
import { downloadCsv } from '../../utils/csvExport';


const localIsoDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
};


const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);

const formatDateTime = (value: string) =>
  value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '-';

const methodLabel = (method: string) => {
  if (method === 'upi') return 'UPI / GPay';
  if (method === 'bank_transfer') return 'Bank Transfer';
  return method ? method.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '-';
};

const orderTypeLabel = (type: string) => (type === 'home_delivery' ? 'Home Delivery' : 'Shop Order');

const todayInIst = () => localIsoDate(new Date());

type OrderPaymentStatusFilter = 'all' | 'paid' | 'unpaid' | 'partially_paid';

type OrderPaymentStatusRow = {
  orderBatchId: string;
  batchNumber: string | null;
  orderNumbers: string[];
  customerName: string;
  branchName: string;
  branchNames: string[];
  orderDate: string | null;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  paymentStatus: Exclude<OrderPaymentStatusFilter, 'all'>;
  isZeroValue: boolean;
};

const statusLabel = (status: OrderPaymentStatusRow['paymentStatus'], isZeroValue = false) => {
  if (status === 'paid') return isZeroValue ? 'Paid (zero-value)' : 'Paid';
  if (status === 'partially_paid') return 'Partially Paid';
  return 'Unpaid';
};

const orderDateLabel = (value: string | null) => (value ? formatDateTime(value) : '-');

const classifyOrderPaymentStatus = (
  paidAmount: number,
  balanceAmount: number,
): OrderPaymentStatusRow['paymentStatus'] => {
  if (balanceAmount === 0) return 'paid';
  if (paidAmount === 0 && balanceAmount > 0) return 'unpaid';
  return 'partially_paid';
};

const groupOrderPaymentStatusRows = (rows: OperationsOrderExportRow[]): OrderPaymentStatusRow[] => {
  const grouped = new Map<string, {
    orderBatchId: string;
    batchNumber: string | null;
    orderNumbers: Set<string>;
    orderTotals: Map<string, number>;
    batchPaid: number | null;
    customerName: string;
    branchName: string;
    branchNames: Set<string>;
    orderDate: string | null;
  }>();

  rows.forEach((row) => {
    if (!row.orderBatchId) {
      throw new Error('Order payment status cannot be calculated because a row is missing order_batch_id.');
    }
    if (!row.orderId) {
      throw new Error(`Order payment status cannot be calculated for batch ${row.orderBatchId} because a row is missing order_id.`);
    }

    const current = grouped.get(row.orderBatchId) ?? {
      orderBatchId: row.orderBatchId,
      batchNumber: row.batchNumber,
      orderNumbers: new Set<string>(),
      orderTotals: new Map<string, number>(),
      batchPaid: null,
      customerName: row.customerName,
      branchName: row.branchName,
      branchNames: new Set<string>(),
      orderDate: row.orderDate ?? row.confirmedAt,
    };

    if (row.orderNumber) current.orderNumbers.add(row.orderNumber);
    if (row.branchName) current.branchNames.add(row.branchName);
    current.orderTotals.set(row.orderId, row.grandTotal);

    if (current.batchPaid === null) {
      current.batchPaid = row.batchTotalPaid;
    } else if (Math.abs(current.batchPaid - row.batchTotalPaid) > 0.01) {
      throw new Error(`Order payment status cannot be calculated for batch ${row.batchNumber ?? row.orderBatchId} because repeated batch paid values do not match.`);
    }

    if (!current.batchNumber && row.batchNumber) current.batchNumber = row.batchNumber;
    if (!current.orderDate && (row.orderDate || row.confirmedAt)) current.orderDate = row.orderDate ?? row.confirmedAt;
    if (!current.customerName && row.customerName) current.customerName = row.customerName;
    if (!current.branchName && row.branchName) current.branchName = row.branchName;
    grouped.set(row.orderBatchId, current);
  });

  return Array.from(grouped.values())
    .map((group) => {
      const totalAmount = Array.from(group.orderTotals.values()).reduce((sum, value) => sum + value, 0);
      const paidAmount = group.batchPaid ?? 0;
      const balanceAmount = Math.max(totalAmount - paidAmount, 0);
      const isZeroValue = totalAmount === 0 && paidAmount === 0;
      const paymentStatus = classifyOrderPaymentStatus(paidAmount, balanceAmount);

      return {
        orderBatchId: group.orderBatchId,
        batchNumber: group.batchNumber,
        orderNumbers: Array.from(group.orderNumbers).sort((left, right) => left.localeCompare(right)),
        customerName: group.customerName,
        branchName: group.branchName,
        branchNames: Array.from(group.branchNames).sort((left, right) => left.localeCompare(right)),
        orderDate: group.orderDate,
        totalAmount,
        paidAmount,
        balanceAmount,
        paymentStatus,
        isZeroValue,
      };
    })
    .sort((left, right) => {
      const leftTime = left.orderDate ? new Date(left.orderDate).getTime() : 0;
      const rightTime = right.orderDate ? new Date(right.orderDate).getTime() : 0;
      if (leftTime !== rightTime) return rightTime - leftTime;
      return right.orderBatchId.localeCompare(left.orderBatchId);
    });
};

const matchesOrderPaymentStatusFilters = (
  row: OrderPaymentStatusRow,
  filters: {
    branchName?: string;
    search: string;
    paymentStatus: OrderPaymentStatusFilter;
  },
) => {
  if (filters.branchName && !row.branchNames.includes(filters.branchName)) return false;
  if (filters.paymentStatus !== 'all' && row.paymentStatus !== filters.paymentStatus) return false;

  const search = filters.search.trim().toLowerCase();
  if (!search) return true;

  return (
    row.customerName.toLowerCase().includes(search) ||
    (row.batchNumber ?? '').toLowerCase().includes(search) ||
    row.orderBatchId.toLowerCase().includes(search) ||
    row.orderNumbers.some((orderNumber) => orderNumber.toLowerCase().includes(search))
  );
};

export default function OperationsPaymentReportsPage() {
  const [reportView,setReportView] = useState<'deliveries' | 'collections'>('deliveries');
  const { employee } = useAuth();
  const [branches, setBranches] = useState<Array<{ id: string; branch_name: string }>>([]);
  const [branchesError, setBranchesError] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState(todayInIst());
  const [toDate, setToDate] = useState(todayInIst());
  const [branchId, setBranchId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<OperationsPaymentMethodFilter>('all');
  const [paymentStatus, setPaymentStatus] = useState<OrderPaymentStatusFilter>('all');
  const [orderType, setOrderType] = useState<OperationsReportOrderType>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedFromDate, setAppliedFromDate] = useState(todayInIst());
  const [appliedToDate, setAppliedToDate] = useState(todayInIst());
  const [appliedBranchId, setAppliedBranchId] = useState('');
  const [appliedPaymentMethod, setAppliedPaymentMethod] = useState<OperationsPaymentMethodFilter>('all');
  const [appliedPaymentStatus, setAppliedPaymentStatus] = useState<OrderPaymentStatusFilter>('all');
  const [appliedOrderType, setAppliedOrderType] = useState<OperationsReportOrderType>('all');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<OperationsPaymentReportRow[]>([]);
  const [summary, setSummary] = useState<OperationsPaymentReportSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [statusRows, setStatusRows] = useState<OrderPaymentStatusRow[]>([]);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const filters: OperationsPaymentReportFilters = useMemo(() => ({
    startDate: appliedFromDate,
    endDate: appliedToDate,
    branchId: appliedBranchId || undefined,
    paymentMethod: appliedPaymentMethod,
    orderType: appliedOrderType,
    search,
  }), [appliedBranchId, appliedFromDate, appliedOrderType, appliedPaymentMethod, appliedToDate, search]);

  const isOrderStatusMode = appliedPaymentStatus !== 'all';

  useEffect(() => {
    let mounted = true;
    const loadBranches = async () => {
      try {
        const nextBranches = await fetchBranches();
        if (mounted) setBranches(nextBranches as Array<{ id: string; branch_name: string }>);
      } catch (nextError) {
        if (mounted) setBranchesError(nextError instanceof Error ? nextError.message : 'Unable to load branches.');
      }
    };
    void loadBranches();
    return () => {
      mounted = false;
    };
  }, []);

  const validateDateRange = (startDate: string, endDate: string) => {
    if (startDate && endDate && startDate > endDate) {
      setError('From Date cannot be after To Date.');
      return false;
    }
    return true;
  };

  const loadReport = async () => {
    if (!validateDateRange(filters.startDate, filters.endDate)) return;
    setLoading(true);
    setError(null);
    try {
      const [nextRows, nextSummary] = await Promise.all([
        fetchOperationsPaymentReportRows(filters, page + 1, pageSize),
        fetchOperationsPaymentReportSummary(filters),
      ]);
      setRows(nextRows);
      setSummary(nextSummary);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to load payment reports.');
    } finally {
      setLoading(false);
    }
  };

  const loadOrderPaymentStatus = async () => {
    if (!validateDateRange(filters.startDate, filters.endDate)) return;
    if (appliedPaymentStatus === 'all') {
      setStatusRows([]);
      setStatusError(null);
      return;
    }
    setStatusLoading(true);
    setStatusError(null);
    try {
      const selectedBranchName = filters.branchId
        ? branches.find((branch) => branch.id === filters.branchId)?.branch_name
        : undefined;
      if (filters.branchId && !selectedBranchName) {
        throw new Error('Selected branch is unavailable. Refresh branches and try again.');
      }
      const exportRows = await fetchOperationsOrderExportRows({
        startDate: filters.startDate,
        endDate: filters.endDate,
        dateScope: 'all',
      });
      const groupedRows = groupOrderPaymentStatusRows(exportRows).filter((row) => matchesOrderPaymentStatusFilters(row, {
        branchName: selectedBranchName,
        search,
        paymentStatus: appliedPaymentStatus,
      }));
      setStatusRows(groupedRows);
    } catch (nextError) {
      setStatusRows([]);
      setStatusError(nextError instanceof Error ? nextError.message : 'Unable to load order payment status.');
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (reportView === 'collections' && employee?.role === 'operations_manager') void loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportView, employee?.role, filters, page, pageSize]);

  useEffect(() => {
    if (reportView === 'collections' && employee?.role === 'operations_manager') void loadOrderPaymentStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportView, appliedPaymentStatus, branches, employee?.role, filters, search]);

  const handleApplyFilters = () => {
    if (!validateDateRange(fromDate, toDate)) return;
    setPage(0);
    setAppliedFromDate(fromDate);
    setAppliedToDate(toDate);
    setAppliedBranchId(branchId);
    setAppliedPaymentMethod(paymentMethod);
    setAppliedPaymentStatus(paymentStatus);
    setAppliedOrderType(orderType);
    setSearch(searchInput.trim());
  };

  const handleResetFilters = () => {
    const today = todayInIst();
    setPage(0);
    setFromDate(today);
    setToDate(today);
    setBranchId('');
    setPaymentMethod('all');
    setPaymentStatus('all');
    setOrderType('all');
    setSearchInput('');
    setAppliedFromDate(today);
    setAppliedToDate(today);
    setAppliedBranchId('');
    setAppliedPaymentMethod('all');
    setAppliedPaymentStatus('all');
    setAppliedOrderType('all');
    setSearch('');
    setError(null);
    setStatusError(null);
  };

  const handleExport = async () => {
    if (!validateDateRange(filters.startDate, filters.endDate)) return;
    setExporting(true);
    setError(null);
    try {
      const exportRows = await fetchAllOperationsPaymentReportRows(filters);
      downloadCsv(
        `payment-report-${filters.startDate}-to-${filters.endDate}.csv`,
        [
          { header: 'Order ID', value: (row) => row.orderNumber },
          { header: 'Batch ID', value: (row) => row.batchNumber },
          { header: 'Branch', value: (row) => row.branchName },
          { header: 'Customer', value: (row) => row.customerName },
          { header: 'Order Type', value: (row) => orderTypeLabel(row.orderType) },
          { header: 'Payment Date', value: (row) => row.paymentDate },
          { header: 'Method', value: (row) => methodLabel(row.paymentMethod) },
          { header: 'Amount', value: (row) => row.amount },
          { header: 'Receiving Employee', value: (row) => row.receivedByEmployeeName ?? '' },
        ],
        exportRows,
      );
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to export payment report.');
    } finally {
      setExporting(false);
    }
  };

  if (!employee || employee.role !== 'operations_manager') {
    return <Alert severity="info">Sign in with an Operations Manager account to view payment reports.</Alert>;
  }

  const totalCount = rows[0]?.totalCount ?? 0;
  const statusTotalCount = statusRows.length;
  const pagedStatusRows = statusRows.slice(page * pageSize, page * pageSize + pageSize);
  const displayCount = isOrderStatusMode ? statusTotalCount : totalCount;
  const displayLoading = isOrderStatusMode ? statusLoading : loading;

  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 900 }}>
            Payment Reports
          </Typography>
          <Typography color="text.secondary">
            {reportView === 'deliveries' ? 'Verify payments and correct payment or delivery details for orders delivered in the selected period.' : 'Collections across authorized branches from non-voided payment transactions.'}
          </Typography>
        </Box>
        <Stack direction={{xs:'column',sm:'row'}} spacing={1} sx={{alignSelf:{md:'center'}}}>
          {reportView === 'collections' && (
        <Button
          variant="contained"
          startIcon={exporting ? <CircularProgress color="inherit" size={18} /> : <FileDownloadRoundedIcon />}
          onClick={() => void handleExport()}
          disabled={exporting || loading}
          sx={{ alignSelf: { xs: 'stretch', md: 'center' }, fontWeight: 800 }}
        >
          Export CSV
        </Button>)}
        </Stack>
      </Stack>

      <Tabs value={reportView} onChange={(_,view)=>setReportView(view)} sx={{mb:2}}>
        <Tab value="deliveries" label="Delivered orders"/><Tab value="collections" label="Collections"/>
      </Tabs>
      {branchesError ? <Alert severity="warning" sx={{ mb: 2 }}>{branchesError}</Alert> : null}
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

      <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(7, minmax(0, 1fr))' } }}>
          <Box>
            <TextField fullWidth size="small" type="date" label="From Date" value={fromDate} onChange={(event) => { setPage(0); setFromDate(event.target.value); }} slotProps={{ inputLabel: { shrink: true } }} />
          </Box>
          <Box>
            <TextField fullWidth size="small" type="date" label="To Date" value={toDate} onChange={(event) => { setPage(0); setToDate(event.target.value); }} slotProps={{ inputLabel: { shrink: true } }} />
          </Box>
          <Box>
            <FormControl fullWidth size="small">
              <InputLabel>Branch</InputLabel>
              <Select label="Branch" value={branchId} onChange={(event) => { setPage(0); setBranchId(event.target.value); }}>
                <MenuItem value="">All Branches</MenuItem>
                {branches.map((branch) => <MenuItem key={branch.id} value={branch.id}>{branch.branch_name}</MenuItem>)}
              </Select>
            </FormControl>
          </Box>
          <Box>
            <FormControl fullWidth size="small">
              <InputLabel>Payment</InputLabel>
              <Select label="Payment" value={paymentMethod} onChange={(event) => { setPage(0); setPaymentMethod(event.target.value as OperationsPaymentMethodFilter); }}>
                <MenuItem value="all">All Payments</MenuItem>
                <MenuItem value="cash">Cash</MenuItem>
                <MenuItem value="upi">UPI / GPay</MenuItem>
                <MenuItem value="card">Card</MenuItem>
                <MenuItem value="bank_transfer">Bank Transfer</MenuItem>
                <MenuItem value="other">Other</MenuItem>
              </Select>
            </FormControl>
          </Box>
          {reportView === 'collections' && (<Box>
            <FormControl fullWidth size="small">
              <InputLabel>Payment Status</InputLabel>
              <Select label="Payment Status" value={paymentStatus} onChange={(event) => { setPage(0); setPaymentStatus(event.target.value as OrderPaymentStatusFilter); }}>
                <MenuItem value="all">All Orders</MenuItem>
                <MenuItem value="paid">Paid</MenuItem>
                <MenuItem value="unpaid">Unpaid</MenuItem>
                <MenuItem value="partially_paid">Partially Paid</MenuItem>
              </Select>
            </FormControl>
          </Box>)}
          <Box>
            <FormControl fullWidth size="small">
              <InputLabel>Order Type</InputLabel>
              <Select label="Order Type" value={orderType} onChange={(event) => { setPage(0); setOrderType(event.target.value as OperationsReportOrderType); }}>
                <MenuItem value="all">All Orders</MenuItem>
                <MenuItem value="shop_order">Shop Orders</MenuItem>
                <MenuItem value="home_delivery">Home Delivery Orders</MenuItem>
              </Select>
            </FormControl>
          </Box>
          <Box sx={{ gridColumn: { xs: 'auto', sm: '1 / -1', md: 'span 2' } }}>
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                size="small"
                label="Order ID or customer"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleApplyFilters();
                }}
              />
              <Button variant="contained" startIcon={<SearchRoundedIcon />} onClick={handleApplyFilters} sx={{ fontWeight: 800 }}>
                Apply Filters
              </Button>
              <Button variant="outlined" startIcon={<RefreshRoundedIcon />} onClick={handleResetFilters} disabled={loading}>
                Reset
              </Button>
            </Stack>
          </Box>
        </Box>
      </Paper>

      {reportView === 'deliveries' ? (
        <DailyPaymentManagement key={JSON.stringify(filters)} filters={filters}/>
      ) : <>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'repeat(4, minmax(0, 1fr))' }, mb: 2 }}>
        <Box>
          <Card variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>Total Collection</Typography>
              <Typography variant="h5" sx={{ fontWeight: 900 }}>{formatCurrency(summary?.totalAmount ?? 0)}</Typography>
              <Typography variant="body2" color="text.secondary">{summary?.paymentCount ?? 0} payments</Typography>
            </CardContent>
          </Card>
        </Box>
        <Box>
          <Card variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>By Payment Method</Typography>
              {(summary?.byMethod ?? []).slice(0, 4).map((item) => (
                <Stack key={item.paymentMethod} direction="row" sx={{ justifyContent: 'space-between', mt: 0.75 }}>
                  <Typography variant="body2">{methodLabel(item.paymentMethod)}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>{formatCurrency(item.amount)}</Typography>
                </Stack>
              ))}
            </CardContent>
          </Card>
        </Box>
        <Box>
          <Card variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>By Branch</Typography>
              {(summary?.byBranch ?? []).slice(0, 4).map((item) => (
                <Stack key={item.branchId} direction="row" spacing={1} sx={{ justifyContent: 'space-between', mt: 0.75 }}>
                  <Typography variant="body2" noWrap>{item.branchName}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{formatCurrency(item.amount)}</Typography>
                </Stack>
              ))}
            </CardContent>
          </Card>
        </Box>
        <Box>
          <Card variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>By Order Type</Typography>
              {(summary?.byOrderType ?? []).map((item) => (
                <Stack key={item.orderType} direction="row" sx={{ justifyContent: 'space-between', mt: 0.75 }}>
                  <Typography variant="body2">{orderTypeLabel(item.orderType)}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>{formatCurrency(item.amount)}</Typography>
                </Stack>
              ))}
            </CardContent>
          </Card>
        </Box>
      </Box>

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              {isOrderStatusMode ? (
                <TableRow>
                  <TableCell>Batch / Order ID</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Branch</TableCell>
                  <TableCell>Order Date</TableCell>
                  <TableCell align="right">Total</TableCell>
                  <TableCell align="right">Paid</TableCell>
                  <TableCell align="right">Balance</TableCell>
                  <TableCell>Payment Status</TableCell>
                </TableRow>
              ) : (
                <TableRow>
                  <TableCell>Order ID</TableCell>
                  <TableCell>Branch</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Order Type</TableCell>
                  <TableCell>Payment Date</TableCell>
                  <TableCell>Method</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell>Receiving Employee</TableCell>
                </TableRow>
              )}
            </TableHead>
            <TableBody>
              {displayLoading ? (
                <TableRow><TableCell colSpan={8} align="center"><CircularProgress size={24} /></TableCell></TableRow>
              ) : isOrderStatusMode && statusError ? (
                <TableRow><TableCell colSpan={8} align="center">{statusError}</TableCell></TableRow>
              ) : isOrderStatusMode && pagedStatusRows.length === 0 ? (
                <TableRow><TableCell colSpan={8} align="center">No orders match the selected payment status filters.</TableCell></TableRow>
              ) : isOrderStatusMode ? pagedStatusRows.map((row) => (
                <TableRow key={row.orderBatchId} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 800 }}>
                      {row.batchNumber ?? row.orderBatchId}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {row.orderNumbers.length > 0 ? row.orderNumbers.join(', ') : row.orderBatchId}
                    </Typography>
                  </TableCell>
                  <TableCell>{row.customerName}</TableCell>
                  <TableCell>{row.branchNames.length > 0 ? row.branchNames.join(', ') : row.branchName}</TableCell>
                  <TableCell>{orderDateLabel(row.orderDate)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.totalAmount)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.paidAmount)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.balanceAmount)}</TableCell>
                  <TableCell>{statusLabel(row.paymentStatus, row.isZeroValue)}</TableCell>
                </TableRow>
              )) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={8} align="center">No payments match the selected filters.</TableCell></TableRow>
              ) : rows.map((row) => (
                <TableRow key={row.paymentId} hover>
                  <TableCell sx={{ fontWeight: 800 }}>{row.orderNumber}</TableCell>
                  <TableCell>{row.branchName}</TableCell>
                  <TableCell>{row.customerName}</TableCell>
                  <TableCell>{orderTypeLabel(row.orderType)}</TableCell>
                  <TableCell>{formatDateTime(row.paymentDate)}</TableCell>
                  <TableCell>{methodLabel(row.paymentMethod)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.amount)}</TableCell>
                  <TableCell>{row.receivedByEmployeeName ?? '-'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <TablePagination
          component="div"
          count={displayCount}
          page={page}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[10, 25, 50, 100]}
          onPageChange={(_event, nextPage) => setPage(nextPage)}
          onRowsPerPageChange={(event) => {
            setPage(0);
            setPageSize(Number(event.target.value));
          }}
        />
      </Paper>
      </>}
    </Box>
  );
}
