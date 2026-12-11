import { buildOrderWhatsAppUrl } from './operationsOrderWhatsApp';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TablePagination,
  TextField,
  Typography,
} from '@mui/material';

import { useAuth } from '../../auth/AuthProvider';
import { markServiceOrderReady, type ReadyTransition } from '../../services/orderService';
import { WhatsAppRecipientDialog } from '../shopkeeper/payment/WhatsAppRecipientDialog';
import OperationsFilterToolbar, { type OperationsDashboardFilterState } from './components/OperationsFilterToolbar';
import OperationsOrderPreviewTable from './components/OperationsOrderPreviewTable';
import OperationsOrderDetailsDrawer from './OperationsOrderDetailsDrawer';
import OperationsDashboardHeader from './components/OperationsDashboardHeader';
import { useOperationsDashboardData } from './useOperationsDashboardData';
import {
  fetchOperationsInProcessOrdersV2,
  fetchOperationsOrderExportRows,
  type OperationsInProcessOrderRow,
  type OperationsOrderExportRow,
} from '../../services/operationsService';
import { downloadCsv } from '../../utils/csvExport';
import { downloadXlsx } from '../../utils/xlsxExport';
import {
  getQueueSubtitle,
  getQueueTitle,
  type OperationsQueueKey,
} from './operationsQueueUtils';
import type { ActiveOrder } from '../../types/operations';
import InProcessPage from '../shopkeeper/in-process/InProcessPage';

const defaultFilters: OperationsDashboardFilterState = {
  dateScope: 'all',
  branchId: '',
  service: '',
  stage: '',
  priority: '',
  search: '',
};

const parseFilters = (searchParams: URLSearchParams): OperationsDashboardFilterState => ({
  dateScope: searchParams.get('dateScope') === 'today' ? 'today' : 'all',
  branchId: searchParams.get('branchId') === 'all' ? '' : searchParams.get('branchId') ?? '',
  service: searchParams.get('service') ?? '',
  stage: searchParams.get('stage') ?? '',
  priority: searchParams.get('priority') ?? '',
  search: searchParams.get('search') ?? '',
});

const isQueueKey = (value: string | undefined): value is OperationsQueueKey =>
  value === 'received' ||
  value === 'in-process' ||
  value === 'waiting-washing' ||
  value === 'waiting-ironing' ||
  value === 'ready' ||
  value === 'delayed';

const currentDateLabel = () =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

const getStageOptions = (stages: Array<{ stage_name: string }>) =>
  Array.from(new Set(stages.map((stage) => stage.stage_name).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b),
  );

type ExportDateMode = 'today' | 'custom' | 'month';
type DailyDateMode = 'today' | 'yesterday' | 'custom';
type DailyPriorityFilter = '' | 'express' | 'normal';

const isoDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const indiaDate = (offsetDays = 0) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === 'year')?.value ?? new Date().getFullYear());
  const month = Number(parts.find((part) => part.type === 'month')?.value ?? new Date().getMonth() + 1);
  const day = Number(parts.find((part) => part.type === 'day')?.value ?? new Date().getDate());
  const utcDate = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return isoDate(utcDate);
};

const toIndiaDate = (value: string | null | undefined) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  return year && month && day ? `${year}-${month}-${day}` : value.slice(0, 10);
};

const formatIndiaDateTime = (value: string | null | undefined) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const resolveExportDates = (mode: ExportDateMode, customStart: string, customEnd: string, month: string) => {
  if (mode === 'today') {
    const today = isoDate(new Date());
    return { startDate: today, endDate: today };
  }
  if (mode === 'month') {
    const [year, monthIndex] = month.split('-').map(Number);
    return {
      startDate: isoDate(new Date(year, monthIndex - 1, 1)),
      endDate: isoDate(new Date(year, monthIndex, 0)),
    };
  }
  return { startDate: customStart, endDate: customEnd };
};

const formatExportCurrency = (value: number) => value.toFixed(2);

const orderTypeLabel = (value: string) => (value === 'home_delivery' ? 'Home Delivery' : 'Shop Order');

const toNumber = (value: unknown) => {
  const next = Number(value ?? 0);
  return Number.isFinite(next) ? next : 0;
};

const itemSummary = (row: OperationsInProcessOrderRow) =>
  (Array.isArray(row.items) ? row.items : [])
    .map((item) => `${item.garmentName ?? 'Item'} x ${toNumber(item.quantity)}`)
    .join(', ');

const dailyRange = (mode: DailyDateMode, from: string, to: string) => {
  if (mode === 'today') {
    const today = indiaDate();
    return { from: today, to: today };
  }
  if (mode === 'yesterday') {
    const yesterday = indiaDate(-1);
    return { from: yesterday, to: yesterday };
  }
  return { from, to };
};

const exportRowKey = (row: Pick<OperationsOrderExportRow, 'orderId'>) => row.orderId;

function OperationsQueuePageContent({ rawQueueKey }: { rawQueueKey: string | undefined }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { employee, isLoading, signOut } = useAuth();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [readyingOrderId, setReadyingOrderId] = useState<string | null>(null);
  const [readyFeedback, setReadyFeedback] = useState<string | null>(null);
  const [readyError, setReadyError] = useState<string | null>(null);
  const [whatsAppFeedback, setWhatsAppFeedback] = useState<string | null>(null);
  const [whatsAppOrder, setWhatsAppOrder] = useState<ActiveOrder | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportDateMode, setExportDateMode] = useState<ExportDateMode>('today');
  const [exportStartDate, setExportStartDate] = useState(isoDate(new Date()));
  const [exportEndDate, setExportEndDate] = useState(isoDate(new Date()));
  const [exportMonth, setExportMonth] = useState(isoDate(new Date()).slice(0, 7));
  const [exportError, setExportError] = useState<string | null>(null);
  const [dailyDateMode, setDailyDateMode] = useState<DailyDateMode>('today');
  const [dailyFromDate, setDailyFromDate] = useState(indiaDate());
  const [dailyToDate, setDailyToDate] = useState(indiaDate());
  const [dailyBranchId, setDailyBranchId] = useState('');
  const [dailyServiceId, setDailyServiceId] = useState('');
  const [dailyStage, setDailyStage] = useState('');
  const [dailyPriority, setDailyPriority] = useState<DailyPriorityFilter>('');
  const [dailyPaymentStatus, setDailyPaymentStatus] = useState('');
  const [dailyDeliveryType, setDailyDeliveryType] = useState('');
  const [dailySearch, setDailySearch] = useState('');
  const [dailyRows, setDailyRows] = useState<OperationsInProcessOrderRow[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyExporting, setDailyExporting] = useState(false);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [dailyLimited, setDailyLimited] = useState(false);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);

  const queueKey: OperationsQueueKey | null = isQueueKey(rawQueueKey) ? rawQueueKey : null;

  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const dashboardBranchId = filters.branchId || undefined;
  const dashboardEnabled = Boolean(employee?.branch_id);
  const dashboard = useOperationsDashboardData(
    dashboardBranchId,
    dashboardEnabled && employee?.role === 'operations_manager',
    {
      mode: 'queue',
      queueKey: queueKey ?? undefined,
      page,
      pageSize,
      filters: {
        dateScope: filters.dateScope,
        service: filters.service || undefined,
        stage: filters.stage || undefined,
        priority: filters.priority || undefined,
        search: filters.search || undefined,
      },
    },
  );

  const queueOrders = useMemo(() => (queueKey ? dashboard.orders : []), [dashboard.orders, queueKey]);
  const displayedStart = dashboard.totalCount === 0 ? 0 : page * pageSize + 1;
  const displayedEnd = Math.min((page + 1) * pageSize, dashboard.totalCount);
  const selectedLocationName = filters.branchId
    ? dashboard.branches.find((branch) => branch.id === filters.branchId)?.branch_name ?? 'selected location'
    : null;
  const selectedOrder = useMemo(
    () => queueOrders.find((order) => order.order_id === selectedOrderId) ?? null,
    [selectedOrderId, queueOrders],
  );

  useEffect(() => {
    if (dashboard.totalCount === 0) {
      if (page !== 0) setPage(0);
      return;
    }
    const maxPage = Math.max(0, Math.ceil(dashboard.totalCount / pageSize) - 1);
    if (page > maxPage) setPage(maxPage);
  }, [dashboard.totalCount, page, pageSize]);

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleMarkReady = async (orderId: string, readyType: ReadyTransition = 'ironing') => {
    if (readyingOrderId) return;
    setReadyingOrderId(orderId);
    setReadyError(null);
    setReadyFeedback(null);
    try {
      await markServiceOrderReady(orderId, readyType);
      await dashboard.refetch();
      setReadyFeedback(readyType === 'washing' ? 'Washing Ready.' : 'Ironing Ready.');
    } catch (nextError) {
      setReadyError(nextError instanceof Error ? nextError.message : 'Unable to mark service order ready.');
    } finally {
      setReadyingOrderId(null);
    }
  };

  const setFilters = (patch: Partial<OperationsDashboardFilterState>) => {
    const next = { ...filters, ...patch };
    setPage(0);
    const params = new URLSearchParams();
    if (next.dateScope !== defaultFilters.dateScope) params.set('dateScope', next.dateScope);
    params.set('branchId', next.branchId || 'all');
    if (next.service) params.set('service', next.service);
    if (next.stage) params.set('stage', next.stage);
    if (next.priority) params.set('priority', next.priority);
    if (next.search) params.set('search', next.search);
    void setSearchParams(params, { replace: true });
  };

  const fetchDailyOrders = async () => {
    const { from, to } = dailyRange(dailyDateMode, dailyFromDate, dailyToDate);
    if (!from || !to || from > to) {
      setDailyError('Choose a valid date range.');
      return [] as OperationsInProcessOrderRow[];
    }

    setDailyLoading(true);
    setDailyError(null);
    setDailyLimited(false);
    try {
      const rows: OperationsInProcessOrderRow[] = [];
      const pageSizeForFetch = 100;
      const maxPages = 50;
      for (let nextPage = 0; nextPage < maxPages; nextPage += 1) {
        const result = await fetchOperationsInProcessOrdersV2(
          {
            branchId: dailyBranchId || undefined,
            service: dailyServiceId || undefined,
            stage: dailyStage || undefined,
            search: dailySearch || undefined,
          },
          nextPage,
          pageSizeForFetch,
        );
        rows.push(...result.rows);
        if (rows.length >= result.totalCount || result.rows.length < pageSizeForFetch) break;
        if (nextPage === maxPages - 1) setDailyLimited(true);
      }

      const filtered = rows.filter((row) => {
        const placedDate = toIndiaDate(row.placed_at ?? row.order_date);
        if (placedDate < from || placedDate > to) return false;
        if (dailyPriority === 'express' && !row.is_express) return false;
        if (dailyPriority === 'normal' && row.is_express) return false;
        if (dailyPaymentStatus && row.payment_status !== dailyPaymentStatus) return false;
        if (dailyDeliveryType && row.delivery_type !== dailyDeliveryType) return false;
        return true;
      });

      setDailyRows(filtered);
      return filtered;
    } catch (nextError) {
      setDailyError(nextError instanceof Error ? nextError.message : 'Unable to load daily orders.');
      setDailyRows([]);
      return [] as OperationsInProcessOrderRow[];
    } finally {
      setDailyLoading(false);
    }
  };

  const resetDailyFilters = () => {
    setDailyDateMode('today');
    setDailyFromDate(indiaDate());
    setDailyToDate(indiaDate());
    setDailyBranchId('');
    setDailyServiceId('');
    setDailyStage('');
    setDailyPriority('');
    setDailyPaymentStatus('');
    setDailyDeliveryType('');
    setDailySearch('');
    setDailyRows([]);
    setDailyError(null);
    setDailyLimited(false);
  };

  const exportDailyOrders = async () => {
    setDailyExporting(true);
    try {
      const rows = await fetchDailyOrders();
      if (rows.length === 0) {
        setDailyError('No daily orders match the selected filters.');
        return;
      }
      const { from, to } = dailyRange(dailyDateMode, dailyFromDate, dailyToDate);
      const financialRows = await fetchOperationsOrderExportRows({
        branchId: dailyBranchId,
        service: dailyServiceId,
        stage: dailyStage,
        priority: '',
        search: dailySearch,
        dateScope: 'all',
        startDate: from,
        endDate: to,
      });
      const financialByOrderId = new Map(financialRows.map((row) => [exportRowKey(row), row]));
      downloadXlsx(
        `daily-orders-${from}-to-${to}.xlsx`,
        [
          { header: 'Order Number', value: (row) => row.order_number },
          { header: 'Batch ID', value: (row) => row.order_batch_id },
          { header: 'Placed Date/Time', value: (row) => formatIndiaDateTime(row.placed_at ?? row.order_date) },
          { header: 'Branch', value: (row) => row.branch_name },
          { header: 'Customer', value: (row) => row.customer_name },
          { header: 'Mobile', value: (row) => row.customer_mobile ?? '' },
          { header: 'Service', value: (row) => row.service_name ?? '' },
          { header: 'Garments / Quantity', value: itemSummary },
          { header: 'Pieces', value: (row) => row.total_pieces },
          { header: 'Service Total', value: (row) => formatExportCurrency(toNumber(row.service_total)) },
          { header: 'Service Paid', value: (row) => formatExportCurrency(toNumber(row.total_paid)) },
          { header: 'Batch Paid', value: (row) => formatExportCurrency(toNumber(financialByOrderId.get(row.order_id)?.batchTotalPaid ?? row.total_paid)) },
          { header: 'Unallocated Batch Paid', value: (row) => formatExportCurrency(toNumber(financialByOrderId.get(row.order_id)?.unallocatedBatchPaid ?? row.unallocated_batch_paid)) },
          { header: 'Calculated Service Balance', value: (row) => row.payment_allocation_status === 'unallocated_batch_payment' ? 'allocation_unknown' : formatExportCurrency(toNumber(row.balance_amount)) },
          { header: 'Payment Allocation', value: (row) => row.payment_allocation_status ?? '' },
          { header: 'Payment Status', value: (row) => row.payment_status ?? '' },
          { header: 'Stage', value: (row) => row.current_stage ?? '' },
          { header: 'Priority', value: (row) => (row.is_express ? 'Express' : 'Normal') },
          { header: 'Delivery Type', value: (row) => row.delivery_type ?? '' },
          { header: 'Due Date', value: (row) => formatIndiaDateTime(row.expected_delivery_at) },
          { header: 'Status', value: (row) => row.order_status ?? '' },
        ],
        rows,
      );
    } finally {
      setDailyExporting(false);
    }
  };

  const handleExportOrders = async () => {
    if (!queueKey) return;
    setExporting(true);
    setExportError(null);
    try {
      const { startDate, endDate } = resolveExportDates(exportDateMode, exportStartDate, exportEndDate, exportMonth);
      const exportRows = await fetchOperationsOrderExportRows({
        ...filters,
        queueKey,
        startDate,
        endDate,
      });
      downloadCsv(
        `${queueKey}-orders-${startDate}-to-${endDate}.csv`,
        [
          { header: 'Order ID', value: (row) => row.orderNumber },
          { header: 'Batch ID', value: (row) => row.batchNumber },
          { header: 'Order Date', value: (row) => row.orderDate },
          { header: 'Confirmed At', value: (row) => row.confirmedAt },
          { header: 'Branch', value: (row) => row.branchName },
          { header: 'Customer', value: (row) => row.customerName },
          { header: 'Order Type', value: (row) => orderTypeLabel(row.orderType) },
          { header: 'Service', value: (row) => row.serviceName },
          { header: 'Current Stage', value: (row) => row.currentStage },
          { header: 'Status', value: (row) => row.status },
          { header: 'Pieces', value: (row) => row.totalPieces },
          { header: 'Total', value: (row) => formatExportCurrency(row.grandTotal) },
          { header: 'Service Paid', value: (row) => formatExportCurrency(row.totalPaid) },
          { header: 'Batch Paid', value: (row) => formatExportCurrency(row.batchTotalPaid) },
          { header: 'Unallocated Batch Paid', value: (row) => formatExportCurrency(row.unallocatedBatchPaid) },
          { header: 'Calculated Service Balance', value: (row) => formatExportCurrency(row.balanceAmount) },
          { header: 'Payment Status', value: (row) => row.paymentStatus },
          { header: 'Expected Delivery', value: (row) => row.expectedDeliveryAt },
          { header: 'Actual Delivery Date', value: (row) => row.actualDeliveryDate ?? '' },
          { header: 'Delivery Recorded At', value: (row) => row.deliveredAt ?? '' },
          { header: 'Latest Payment Date', value: (row) => row.latestPaymentDate ?? '' },
        ],
        exportRows,
      );
      setExportOpen(false);
    } catch (nextError) {
      setExportError(nextError instanceof Error ? nextError.message : 'Unable to export orders.');
    } finally {
      setExporting(false);
    }
  };

  if (isLoading) {
    return (
      <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!employee || employee.role !== 'operations_manager') {
    return (
      <Alert severity="info">
        Sign in with an Operations Manager account to view operations data.
      </Alert>
    );
  }

  if (!queueKey) {
    return (
      <Alert severity="warning">
        Unknown operations queue.
      </Alert>
    );
  }

  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <OperationsDashboardHeader
        currentDateLabel={currentDateLabel()}
        employeeName={employee.employee_name}
        employeeRole={employee.role}
        employeeBranchName={employee.branch_name ?? ''}
        refreshing={dashboard.loading}
        onRefresh={() => {
          void dashboard.refetch();
        }}
        onLogout={() => {
          void handleLogout();
        }}
      />

      <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
          <Box>
            <Button
              startIcon={<ArrowBackRoundedIcon />}
              onClick={() => navigate(`/${location.search}`)}
              sx={{ mb: 1 }}
            >
              Back to Dashboard
            </Button>
            <Typography variant="h5" sx={{ fontWeight: 800 }}>
              {getQueueTitle(queueKey)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {getQueueSubtitle(queueKey)}
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
              {dashboard.totalCount > 0
                ? `${displayedStart}-${displayedEnd} of ${dashboard.totalCount} orders`
                : '0 orders'}
            </Typography>
            <Button
              variant="outlined"
              startIcon={<FileDownloadRoundedIcon />}
              onClick={() => setExportOpen(true)}
              sx={{ fontWeight: 800 }}
            >
              Export Orders
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {dashboard.error ? (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => void dashboard.refetch()}>
              Retry
            </Button>
          }
        >
          {dashboard.error}
        </Alert>
      ) : null}

      {readyingOrderId ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          Marking service order ready...
        </Alert>
      ) : null}

      {readyFeedback ? (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setReadyFeedback(null)}>
          {readyFeedback}
        </Alert>
      ) : null}

      {readyError ? (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setReadyError(null)}>
          {readyError}
        </Alert>
      ) : null}

      {whatsAppFeedback ? (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setWhatsAppFeedback(null)}>
          {whatsAppFeedback}
        </Alert>
      ) : null}

      {whatsAppOrder?.order_batch_id && (
        <WhatsAppRecipientDialog
          batchId={whatsAppOrder.order_batch_id}
          contactMobile={whatsAppOrder.customer_mobile}
          buildUrl={(mobile) => buildOrderWhatsAppUrl(whatsAppOrder, mobile)}
          onClose={() => setWhatsAppOrder(null)}
          onOpened={() => setWhatsAppFeedback('WhatsApp opened in a new tab.')}
        />
      )}

      <OperationsFilterToolbar
        {...filters}
        branchId={filters.branchId}
        branches={dashboard.branches}
        services={dashboard.services}
        loadingBranches={dashboard.branchesLoading}
        loadingServices={dashboard.servicesLoading}
        servicesError={dashboard.servicesError}
        stageOptions={getStageOptions(dashboard.stages)}
        priorityOptions={['normal', 'high', 'urgent']}
        onChange={setFilters}
        onReset={() => setFilters(defaultFilters)}
      />

      <Paper variant="outlined" sx={{ mt: 2, p: 1.5, borderRadius: 3 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.25} sx={{ justifyContent: 'space-between', alignItems: { md: 'center' }, mb: 1.25 }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 900 }}>
              Daily Orders
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Active OM orders by placed date. Export uses every matching fetched row, not only the visible queue page.
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button
              variant="outlined"
              startIcon={dailyLoading ? <CircularProgress color="inherit" size={18} /> : <SearchRoundedIcon />}
              onClick={() => void fetchDailyOrders()}
              disabled={dailyLoading || dailyExporting}
              sx={{ fontWeight: 800 }}
            >
              Apply Filters
            </Button>
            <Button
              variant="contained"
              startIcon={dailyExporting ? <CircularProgress color="inherit" size={18} /> : <FileDownloadRoundedIcon />}
              onClick={() => void exportDailyOrders()}
              disabled={dailyLoading || dailyExporting}
              sx={{ fontWeight: 800 }}
            >
              Export Excel
            </Button>
          </Stack>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 1 }}>
          <FormControl size="small">
            <InputLabel id="daily-date-mode-label">Date</InputLabel>
            <Select labelId="daily-date-mode-label" label="Date" value={dailyDateMode} onChange={(event) => setDailyDateMode(event.target.value as DailyDateMode)}>
              <MenuItem value="today">Today</MenuItem>
              <MenuItem value="yesterday">Yesterday</MenuItem>
              <MenuItem value="custom">Custom Range</MenuItem>
            </Select>
          </FormControl>
          <TextField
            size="small"
            type="date"
            label="From"
            value={dailyDateMode === 'custom' ? dailyFromDate : dailyRange(dailyDateMode, dailyFromDate, dailyToDate).from}
            disabled={dailyDateMode !== 'custom'}
            onChange={(event) => setDailyFromDate(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            type="date"
            label="To"
            value={dailyDateMode === 'custom' ? dailyToDate : dailyRange(dailyDateMode, dailyFromDate, dailyToDate).to}
            disabled={dailyDateMode !== 'custom'}
            onChange={(event) => setDailyToDate(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <FormControl size="small">
            <InputLabel id="daily-branch-label">Branch</InputLabel>
            <Select labelId="daily-branch-label" label="Branch" value={dailyBranchId} onChange={(event) => setDailyBranchId(String(event.target.value))}>
              <MenuItem value="">All Branches</MenuItem>
              {dashboard.branches.map((branch) => (
                <MenuItem key={branch.id} value={branch.id}>{branch.branch_name}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel id="daily-service-label">Service</InputLabel>
            <Select labelId="daily-service-label" label="Service" value={dailyServiceId} onChange={(event) => setDailyServiceId(String(event.target.value))}>
              <MenuItem value="">All Services</MenuItem>
              {dashboard.services.map((service) => (
                <MenuItem key={service.id} value={service.id}>{service.service_name}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel id="daily-stage-label">Stage</InputLabel>
            <Select labelId="daily-stage-label" label="Stage" value={dailyStage} onChange={(event) => setDailyStage(String(event.target.value))}>
              <MenuItem value="">All Stages</MenuItem>
              {getStageOptions(dashboard.stages).map((option) => (
                <MenuItem key={option} value={option}>{option}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel id="daily-priority-label">Priority</InputLabel>
            <Select labelId="daily-priority-label" label="Priority" value={dailyPriority} onChange={(event) => setDailyPriority(event.target.value as DailyPriorityFilter)}>
              <MenuItem value="">Express + Normal</MenuItem>
              <MenuItem value="express">Express</MenuItem>
              <MenuItem value="normal">Normal</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel id="daily-payment-label">Payment</InputLabel>
            <Select labelId="daily-payment-label" label="Payment" value={dailyPaymentStatus} onChange={(event) => setDailyPaymentStatus(String(event.target.value))}>
              <MenuItem value="">All Payments</MenuItem>
              <MenuItem value="paid">Paid</MenuItem>
              <MenuItem value="partially_paid">Partially Paid</MenuItem>
              <MenuItem value="unpaid">Unpaid</MenuItem>
              <MenuItem value="allocation_unknown">Allocation Unknown</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel id="daily-delivery-label">Delivery</InputLabel>
            <Select labelId="daily-delivery-label" label="Delivery" value={dailyDeliveryType} onChange={(event) => setDailyDeliveryType(String(event.target.value))}>
              <MenuItem value="">All Delivery Types</MenuItem>
              <MenuItem value="customer_pickup">Customer Pickup</MenuItem>
              <MenuItem value="home_delivery">Home Delivery</MenuItem>
            </Select>
          </FormControl>
          <TextField
            size="small"
            label="Order / Customer / Mobile"
            value={dailySearch}
            onChange={(event) => setDailySearch(event.target.value)}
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
          <Button variant="outlined" startIcon={<RestartAltRoundedIcon />} onClick={resetDailyFilters} sx={{ minHeight: 40 }}>
            Reset Filters
          </Button>
        </Box>

        {dailyError ? <Alert severity="error" sx={{ mt: 1.25 }}>{dailyError}</Alert> : null}
        {dailyLimited ? <Alert severity="warning" sx={{ mt: 1.25 }}>Daily Orders reached the 5,000-row safety limit. Narrow filters before exporting.</Alert> : null}
        {!dailyLoading && !dailyError && dailyRows.length === 0 ? (
          <Alert severity="info" sx={{ mt: 1.25 }}>Apply filters to load Daily Orders.</Alert>
        ) : null}
        {dailyRows.length > 0 ? (
          <Box sx={{ mt: 1.25, display: 'grid', gap: 0.75 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip size="small" label={`${dailyRows.length} matching active orders`} color="primary" variant="outlined" />
              <Chip size="small" label={`Total: ${formatExportCurrency(dailyRows.reduce((sum, row) => sum + toNumber(row.service_total), 0))}`} variant="outlined" />
            </Stack>
            {dailyRows.slice(0, 8).map((row) => (
              <Box key={row.order_id} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '140px 1fr 140px 140px' }, gap: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, p: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 900 }}>{row.order_number}</Typography>
                <Typography variant="body2">{row.customer_name} • {row.service_name ?? 'Service'} • {itemSummary(row) || `${row.total_pieces} pcs`}</Typography>
                <Typography variant="body2" color="text.secondary">{row.branch_name}</Typography>
                <Typography variant="body2" sx={{ fontWeight: 800 }}>{formatExportCurrency(toNumber(row.service_total))}</Typography>
              </Box>
            ))}
            {dailyRows.length > 8 ? (
              <Typography variant="caption" color="text.secondary">Showing first 8 rows. Export Excel includes all loaded matching rows.</Typography>
            ) : null}
          </Box>
        ) : null}
      </Paper>

      <Paper variant="outlined" sx={{ mt: 2, borderRadius: 3, overflow: 'hidden' }}>
        <OperationsOrderPreviewTable
          columns={[
            { key: 'order', label: 'Order ID', minWidth: 124 },
            { key: 'customer', label: 'Customer', minWidth: 164 },
            { key: 'branch', label: 'Branch', minWidth: 140 },
            { key: 'service', label: 'Service', minWidth: 120 },
            { key: 'items', label: 'Pieces', align: 'right', minWidth: 88 },
            { key: 'currentStage', label: 'Current Stage', minWidth: 144 },
            { key: 'priority', label: 'Priority', minWidth: 120 },
            { key: 'delivery', label: 'Delivery', minWidth: 160 },
            { key: 'action', label: 'Action', minWidth: 100 },
          ]}
          rows={queueOrders}
          loading={dashboard.loading}
          maxRows={10}
          emptyMessage={`No orders currently in ${getQueueTitle(queueKey)}${selectedLocationName ? ` for ${selectedLocationName}` : ''}.`}
          onOpenDetails={(order) => setSelectedOrderId(order.order_id)}
          onBranchTransfer={() => navigate('/operations/branch-transfers')}
          onEditOrder={(order) => {
            if (!order.order_batch_id) return;
            navigate(`/operations/orders/${order.order_batch_id}/edit`, {
              state: { editBatch: order, returnTo: `${location.pathname}${location.search}` },
            });
          }}
          onMarkReady={(order, readyType) => void handleMarkReady(order.order_id, readyType)}
          onWhatsAppOrder={(order) => {
            setWhatsAppFeedback(null);
            setWhatsAppOrder(order);
          }}
          readyOrderId={readyingOrderId}
          onRowClick={(order) => setSelectedOrderId(order.order_id)}
        />
        <TablePagination
          component="div"
          count={dashboard.totalCount}
          page={page}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[25, 50, 100]}
          onPageChange={(_event, nextPage) => setPage(nextPage)}
          onRowsPerPageChange={(event) => {
            setPage(0);
            setPageSize(Number(event.target.value));
          }}
          sx={{
            borderTop: '1px solid',
            borderColor: 'divider',
            '& .MuiTablePagination-toolbar': {
              minHeight: 44,
              px: 1.5,
            },
          }}
        />
      </Paper>

      <OperationsOrderDetailsDrawer
        order={selectedOrder}
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
      />

      <Dialog open={exportOpen} onClose={() => !exporting && setExportOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Export Orders</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {exportError ? <Alert severity="error">{exportError}</Alert> : null}
            <FormControl fullWidth size="small">
              <InputLabel>Date Range</InputLabel>
              <Select
                label="Date Range"
                value={exportDateMode}
                onChange={(event) => setExportDateMode(event.target.value as ExportDateMode)}
              >
                <MenuItem value="today">Today</MenuItem>
                <MenuItem value="custom">Custom Range</MenuItem>
                <MenuItem value="month">Month</MenuItem>
              </Select>
            </FormControl>
            {exportDateMode === 'custom' ? (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  label="Start"
                  value={exportStartDate}
                  onChange={(event) => setExportStartDate(event.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  label="End"
                  value={exportEndDate}
                  onChange={(event) => setExportEndDate(event.target.value)}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Stack>
            ) : null}
            {exportDateMode === 'month' ? (
              <TextField
                fullWidth
                size="small"
                type="month"
                label="Month"
                value={exportMonth}
                onChange={(event) => setExportMonth(event.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            ) : null}
            <Typography variant="body2" color="text.secondary">
              The export preserves the current queue, branch, service, stage, priority and search filters.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExportOpen(false)} disabled={exporting}>Cancel</Button>
          <Button
            variant="contained"
            startIcon={exporting ? <CircularProgress color="inherit" size={18} /> : <FileDownloadRoundedIcon />}
            onClick={() => void handleExportOrders()}
            disabled={exporting}
            sx={{ fontWeight: 800 }}
          >
            Export CSV
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default function OperationsQueuePage() {
  const { queueKey: rawQueueKey } = useParams<{ queueKey: string }>();
  const queueKey = isQueueKey(rawQueueKey) ? rawQueueKey : null;

  if (queueKey === 'in-process') {
    return (
      <InProcessPage
        title="In Process"
        subtitle="All authorized branch orders that are not yet delivered"
        scope="operations"
      />
    );
  }

  return <OperationsQueuePageContent rawQueueKey={rawQueueKey} />;
}
