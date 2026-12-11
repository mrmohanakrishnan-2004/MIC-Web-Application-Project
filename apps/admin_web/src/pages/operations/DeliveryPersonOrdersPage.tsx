import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TwoWheelerRoundedIcon from '@mui/icons-material/TwoWheelerRounded';

import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabase';
import {
  DATE_RANGE_OPTIONS,
  getDateRangeBounds,
  getTodayIso,
  isDateInRange,
  type DateRangePreset,
} from '../../features/expenses/dateFilterUtils';
import OperationsSidebar from './components/OperationsSidebar';

type RpcDeliveryRow = {
  id: string;
  batch_number: string | null;
  order_date: string | null;
  created_at: string;
  delivered_at: string | null;
  actual_delivery_date: string | null;
  delivery_type: string | null;
  status: string | null;
  payment_status: string | null;
  grand_total: number | null;
  total_pieces: number | null;
  notes: string | null;
  branch_id: string | null;
  branch_name: string | null;
  customer_name: string | null;
  customer_mobile: string | null;
  order_numbers: string[] | null;
  services_summary: string | null;
  orders_pieces: number | null;
  orders_total: number | null;
  effective_delivery_at: string | null;
};

type ParsedDeliveryRow = {
  id: string;
  orderNumbers: string[];
  servicesSummary: string;
  dateDisplay: string;
  timeDisplay: string;
  dateIso: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerMobile: string;
  deliveryPersonName: string;
  deliveryNotes: string;
  totalPieces: number;
  grandTotal: number;
  paymentStatus: string;
  status: string;
};

const DELIVERY_TAG_REGEX = /\[Delivery Person:\s*([^\]|]+?)(?:\s*\|\s*Notes:\s*([^\]]*))?\]/i;

function parseDeliveryTag(notes: string | null): { person: string; note: string } {
  if (!notes) return { person: '', note: '' };
  const match = notes.match(DELIVERY_TAG_REGEX);
  if (match) {
    return {
      person: (match[1] ?? '').trim(),
      note: (match[2] ?? '').trim(),
    };
  }
  return { person: '', note: notes.trim() };
}

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount || 0);

const formatShortDate = (value: string | null | undefined) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

const formatShortTime = (value: string | null | undefined) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
};

const toIstDateIso = (value: string | null | undefined) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return year && month && day ? `${year}-${month}-${day}` : '';
};

export default function DeliveryPersonOrdersPage() {
  const { employee } = useAuth();
  const isOperationsManager = employee?.role === 'operations_manager';
  const theme = useTheme();
  const isDesktopSidebar = useMediaQuery(theme.breakpoints.up('lg'));
  const [mobileOmSidebarOpen, setMobileOmSidebarOpen] = useState(false);

  const [rows, setRows] = useState<ParsedDeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState(getTodayIso);
  const [customEndDate, setCustomEndDate] = useState(getTodayIso);
  const [branchFilter, setBranchFilter] = useState('all');
  const [personFilter, setPersonFilter] = useState('all');
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [batchesRes, branchesRes] = await Promise.all([
        supabase.rpc('operations_delivery_person_orders'),
        supabase.from('branches').select('id, branch_name').order('branch_name'),
      ]);

      if (batchesRes.error) throw batchesRes.error;
      if (!branchesRes.error && branchesRes.data) {
        setBranches(
          branchesRes.data.map((b) => ({
            id: String(b.id),
            name: String(b.branch_name ?? 'Branch'),
          })),
        );
      }

      const rawList = (batchesRes.data ?? []) as unknown as RpcDeliveryRow[];
      const mapped: ParsedDeliveryRow[] = rawList.map((b) => {
        const orderNumbers = Array.isArray(b.order_numbers) ? b.order_numbers.filter(Boolean) : [];
        if (orderNumbers.length === 0 && b.batch_number) orderNumbers.push(b.batch_number);
        const parsed = parseDeliveryTag(b.notes);
        const deliveryDate = b.effective_delivery_at || b.actual_delivery_date || b.delivered_at || b.order_date || b.created_at;

        return {
          id: b.id,
          orderNumbers,
          servicesSummary: b.services_summary ?? '',
          dateDisplay: formatShortDate(deliveryDate),
          timeDisplay: formatShortTime(b.delivered_at || b.created_at),
          dateIso: toIstDateIso(deliveryDate),
          branchId: b.branch_id ?? '',
          branchName: b.branch_name ?? 'Branch',
          customerName: b.customer_name ?? 'Customer',
          customerMobile: b.customer_mobile ?? '',
          deliveryPersonName: parsed.person,
          deliveryNotes: parsed.note,
          totalPieces: Number(b.total_pieces ?? 0) || Number(b.orders_pieces ?? 0),
          grandTotal: Math.max(Number(b.grand_total ?? 0), Number(b.orders_total ?? 0)),
          paymentStatus: (b.payment_status ?? 'unpaid').replaceAll('_', ' '),
          status: (b.status ?? 'pending').replaceAll('_', ' '),
        };
      });

      setRows(mapped);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Unable to load Delivery Person Orders.';
      setError(msg);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const deliveryPersonOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.deliveryPersonName).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [rows],
  );

  const dateBounds = useMemo(
    () => getDateRangeBounds(datePreset, customStartDate, customEndDate),
    [datePreset, customStartDate, customEndDate],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (!isDateInRange(row.dateIso, dateBounds)) return false;
      if (branchFilter !== 'all' && row.branchId !== branchFilter) return false;
      if (personFilter === 'assigned' && !row.deliveryPersonName) return false;
      if (personFilter !== 'all' && personFilter !== 'assigned' && row.deliveryPersonName !== personFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.orderNumbers.some((n) => n.toLowerCase().includes(q)) ||
        row.customerName.toLowerCase().includes(q) ||
        row.customerMobile.toLowerCase().includes(q) ||
        row.deliveryPersonName.toLowerCase().includes(q) ||
        row.deliveryNotes.toLowerCase().includes(q) ||
        row.branchName.toLowerCase().includes(q)
      );
    });
  }, [rows, dateBounds, branchFilter, personFilter, search]);

  const totalAmount = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.grandTotal, 0),
    [filteredRows],
  );

  const totalPieces = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.totalPieces, 0),
    [filteredRows],
  );

  const content = (
    <Box sx={{ p: { xs: 1, md: 1.5 }, width: '100%' }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ mb: 1.25, justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' } }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          {isOperationsManager && !isDesktopSidebar && (
            <IconButton onClick={() => setMobileOmSidebarOpen(true)} size="small" aria-label="Open menu">
              <MenuRoundedIcon />
            </IconButton>
          )}
          <TwoWheelerRoundedIcon color="primary" />
          <Typography variant="h5" sx={{ fontWeight: 900, lineHeight: 1.2 }}>
            Delivery Person Orders
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Chip label={`Orders: ${filteredRows.length}`} color="primary" variant="outlined" sx={{ fontWeight: 800 }} />
          <Chip label={`Total: ${formatCurrency(totalAmount)}`} color="success" variant="outlined" sx={{ fontWeight: 800 }} />
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshRoundedIcon />}
            onClick={() => void loadOrders()}
            disabled={loading}
          >
            Refresh
          </Button>
        </Stack>
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mb: 1.25 }}>
        <Paper variant="outlined" sx={{ p: 1.25, flex: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            DELIVERY PERSON ORDERS COUNT
          </Typography>
          <Typography variant="h4" sx={{ fontWeight: 900, color: 'primary.main' }}>
            {filteredRows.length}
          </Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.25, flex: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            TOTAL PIECES
          </Typography>
          <Typography variant="h4" sx={{ fontWeight: 900 }}>
            {totalPieces}
          </Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.25, flex: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            TOTAL AMOUNT
          </Typography>
          <Typography variant="h4" sx={{ fontWeight: 900, color: 'success.main' }}>
            {formatCurrency(totalAmount)}
          </Typography>
        </Paper>
      </Stack>

      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search by Order ID, Customer, Mobile, Delivery Person Name, or Notes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
          <FormControl size="small" sx={{ minWidth: 165 }}>
            <InputLabel>Date Filter</InputLabel>
            <Select
              label="Date Filter"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
            >
              {DATE_RANGE_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {datePreset === 'custom' && (
            <>
              <TextField
                size="small"
                type="date"
                label="From Date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ minWidth: 155 }}
              />
              <TextField
                size="small"
                type="date"
                label="To Date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ minWidth: 155 }}
              />
            </>
          )}
          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel>Branches</InputLabel>
            <Select label="Branches" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
              <MenuItem value="all">All Branches</MenuItem>
              {branches.map((b) => (
                <MenuItem key={b.id} value={b.id}>
                  {b.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 210 }}>
            <InputLabel>Name</InputLabel>
            <Select label="Name" value={personFilter} onChange={(e) => setPersonFilter(e.target.value)}>
              <MenuItem value="all">All Delivery Persons</MenuItem>
              <MenuItem value="assigned">With Delivery Person Name</MenuItem>
              {deliveryPersonOptions.map((name) => (
                <MenuItem key={name} value={name}>
                  {name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {(datePreset !== 'all' || branchFilter !== 'all' || personFilter !== 'all' || search) && (
            <Button
              size="small"
              onClick={() => {
                setDatePreset('all');
                setCustomStartDate(getTodayIso());
                setCustomEndDate(getTodayIso());
                setBranchFilter('all');
                setPersonFilter('all');
                setSearch('');
              }}
              sx={{ whiteSpace: 'nowrap' }}
            >
              Clear
            </Button>
          )}
        </Stack>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Paper variant="outlined">
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800 }}>#</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Order ID</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Date</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Branch</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Customer</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Delivery Person</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Notes</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="right">Pieces</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="right">Total</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                      No Delivery Person orders found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRows.map((row, index) => (
                    <TableRow key={row.id} hover>
                      <TableCell>{index + 1}</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>
                        {row.orderNumbers.join(', ') || '-'}
                        {row.servicesSummary ? (
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            {row.servicesSummary}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {row.dateDisplay}
                        </Typography>
                        {row.timeDisplay ? (
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            {row.timeDisplay}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell>{row.branchName}</TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {row.customerName}
                        </Typography>
                        {row.customerMobile ? (
                          <Typography variant="caption" color="text.secondary">
                            {row.customerMobile}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {row.deliveryPersonName ? (
                          <Chip
                            size="small"
                            label={row.deliveryPersonName}
                            color="primary"
                            variant="outlined"
                            sx={{ fontWeight: 700 }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Home Delivery
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ maxWidth: 260 }}>
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                          {row.deliveryNotes || '-'}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{row.totalPieces}</TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {formatCurrency(row.grandTotal)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'capitalize' }}>
                          {row.paymentStatus}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={row.status}
                          color={row.status.includes('delivered') || row.status.includes('completed') ? 'success' : 'default'}
                          sx={{ textTransform: 'capitalize', fontWeight: 700 }}
                        />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </Box>
  );

  if (!isOperationsManager) {
    return content;
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      {!isDesktopSidebar ? (
        <Drawer
          variant="temporary"
          open={mobileOmSidebarOpen}
          onClose={() => setMobileOmSidebarOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{ '& .MuiDrawer-paper': { width: 248, boxSizing: 'border-box' } }}
        >
          <OperationsSidebar
            employeeName={employee?.employee_name ?? ''}
            employeeRole={employee?.role ?? 'operations_manager'}
            employeeBranchName={employee?.branch_name}
          />
        </Drawer>
      ) : (
        <Box
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: 248,
            height: '100vh',
            zIndex: (t) => t.zIndex.appBar - 1,
          }}
        >
          <OperationsSidebar
            employeeName={employee?.employee_name ?? ''}
            employeeRole={employee?.role ?? 'operations_manager'}
            employeeBranchName={employee?.branch_name}
          />
        </Box>
      )}
      <Box sx={{ minWidth: 0, pl: { xs: 0, lg: '248px' } }}>
        {content}
      </Box>
    </Box>
  );
}
