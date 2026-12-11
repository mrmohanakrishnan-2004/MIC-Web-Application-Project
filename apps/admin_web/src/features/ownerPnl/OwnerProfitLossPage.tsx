import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Grid,
  IconButton,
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
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import TableViewRoundedIcon from '@mui/icons-material/TableViewRounded';
import ExcelJS from 'exceljs';

import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabase';
import { formatPaiseInr } from './pnlEngine';
import {
  PAYMENT_MODE_OPTIONS,
  PNL_CATEGORIES,
  buildPnlLedgerItems,
  encodeRevenueNotes,
  fetchPnlLedgerSources,
  matchesPaymentMode,
  type ExpenseRow,
  type LedgerItem,
  type OrderPaymentIncomeRow,
  type PaymentModeFilter,
  type PnlCategoryGroup,
  type RevenueRow,
} from './pnlLedgerUtils';
import type { PnlBranch } from './pnlTypes';
import {
  DATE_RANGE_OPTIONS,
  getDateRangeBounds,
  isDateInRange,
  type DateRangePreset,
} from '../expenses/dateFilterUtils';

const todayIso = () => new Date().toISOString().slice(0, 10);

function normalizeManualDate(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : trimmed;
  }
  const dmy = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    const d = new Date(`${iso}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  return null;
}

function formatReportedTime(isoTimestamp?: string | null): string {
  if (!isoTimestamp) return '-';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export default function OwnerProfitLossPage() {
  const { employee, session } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<PnlCategoryGroup>('MIC');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [paymentModeFilter, setPaymentModeFilter] = useState<PaymentModeFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState(todayIso);
  const [customEndDate, setCustomEndDate] = useState(todayIso);

  const [branches, setBranches] = useState<PnlBranch[]>([]);
  const [revenues, setRevenues] = useState<RevenueRow[]>([]);
  const [orderPayments, setOrderPayments] = useState<OrderPaymentIncomeRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Add / Edit Income dialog
  const [incOpen, setIncOpen] = useState(false);
  const [editingIncomeMeta, setEditingIncomeMeta] = useState<{
    id: string;
    editCount: number;
    isCancelled: boolean;
  } | null>(null);
  const [incCategory, setIncCategory] = useState<PnlCategoryGroup>('MIC');
  const [incDetails, setIncDetails] = useState('');
  const [incAmountInr, setIncAmountInr] = useState('');
  const [incDate, setIncDate] = useState(todayIso);
  const [incBranchId, setIncBranchId] = useState('');
  const [incNotes, setIncNotes] = useState('');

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
      if (res.branches.length > 0) {
        setBranches(res.branches);
        setIncBranchId((prev) =>
          prev && res.branches.some((b) => b.id === prev) ? prev : res.branches[0].id,
        );
      }
      setRevenues(res.revenues);
      setOrderPayments(res.orderPayments);
      setExpenses(res.expenses);
      if (res.revenueError) setErrorMsg(res.revenueError);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Profit & Loss data.');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const allLedgerItems: LedgerItem[] = useMemo(() => {
    const dateBounds = getDateRangeBounds(dateFilter, customStartDate, customEndDate);
    return buildPnlLedgerItems(revenues, expenses, branches, orderPayments)
      .filter((item) => (branchFilter === 'all' ? true : item.branchId === branchFilter))
      .filter((item) => matchesPaymentMode(item, paymentModeFilter))
      .filter((item) => isDateInRange(item.date, dateBounds))
      .sort((a, b) => {
        const dateCmp = String(b.date ?? '').localeCompare(String(a.date ?? ''));
        if (dateCmp !== 0) return dateCmp;
        return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
      });
  }, [revenues, orderPayments, expenses, branches, branchFilter, paymentModeFilter, dateFilter, customStartDate, customEndDate]);

  const categorySummaries = useMemo(
    () =>
      PNL_CATEGORIES.map((cat) => {
        const items = allLedgerItems.filter((i) => i.categoryGroup === cat);
        const incomePaise = items.reduce((s, i) => s + i.incomePaise, 0);
        const expensePaise = items.reduce((s, i) => s + i.expensePaise, 0);
        const profitPaise = incomePaise - expensePaise;
        return { cat, items, incomePaise, expensePaise, profitPaise };
      }),
    [allLedgerItems],
  );

  const currentSummary = categorySummaries.find((s) => s.cat === selectedCategory) ?? categorySummaries[0];
  const isProfit = currentSummary.profitPaise >= 0;
  const marginPct =
    currentSummary.incomePaise > 0
      ? ((currentSummary.profitPaise / currentSummary.incomePaise) * 100).toFixed(1)
      : '0.0';

  const openAddIncome = () => {
    setErrorMsg('');
    setEditingIncomeMeta(null);
    setIncCategory(selectedCategory);
    setIncDetails('');
    setIncAmountInr('');
    setIncDate(todayIso());
    setIncNotes('');
    setIncOpen(true);
  };

  const openEditIncome = (item: LedgerItem) => {
    const rawId = item.id.startsWith('rev-') ? item.id.slice(4) : item.id;
    const sepIdx = item.details.indexOf(' — ');
    const detailsPart = sepIdx >= 0 ? item.details.slice(0, sepIdx) : item.details;
    const notesPart = sepIdx >= 0 ? item.details.slice(sepIdx + 3) : '';
    setErrorMsg('');
    setEditingIncomeMeta({
      id: rawId,
      editCount: item.editCount,
      isCancelled: item.isCancelled,
    });
    setIncCategory(item.categoryGroup);
    setIncDetails(detailsPart);
    setIncAmountInr(String(Number((item.rawIncomePaise / 100).toFixed(2))));
    setIncDate(item.date);
    setIncBranchId(item.branchId ?? branches[0]?.id ?? '');
    setIncNotes(notesPart);
    setIncOpen(true);
  };

  const handleToggleCancelIncome = async (item: LedgerItem, nextCancelled: boolean) => {
    const rawId = item.id.startsWith('rev-') ? item.id.slice(4) : item.id;
    const sepIdx = item.details.indexOf(' — ');
    const detailsPart = sepIdx >= 0 ? item.details.slice(0, sepIdx) : item.details;
    const notesPart = sepIdx >= 0 ? item.details.slice(sepIdx + 3) : '';
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const { error } = await supabase
        .from('revenue_ledger')
        .update({
          notes: encodeRevenueNotes(item.categoryGroup, detailsPart, notesPart, {
            isCancelled: nextCancelled,
            editCount: item.editCount,
          }),
        })
        .eq('id', rawId);
      if (error) throw new Error(error.message);
      setSuccessMsg(nextCancelled ? 'Income cancelled.' : 'Income reverted to active.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update income status.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIncome = async () => {
    const amountPaise = Math.round(Number(incAmountInr || 0) * 100);
    if (!incDetails.trim()) {
      setErrorMsg('Please enter income details.');
      return;
    }
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      setErrorMsg('Please enter a valid income amount.');
      return;
    }
    const normalizedDate = normalizeManualDate(incDate);
    if (!normalizedDate) {
      setErrorMsg('Please enter a valid date (YYYY-MM-DD or DD-MM-YYYY).');
      return;
    }
    const targetBranch = incCategory === 'MIC' ? incBranchId : (branches[0]?.id ?? incBranchId);
    if (!targetBranch) {
      setErrorMsg('Please select a branch.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (editingIncomeMeta) {
        const { error } = await supabase
          .from('revenue_ledger')
          .update({
            branch_id: targetBranch,
            entry_date: normalizedDate,
            gross_revenue_paise: amountPaise,
            net_revenue_paise: amountPaise,
            notes: encodeRevenueNotes(incCategory, incDetails, incNotes, {
              isCancelled: editingIncomeMeta.isCancelled,
              editCount: editingIncomeMeta.editCount + 1,
            }),
          })
          .eq('id', editingIncomeMeta.id);
        if (error) throw new Error(error.message);
        setIncOpen(false);
        setEditingIncomeMeta(null);
        setSuccessMsg(`${incCategory} income updated successfully.`);
      } else {
        const { error } = await supabase.from('revenue_ledger').insert({
          branch_id: targetBranch,
          entry_date: normalizedDate,
          basis: 'both',
          gross_revenue_paise: amountPaise,
          gst_collected_paise: 0,
          discount_paise: 0,
          net_revenue_paise: amountPaise,
          cogs_paise: 0,
          notes: encodeRevenueNotes(incCategory, incDetails, incNotes),
          created_by: employee?.id ?? null,
        });
        if (error) throw new Error(error.message);
        setIncOpen(false);
        setSuccessMsg(`${incCategory} income added successfully.`);
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save income.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(`${selectedCategory} P&L`);

    const columns = [
      { header: 'S.No', key: 'sno' },
      { header: 'Date', key: 'date' },
      { header: 'Time', key: 'time' },
      { header: 'Branch', key: 'branch' },
      { header: 'Category', key: 'category' },
      { header: 'Entry Type', key: 'entryType' },
      { header: 'Type', key: 'subType' },
      { header: 'Details', key: 'details' },
      { header: 'Income (INR)', key: 'incomeInr' },
      { header: 'Expense (INR)', key: 'expenseInr' },
      { header: 'Net Impact (INR)', key: 'netInr' },
    ];

    const rows = currentSummary.items.map((item, idx) => ({
      sno: idx + 1,
      date: item.date,
      time: formatReportedTime(item.createdAt),
      branch: item.branchName,
      category: item.categoryGroup,
      entryType: item.entryType,
      subType: item.subType,
      details: item.details,
      incomeInr: Number((item.incomePaise / 100).toFixed(2)),
      expenseInr: Number((item.expensePaise / 100).toFixed(2)),
      netInr: Number(((item.incomePaise - item.expensePaise) / 100).toFixed(2)),
    }));

    sheet.columns = columns.map((col) => {
      const maxLen = rows.reduce((m, r) => Math.max(m, String(r[col.key as keyof typeof r] ?? '').length), 0);
      return {
        header: col.header,
        key: col.key,
        width: Math.min(42, Math.max(10, col.header.length + 4, maxLen + 4)),
      };
    });

    const headerRow = sheet.getRow(1);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2942' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    rows.forEach((r) => {
      const added = sheet.addRow(r);
      added.height = 20;
      added.eachCell((cell, colNumber) => {
        if (colNumber >= 9 && colNumber <= 11) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNumber === 1 || colNumber === 2 || colNumber === 3 || colNumber === 5 || colNumber === 6) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `profit-loss-${selectedCategory.toLowerCase().replace(/\s+/g, '-')}-${todayIso()}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (employee && employee.role !== 'owner') {
    return (
      <Alert severity="error" sx={{ m: 2 }}>
        HTTP 403: Only the Owner can view Profit &amp; Loss.
      </Alert>
    );
  }

  return (
    <Box sx={{ p: { xs: 1, md: 1.5 }, width: '100%', boxSizing: 'border-box' }}>
      <Paper
        elevation={0}
        sx={{
          borderRadius: 2.5,
          border: '1px solid #cbd5e1',
          bgcolor: '#ffffff',
          overflow: 'hidden',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{
            px: 2,
            py: 1.5,
            justifyContent: 'space-between',
            alignItems: { xs: 'stretch', sm: 'center' },
            borderBottom: '1px solid #e2e8f0',
            bgcolor: '#f8fafc',
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
              Profit &amp; Loss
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
            {loading && <CircularProgress size={16} />}
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', justifyContent: { xs: 'flex-start', sm: 'flex-end' }, flexWrap: 'wrap', gap: 1 }}
          >
            <FormControl size="small" sx={{ minWidth: 160, bgcolor: '#ffffff', borderRadius: 1.5 }}>
              <InputLabel>Category</InputLabel>
              <Select
                value={selectedCategory}
                label="Category"
                onChange={(e) => setSelectedCategory(e.target.value as PnlCategoryGroup)}
              >
                {PNL_CATEGORIES.map((cat) => (
                  <MenuItem key={cat} value={cat}>
                    {cat}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 155, bgcolor: '#ffffff', borderRadius: 1.5 }}>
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
              startIcon={<TableViewRoundedIcon />}
              onClick={() => void handleDownloadExcel()}
              disabled={currentSummary.items.length === 0}
              sx={{ fontWeight: 700, height: 40, px: 1.75, whiteSpace: 'nowrap', bgcolor: '#ffffff' }}
            >
              Excel
            </Button>

            <Button
              variant="contained"
              startIcon={<AddRoundedIcon />}
              onClick={openAddIncome}
              sx={{ fontWeight: 700, height: 40, px: 2, whiteSpace: 'nowrap' }}
            >
              Add Income
            </Button>
          </Stack>
        </Stack>

        <Grid container spacing={1.5} sx={{ px: 2, py: 1.5, borderBottom: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: '#e2e8f0' }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {selectedCategory} Total Income
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a' }}>
                {formatPaiseInr(currentSummary.incomePaise)}
              </Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, borderColor: '#e2e8f0' }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {selectedCategory} Total Expense
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#b91c1c' }}>
                {formatPaiseInr(currentSummary.expensePaise)}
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
                  {selectedCategory} Net {isProfit ? 'Profit' : 'Loss'}
                </Typography>
                <Chip
                  size="small"
                  label={`${marginPct}%`}
                  sx={{
                    height: 20,
                    fontWeight: 700,
                    bgcolor: isProfit ? '#dcfce7' : '#fee2e2',
                    color: isProfit ? '#166534' : '#b91c1c',
                  }}
                />
              </Stack>
              <Typography variant="h6" sx={{ fontWeight: 800, color: isProfit ? '#15803d' : '#b91c1c' }}>
                {formatPaiseInr(currentSummary.profitPaise)}
              </Typography>
            </Paper>
          </Grid>
        </Grid>

        {(errorMsg || successMsg) && (
          <Box sx={{ px: 2, pt: 1.5 }}>
            {errorMsg && (
              <Alert severity="error" onClose={() => setErrorMsg('')}>
                {errorMsg}
              </Alert>
            )}
            {successMsg && (
              <Alert severity="success" onClose={() => setSuccessMsg('')}>
                {successMsg}
              </Alert>
            )}
          </Box>
        )}

        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table
            size="small"
            sx={{
              width: '100%',
              '& th, & td': {
                verticalAlign: 'middle',
                px: 1.25,
                py: 0.9,
                fontSize: '0.8125rem',
                borderColor: '#e2e8f0',
              },
              '& th:not(:last-child), & td:not(:last-child)': {
                borderRight: '1px solid #f1f5f9',
              },
            }}
          >
            <TableHead>
              <TableRow sx={{ bgcolor: '#f1f5f9', '& th': { fontWeight: 700, color: '#334155', whiteSpace: 'nowrap' } }}>
                <TableCell sx={{ width: 40 }}>#</TableCell>
                <TableCell>Date</TableCell>
                <TableCell>Branch</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Entry</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Details</TableCell>
                <TableCell align="right">Income</TableCell>
                <TableCell align="right">Expense</TableCell>
                <TableCell align="right">Profit / Loss</TableCell>
                <TableCell align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {currentSummary.items.map((item, idx) => {
                const net = item.incomePaise - item.expensePaise;
                const isInc = item.entryType === 'Income';
                return (
                  <TableRow
                    key={item.id}
                    hover
                    sx={{
                      bgcolor: item.isCancelled ? '#fef2f2' : undefined,
                      opacity: item.isCancelled ? 0.78 : 1,
                    }}
                  >
                    <TableCell sx={{ fontWeight: 600, color: 'text.secondary' }}>{idx + 1}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {item.date}
                      {item.createdAt ? (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {formatReportedTime(item.createdAt)}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>{item.branchName}</TableCell>
                    <TableCell>
                      <Chip size="small" label={item.categoryGroup} variant="outlined" sx={{ fontWeight: 600 }} />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 0.5 }}>
                        <Chip
                          size="small"
                          label={item.entryType}
                          sx={{
                            fontWeight: 700,
                            bgcolor: isInc ? '#dcfce7' : '#ffedd5',
                            color: isInc ? '#166534' : '#9a3412',
                          }}
                        />
                        {item.isCancelled && (
                          <Chip
                            size="small"
                            label="Cancelled"
                            sx={{ fontWeight: 700, bgcolor: '#fee2e2', color: '#b91c1c' }}
                          />
                        )}
                        {item.editCount > 0 && (
                          <Chip
                            size="small"
                            variant="outlined"
                            color="info"
                            label={item.editCount === 1 ? 'Edited 1 time' : `Edited ${item.editCount} times`}
                            sx={{ fontWeight: 700 }}
                          />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>{item.subType}</TableCell>
                    <TableCell
                      sx={{
                        fontWeight: 600,
                        maxWidth: 260,
                        wordBreak: 'break-word',
                        textDecoration: item.isCancelled ? 'line-through' : 'none',
                      }}
                    >
                      {item.details}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        fontWeight: 700,
                        color: item.isCancelled ? 'text.secondary' : '#15803d',
                        whiteSpace: 'nowrap',
                        textDecoration: item.isCancelled ? 'line-through' : 'none',
                      }}
                    >
                      {item.rawIncomePaise > 0 ? formatPaiseInr(item.rawIncomePaise) : '-'}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, color: '#b91c1c', whiteSpace: 'nowrap' }}>
                      {item.expensePaise > 0 ? formatPaiseInr(item.expensePaise) : '-'}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        fontWeight: 800,
                        color: net >= 0 ? '#15803d' : '#b91c1c',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatPaiseInr(net)}
                    </TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                      {item.isEditableIncome ? (
                        <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'center' }}>
                          <IconButton
                            size="small"
                            color="primary"
                            title="Edit Income"
                            aria-label="Edit income"
                            disabled={saving}
                            onClick={() => openEditIncome(item)}
                          >
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                          {item.isCancelled ? (
                            <IconButton
                              size="small"
                              color="success"
                              title="Revert Income"
                              aria-label="Revert income"
                              disabled={saving}
                              onClick={() => void handleToggleCancelIncome(item, false)}
                            >
                              <ReplayRoundedIcon fontSize="small" />
                            </IconButton>
                          ) : (
                            <IconButton
                              size="small"
                              color="error"
                              title="Cancel Income"
                              aria-label="Cancel income"
                              disabled={saving}
                              onClick={() => void handleToggleCancelIncome(item, true)}
                            >
                              <CancelOutlinedIcon fontSize="small" />
                            </IconButton>
                          )}
                        </Stack>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!loading && currentSummary.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                    No Profit &amp; Loss entries for {selectedCategory} yet. Click &ldquo;Add Income&rdquo; or record an Expense.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={incOpen} onClose={() => setIncOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle
          sx={{ color: '#0f172a', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <span>{editingIncomeMeta ? 'Edit Income' : 'Add Income'}</span>
          <IconButton size="small" onClick={() => setIncOpen(false)} disabled={saving} aria-label="Close dialog">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Category</InputLabel>
              <Select
                value={incCategory}
                label="Category"
                onChange={(e) => setIncCategory(e.target.value as PnlCategoryGroup)}
              >
                {PNL_CATEGORIES.map((cat) => (
                  <MenuItem key={cat} value={cat}>
                    {cat}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              label="Income Details"
              value={incDetails}
              onChange={(e) => setIncDetails(e.target.value)}
              fullWidth
              required
            />

            <TextField
              label="Income Amount (₹)"
              type="number"
              value={incAmountInr}
              onChange={(e) => setIncAmountInr(e.target.value)}
              fullWidth
              required
              slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
            />

            <TextField
              label="Date"
              type="text"
              placeholder="YYYY-MM-DD or DD-MM-YYYY"
              value={incDate}
              onChange={(e) => setIncDate(e.target.value)}
              fullWidth
              slotProps={{ inputLabel: { shrink: true } }}
            />

            {incCategory === 'MIC' && (
              <FormControl fullWidth size="small">
                <InputLabel>Branch</InputLabel>
                <Select
                  value={incBranchId}
                  label="Branch"
                  onChange={(e) => setIncBranchId(e.target.value)}
                >
                  {branches.map((b) => (
                    <MenuItem key={b.id} value={b.id}>
                      {b.branch_name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            <TextField
              label="Notes"
              value={incNotes}
              onChange={(e) => setIncNotes(e.target.value)}
              fullWidth
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIncOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void handleSaveIncome()} disabled={saving}>
            {saving ? 'Saving...' : editingIncomeMeta ? 'Update Income' : 'Save Income'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
