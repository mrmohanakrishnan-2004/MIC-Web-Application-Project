import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';

import { useAuth } from '../../auth/AuthProvider';
import {
  DATE_RANGE_OPTIONS,
  getDateRangeBounds,
  getTodayIso,
  isDateInRange,
  type DateRangePreset,
} from '../../features/expenses/dateFilterUtils';
import PnlChartsSection from '../../features/ownerPnl/PnlChartsSection';
import { formatPaiseInr } from '../../features/ownerPnl/pnlEngine';
import {
  PAYMENT_MODE_OPTIONS,
  PNL_CATEGORIES,
  buildPnlLedgerItems,
  fetchPnlLedgerSources,
  matchesPaymentMode,
  type ExpenseRow,
  type OrderPaymentIncomeRow,
  type PaymentModeFilter,
  type PnlCategoryGroup,
  type RevenueRow,
} from '../../features/ownerPnl/pnlLedgerUtils';
import type { PnlBranch } from '../../features/ownerPnl/pnlTypes';

type CategoryFilter = 'all' | PnlCategoryGroup;

export default function OwnerReportsPage() {
  const { session } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('MIC');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [paymentModeFilter, setPaymentModeFilter] = useState<PaymentModeFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState(getTodayIso);
  const [customEndDate, setCustomEndDate] = useState(getTodayIso);

  const [branches, setBranches] = useState<PnlBranch[]>([]);
  const [revenues, setRevenues] = useState<RevenueRow[]>([]);
  const [orderPayments, setOrderPayments] = useState<OrderPaymentIncomeRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ??
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

  const loadData = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchPnlLedgerSources(session.access_token, supabaseUrl, supabaseAnonKey);
      if (res.branches.length > 0) setBranches(res.branches);
      setRevenues(res.revenues);
      setOrderPayments(res.orderPayments);
      setExpenses(res.expenses);
      if (res.revenueError) setErrorMsg(res.revenueError);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Profit & Loss report data.');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const baseItems = useMemo(() => {
    const dateBounds = getDateRangeBounds(dateFilter, customStartDate, customEndDate);
    return buildPnlLedgerItems(revenues, expenses, branches, orderPayments)
      .filter((item) => (branchFilter === 'all' ? true : item.branchId === branchFilter))
      .filter((item) => matchesPaymentMode(item, paymentModeFilter))
      .filter((item) => isDateInRange(item.date, dateBounds));
  }, [revenues, orderPayments, expenses, branches, branchFilter, paymentModeFilter, dateFilter, customStartDate, customEndDate]);

  const categorySummaries = useMemo(
    () =>
      PNL_CATEGORIES.map((cat) => {
        const items = baseItems.filter((i) => i.categoryGroup === cat);
        const incomePaise = items.reduce((s, i) => s + i.incomePaise, 0);
        const expensePaise = items.reduce((s, i) => s + i.expensePaise, 0);
        const profitPaise = incomePaise - expensePaise;
        return { cat, items, incomePaise, expensePaise, profitPaise };
      }),
    [baseItems],
  );

  const filteredItems = useMemo(
    () =>
      selectedCategory === 'all'
        ? baseItems
        : baseItems.filter((item) => item.categoryGroup === selectedCategory),
    [baseItems, selectedCategory],
  );

  const summary = useMemo(() => {
    const incomePaise = filteredItems.reduce((sum, i) => sum + i.incomePaise, 0);
    const expensePaise = filteredItems.reduce((sum, i) => sum + i.expensePaise, 0);
    const profitPaise = incomePaise - expensePaise;
    const marginPct = incomePaise > 0 ? ((profitPaise / incomePaise) * 100).toFixed(1) : '0.0';
    return { incomePaise, expensePaise, profitPaise, marginPct };
  }, [filteredItems]);

  const isProfit = summary.profitPaise >= 0;
  const categoryLabel = selectedCategory === 'all' ? 'All Categories' : selectedCategory;

  return (
    <Box sx={{ p: { xs: 1.5, md: 2.5 }, maxWidth: 1400, mx: 'auto' }}>
      <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', borderColor: '#e2e8f0' }}>
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          spacing={1.5}
          sx={{
            px: 2,
            py: 1.75,
            borderBottom: '1px solid #e2e8f0',
            bgcolor: '#f8fafc',
            justifyContent: 'space-between',
            alignItems: { xs: 'stretch', lg: 'center' },
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a' }}>
              Reports &amp; P&amp;L Visualizations
            </Typography>
            {categorySummaries.map((sec) => {
              const selected = selectedCategory === sec.cat;
              const secProfit = sec.profitPaise >= 0;
              return (
                <Chip
                  key={sec.cat}
                  size="small"
                  clickable
                  onClick={() => setSelectedCategory(sec.cat)}
                  label={`${sec.cat}: ${formatPaiseInr(sec.profitPaise)}`}
                  variant={selected ? 'filled' : 'outlined'}
                  sx={{
                    fontWeight: 700,
                    bgcolor: selected ? (secProfit ? '#0f766e' : '#b91c1c') : '#ffffff',
                    color: selected ? '#ffffff' : (secProfit ? '#166534' : '#b91c1c'),
                    borderColor: '#cbd5e1',
                  }}
                />
              );
            })}
            {loading && <CircularProgress size={18} />}
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <FormControl size="small" sx={{ minWidth: 165, bgcolor: '#ffffff', borderRadius: 1.5 }}>
              <InputLabel>Category</InputLabel>
              <Select
                value={selectedCategory}
                label="Category"
                onChange={(e) => setSelectedCategory(e.target.value as CategoryFilter)}
              >
                <MenuItem value="all">All Categories</MenuItem>
                {PNL_CATEGORIES.map((cat) => (
                  <MenuItem key={cat} value={cat}>
                    {cat}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 160, bgcolor: '#ffffff', borderRadius: 1.5 }}>
              <InputLabel>Date Filter</InputLabel>
              <Select
                value={dateFilter}
                label="Date Filter"
                onChange={(e) => setDateFilter(e.target.value as DateRangePreset)}
              >
                {DATE_RANGE_OPTIONS.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {dateFilter === 'custom' && (
              <>
                <TextField
                  size="small"
                  label="From"
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  sx={{ width: 145, bgcolor: '#ffffff', borderRadius: 1.5 }}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  size="small"
                  label="To"
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  sx={{ width: 145, bgcolor: '#ffffff', borderRadius: 1.5 }}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </>
            )}

            <FormControl size="small" sx={{ minWidth: 180, bgcolor: '#ffffff', borderRadius: 1.5 }}>
              <InputLabel>Filter by Branch</InputLabel>
              <Select
                value={branchFilter}
                label="Filter by Branch"
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                <MenuItem value="all">All Branches</MenuItem>
                {branches.map((b) => (
                  <MenuItem key={b.id} value={b.id}>
                    {b.branch_name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 145, bgcolor: '#ffffff', borderRadius: 1.5 }}>
              <InputLabel>Payment Mode</InputLabel>
              <Select
                value={paymentModeFilter}
                label="Payment Mode"
                onChange={(e) => setPaymentModeFilter(e.target.value as PaymentModeFilter)}
              >
                {PAYMENT_MODE_OPTIONS.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Button
              variant="outlined"
              size="small"
              startIcon={<RefreshRoundedIcon />}
              onClick={() => void loadData()}
              disabled={loading}
              sx={{ height: 40, fontWeight: 700, bgcolor: '#ffffff' }}
            >
              Refresh
            </Button>
          </Stack>
        </Stack>

        {errorMsg && (
          <Box sx={{ px: 2, pt: 1.5 }}>
            <Alert severity="error" onClose={() => setErrorMsg('')}>
              {errorMsg}
            </Alert>
          </Box>
        )}

        <Grid container spacing={1.5} sx={{ px: 2, py: 1.5, borderBottom: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: '#e2e8f0' }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {categoryLabel} Total Income
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a' }}>
                {formatPaiseInr(summary.incomePaise)}
              </Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: '#e2e8f0' }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {categoryLabel} Total Expense
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#b91c1c' }}>
                {formatPaiseInr(summary.expensePaise)}
              </Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Paper
              variant="outlined"
              sx={{
                p: 1.5,
                borderRadius: 2,
                borderColor: isProfit ? '#bbf7d0' : '#fecaca',
                bgcolor: isProfit ? '#f0fdf4' : '#fef2f2',
              }}
            >
              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  {categoryLabel} Net {isProfit ? 'Profit' : 'Loss'}
                </Typography>
                <Chip
                  size="small"
                  label={`${summary.marginPct}%`}
                  sx={{
                    height: 20,
                    fontWeight: 700,
                    bgcolor: isProfit ? '#dcfce7' : '#fee2e2',
                    color: isProfit ? '#166534' : '#b91c1c',
                  }}
                />
              </Stack>
              <Typography variant="h6" sx={{ fontWeight: 800, color: isProfit ? '#15803d' : '#b91c1c' }}>
                {formatPaiseInr(summary.profitPaise)}
              </Typography>
            </Paper>
          </Grid>
        </Grid>

        <PnlChartsSection items={filteredItems} categoryLabel={categoryLabel} />
      </Paper>
    </Box>
  );
}
