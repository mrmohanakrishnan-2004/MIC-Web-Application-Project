import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  FormControl,
  Grid,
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
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CalculateRoundedIcon from '@mui/icons-material/CalculateRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import TableViewRoundedIcon from '@mui/icons-material/TableViewRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';

import ExcelJS from 'exceljs';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabase';
import OperationsSidebar from '../../pages/operations/components/OperationsSidebar';
import { formatPaiseInr } from '../ownerPnl/pnlEngine';
import type { ExpenseRecord, PnlBranch } from '../ownerPnl/pnlTypes';
import {
  DATE_RANGE_OPTIONS,
  getDateRangeBounds,
  isDateInRange,
  type DateRangePreset,
} from './dateFilterUtils';

const OWNER_EXPENSE_OPTIONS = [
  'Employee salary',
  'EB bill',
  'Shop Rent',
  'Others',
] as const;

const OTHER_LOGIN_EXPENSE_OPTIONS = [
  'Employee salary',
  'EB bill',
  'Shop Rent',
  'Roll Polishing',
  'Saree Pre-pleating',
  'Chemicals',
  'Others',
] as const;

const SHOPKEEPER_EXPENSE_OPTIONS = [
  'Roll Polishing',
  'Saree Pre-pleating',
  'Chemicals',
  'Others',
] as const;

const CHEMICAL_LIST_OPTIONS = [
  'Detergent',
  'Fabric Softener',
  'Stain Remover',
  'Bleach',
  'Starch',
  'Dry Cleaning Solvent',
  'Perfume / Fragrance',
  'Other Chemical',
] as const;

const EXPENSE_CATEGORY_OPTIONS = [
  'MIC',
  'Floor Tech',
  'Hostel',
  'SS Mahal',
] as const;

type ExpenseDropdownOption =
  | (typeof OTHER_LOGIN_EXPENSE_OPTIONS)[number];
type ExpenseCategoryGroup = (typeof EXPENSE_CATEGORY_OPTIONS)[number];

type ExpenseRowWithCategory = ExpenseRecord & {
  created_at?: string;
  category?: { id: string; name: string; slug: string } | null;
};

const ADVANCE_PREFIX = '[ADVANCE_PAISE:';
const MONTH_ADVANCE_PREFIX = '[MONTH_ADVANCE_PAISE:';
const EMP_PHONE_PREFIX = '[EMP_PHONE:';
const EXP_GROUP_PREFIX = '[EXP_GROUP:';
const SAREE_COUNT_PREFIX = '[SAREE_COUNT:';
const CHEM_NAME_PREFIX = '[CHEM_NAME:';
const CHEM_QTY_PREFIX = '[CHEM_QTY:';

function encodeExpenseNotes(
  notesText: string,
  advancePaise: number,
  monthAdvancePaise = 0,
  employeePhone = '',
  categoryGroup: ExpenseCategoryGroup = 'MIC',
  sareeCount = '',
  chemicalName = '',
  chemicalQty = '',
): string | null {
  const cleanNotes = notesText.trim();
  const safeAdvance = Math.max(0, Math.round(advancePaise));
  const safeMonthAdvance = Math.max(0, Math.round(monthAdvancePaise));
  const cleanPhone = employeePhone.replace(/[\[\]\r\n]/g, '').trim();
  const cleanSareeCount = sareeCount.replace(/[\[\]\r\n]/g, '').trim();
  const cleanChemName = chemicalName.replace(/[\[\]\r\n]/g, '').trim();
  const cleanChemQty = chemicalQty.replace(/[\[\]\r\n]/g, '').trim();
  const tags: string[] = [];
  if (safeAdvance > 0) tags.push(`${ADVANCE_PREFIX}${safeAdvance}]`);
  if (safeMonthAdvance > 0) tags.push(`${MONTH_ADVANCE_PREFIX}${safeMonthAdvance}]`);
  if (cleanPhone) tags.push(`${EMP_PHONE_PREFIX}${cleanPhone}]`);
  if (categoryGroup !== 'MIC') tags.push(`${EXP_GROUP_PREFIX}${categoryGroup}]`);
  if (cleanSareeCount) tags.push(`${SAREE_COUNT_PREFIX}${cleanSareeCount}]`);
  if (cleanChemName) tags.push(`${CHEM_NAME_PREFIX}${cleanChemName}]`);
  if (cleanChemQty) tags.push(`${CHEM_QTY_PREFIX}${cleanChemQty}]`);
  if (tags.length === 0) return cleanNotes || null;
  const tagLine = tags.join('');
  return cleanNotes ? `${tagLine}\n${cleanNotes}` : tagLine;
}

function decodeExpenseNotes(rawNotes?: string | null): {
  advancePaise: number;
  monthAdvancePaise: number;
  employeePhone: string;
  categoryGroup: ExpenseCategoryGroup;
  sareeCount: string;
  chemicalName: string;
  chemicalQty: string;
  notesText: string;
} {
  if (!rawNotes) {
    return {
      advancePaise: 0,
      monthAdvancePaise: 0,
      employeePhone: '',
      categoryGroup: 'MIC',
      sareeCount: '',
      chemicalName: '',
      chemicalQty: '',
      notesText: '',
    };
  }
  let remaining = rawNotes;
  let advancePaise = 0;
  let monthAdvancePaise = 0;
  let employeePhone = '';
  let categoryGroup: ExpenseCategoryGroup = 'MIC';
  let sareeCount = '';
  let chemicalName = '';
  let chemicalQty = '';

  const advMatch = remaining.match(/^\[ADVANCE_PAISE:(\d+)\]\s*(.*)$/s);
  if (advMatch) {
    advancePaise = Number(advMatch[1] ?? 0);
    remaining = advMatch[2] ?? '';
  }

  const monthMatch = remaining.match(/^\[MONTH_ADVANCE_PAISE:(\d+)\]\s*(.*)$/s);
  if (monthMatch) {
    monthAdvancePaise = Number(monthMatch[1] ?? 0);
    remaining = monthMatch[2] ?? '';
  }

  const phoneMatch = remaining.match(/^\[EMP_PHONE:([^\]]*)\]\s*(.*)$/s);
  if (phoneMatch) {
    employeePhone = (phoneMatch[1] ?? '').trim();
    remaining = phoneMatch[2] ?? '';
  }

  const groupMatch = remaining.match(/^\[EXP_GROUP:([^\]]*)\]\s*(.*)$/s);
  if (groupMatch) {
    const val = (groupMatch[1] ?? '').trim();
    if (val === 'Floor Tech' || val === 'MIC' || val === 'Hostel' || val === 'SS Mahal') {
      categoryGroup = val;
    }
    remaining = groupMatch[2] ?? '';
  }

  const sareeMatch = remaining.match(/^\[SAREE_COUNT:([^\]]*)\]\s*(.*)$/s);
  if (sareeMatch) {
    sareeCount = (sareeMatch[1] ?? '').trim();
    remaining = sareeMatch[2] ?? '';
  }

  const chemNameMatch = remaining.match(/^\[CHEM_NAME:([^\]]*)\]\s*(.*)$/s);
  if (chemNameMatch) {
    chemicalName = (chemNameMatch[1] ?? '').trim();
    remaining = chemNameMatch[2] ?? '';
  }

  const chemQtyMatch = remaining.match(/^\[CHEM_QTY:([^\]]*)\]\s*(.*)$/s);
  if (chemQtyMatch) {
    chemicalQty = (chemQtyMatch[1] ?? '').trim();
    remaining = chemQtyMatch[2] ?? '';
  }

  return {
    advancePaise,
    monthAdvancePaise,
    employeePhone,
    categoryGroup,
    sareeCount,
    chemicalName,
    chemicalQty,
    notesText: remaining.trim(),
  };
}

function mapCategoryNameToOption(name?: string | null): ExpenseDropdownOption {
  const lower = (name ?? '').trim().toLowerCase();
  if (lower.includes('salary')) return 'Employee salary';
  if (lower.includes('electricity') || lower === 'eb bill') return 'EB bill';
  if (lower.includes('rent')) return 'Shop Rent';
  if (lower.includes('roll polishing')) return 'Roll Polishing';
  if (lower.includes('pre-pleating') || lower.includes('pre pleating')) return 'Saree Pre-pleating';
  if (lower.includes('chemical')) return 'Chemicals';
  return 'Others';
}

const todayIso = () => new Date().toISOString().slice(0, 10);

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

function isTNagarBranch(branch: PnlBranch): boolean {
  const name = branch.branch_name.trim().toLowerCase();
  return name.includes('t-nagar') || name.includes('t nagar');
}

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

export default function ExpensesPage() {
  const { employee, session } = useAuth();
  const theme = useTheme();
  const isDesktopSidebar = useMediaQuery(theme.breakpoints.up('lg'));
  const [mobileOmSidebarOpen, setMobileOmSidebarOpen] = useState(false);

  const isOwner = employee?.role === 'owner';
  const isShopkeeper = employee?.role === 'shopkeeper';
  const isOperationsManager = employee?.role === 'operations_manager';
  const canSwitchBranch = isOwner || employee?.role === 'admin' || isOperationsManager;
  const useAlternateExpenseOptions = isShopkeeper || isOperationsManager;
  const availableExpenseOptions = isOwner
    ? OWNER_EXPENSE_OPTIONS
    : useAlternateExpenseOptions
      ? SHOPKEEPER_EXPENSE_OPTIONS
      : OTHER_LOGIN_EXPENSE_OPTIONS;

  const [branches, setBranches] = useState<PnlBranch[]>([]);
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategoryGroup>('MIC');
  const [dateFilter, setDateFilter] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState(todayIso);
  const [customEndDate, setCustomEndDate] = useState(todayIso);
  const [expenses, setExpenses] = useState<ExpenseRowWithCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Add / Edit Expense Modal (all fields are manual text boxes)
  const [expOpen, setExpOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expCategoryGroup, setExpCategoryGroup] = useState<ExpenseCategoryGroup>('MIC');
  const [expType, setExpType] = useState<ExpenseDropdownOption>(useAlternateExpenseOptions ? 'Roll Polishing' : 'Employee salary');
  const [expEmployeeName, setExpEmployeeName] = useState('');
  const [expEmployeePhone, setExpEmployeePhone] = useState('');
  const [expSareeCount, setExpSareeCount] = useState('');
  const [expChemicalName, setExpChemicalName] = useState('');
  const [expChemicalQty, setExpChemicalQty] = useState('');
  const [expAmountInr, setExpAmountInr] = useState('');
  const [expAdvanceInr, setExpAdvanceInr] = useState('');
  const [expMonthAdvanceInr, setExpMonthAdvanceInr] = useState('');
  const [expDate, setExpDate] = useState(todayIso);
  const [expNotes, setExpNotes] = useState('');
  const [expBranchId, setExpBranchId] = useState(employee?.branch_id ?? '');

  // Salary Calculator Modal
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcBaseSalary, setCalcBaseSalary] = useState('');
  const [calcCompanyDays, setCalcCompanyDays] = useState('30');
  const [calcWorkingDays, setCalcWorkingDays] = useState('30');
  const [calcAbsentDays, setCalcAbsentDays] = useState('0');

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ??
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

  const loadExpenses = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const brRes = await supabase
        .from('branches')
        .select('id, branch_code, branch_name, is_hub, overhead_weight, is_active')
        .eq('is_active', true)
        .order('branch_code');

      if (brRes.data && brRes.data.length > 0) {
        const loadedBranches = brRes.data as PnlBranch[];
        setBranches(loadedBranches);
        setExpBranchId((prev) => {
          if (prev && loadedBranches.some((b) => b.id === prev)) return prev;
          if (employee?.branch_id && loadedBranches.some((b) => b.id === employee.branch_id)) {
            return employee.branch_id;
          }
          return loadedBranches[0].id;
        });
      }

      if (supabaseUrl && supabaseAnonKey) {
        const res = await fetch(`${supabaseUrl}/functions/v1/expenses?branchId=all&includeArchived=true`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: supabaseAnonKey,
            'Content-Type': 'application/json',
          },
        });
        if (res.ok) {
          const json = (await res.json()) as { expenses?: ExpenseRowWithCategory[] };
          setExpenses(json.expenses ?? []);
          return;
        }
      }

      const expQ = await supabase
        .from('expenses')
        .select('*, category:expense_categories(id, name, slug)')
        .order('expense_date', { ascending: false });

      if (expQ.error) {
        setErrorMsg(expQ.error.message);
      } else {
        setExpenses((expQ.data ?? []) as ExpenseRowWithCategory[]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, employee?.branch_id, supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const openAddDialog = () => {
    setErrorMsg('');
    setEditingExpenseId(null);
    setExpCategoryGroup('MIC');
    setExpType(useAlternateExpenseOptions ? 'Roll Polishing' : 'Employee salary');
    setExpEmployeeName('');
    setExpEmployeePhone('');
    setExpSareeCount('');
    setExpChemicalName('');
    setExpChemicalQty('');
    setExpAmountInr('');
    setExpAdvanceInr('');
    setExpMonthAdvanceInr('');
    setExpDate(todayIso());
    setExpNotes('');
    if (!canSwitchBranch && employee?.branch_id) {
      setExpBranchId(employee.branch_id);
    }
    setExpOpen(true);
  };

  const openEditDialog = (row: ExpenseRowWithCategory) => {
    setErrorMsg('');
    setEditingExpenseId(row.id);
    setExpType(mapCategoryNameToOption(row.category?.name));
    setExpEmployeeName(row.vendor_name ?? '');
    setExpAmountInr(row.net_expense_paise ? (row.net_expense_paise / 100).toString() : '');
    const decoded = decodeExpenseNotes(row.notes);
    setExpCategoryGroup(decoded.categoryGroup);
    setExpEmployeePhone(decoded.employeePhone);
    setExpSareeCount(decoded.sareeCount);
    setExpChemicalName(decoded.chemicalName);
    setExpChemicalQty(decoded.chemicalQty);
    setExpAdvanceInr(decoded.advancePaise > 0 ? (decoded.advancePaise / 100).toString() : '');
    setExpMonthAdvanceInr(decoded.monthAdvancePaise > 0 ? (decoded.monthAdvancePaise / 100).toString() : '');
    setExpDate(row.expense_date ?? todayIso());
    setExpNotes(decoded.notesText);
    if (row.branch_id) {
      setExpBranchId(row.branch_id);
    }
    setExpOpen(true);
  };

  const handleSaveExpense = async () => {
    const basePaise = Math.round(Number(expAmountInr || 0) * 100);
    const advancePaise = expType === 'Employee salary' ? Math.round(Number(expAdvanceInr || 0) * 100) : 0;
    const monthAdvancePaise = expType === 'Employee salary' ? Math.round(Number(expMonthAdvanceInr || 0) * 100) : 0;
    if (!Number.isFinite(basePaise) || basePaise <= 0) {
      setErrorMsg('Please enter a valid amount.');
      return;
    }
    if (!Number.isFinite(advancePaise) || advancePaise < 0) {
      setErrorMsg('Please enter a valid advance amount.');
      return;
    }
    if (!Number.isFinite(monthAdvancePaise) || monthAdvancePaise < 0) {
      setErrorMsg('Please enter a valid advance taken in this month.');
      return;
    }
    const normalizedDate = normalizeManualDate(expDate);
    if (!normalizedDate) {
      setErrorMsg('Please enter a valid date (YYYY-MM-DD or DD-MM-YYYY).');
      return;
    }
    const hideBranch = expCategoryGroup !== 'MIC' && expType === 'Employee salary';
    const targetBranch = hideBranch
      ? (employee?.branch_id ?? branches[0]?.id ?? expBranchId)
      : (canSwitchBranch ? expBranchId : (employee?.branch_id ?? expBranchId));
    if (!targetBranch) {
      setErrorMsg('Please select a branch.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (!supabaseUrl || !supabaseAnonKey || !session?.access_token) {
        throw new Error('Missing Staging session configuration.');
      }

      const isSareeWork = expType === 'Roll Polishing' || expType === 'Saree Pre-pleating';
      const isPersonSection = expType === 'Employee salary' || isSareeWork;
      const effectiveEmployeeName = isPersonSection ? (expEmployeeName.trim() || null) : null;
      const effectiveEmployeePhone = isPersonSection ? expEmployeePhone.trim() : '';
      const effectiveSareeCount = isSareeWork ? expSareeCount.trim() : '';
      const effectiveChemName = expType === 'Chemicals' ? expChemicalName.trim() : '';
      const effectiveChemQty = expType === 'Chemicals' ? expChemicalQty.trim() : '';
      const encodedNotes = encodeExpenseNotes(
        expNotes,
        advancePaise,
        monthAdvancePaise,
        effectiveEmployeePhone,
        expCategoryGroup,
        effectiveSareeCount,
        effectiveChemName,
        effectiveChemQty,
      );
      const isEdit = Boolean(editingExpenseId);

      const generatedTitle = expType === 'Chemicals'
        ? (effectiveChemName ? `Chemicals - ${effectiveChemName}${effectiveChemQty ? ` (${effectiveChemQty})` : ''}` : 'Chemicals')
        : effectiveEmployeeName
          ? `${expType} - ${effectiveEmployeeName}${effectiveSareeCount ? ` (${effectiveSareeCount} sarees)` : ''}`
          : expType;

      const payload = isEdit
        ? {
            id: editingExpenseId,
            branch_id: targetBranch,
            category_name: expType,
            title: generatedTitle,
            vendor_name: effectiveEmployeeName,
            expense_date: normalizedDate,
            period_start: normalizedDate,
            period_end: normalizedDate,
            base_amount_paise: basePaise,
            notes: encodedNotes,
          }
        : {
            branch_id: targetBranch,
            category_name: expType,
            title: generatedTitle,
            vendor_name: effectiveEmployeeName,
            expense_date: normalizedDate,
            period_start: normalizedDate,
            period_end: normalizedDate,
            base_amount_paise: basePaise,
            gst_rate_bps: 0,
            itc_eligible: false,
            prorate_daily: false,
            is_shared_overhead: false,
            allocation_method: 'direct',
            notes: encodedNotes,
          };

      const res = await fetch(`${supabaseUrl}/functions/v1/expenses`, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(errBody?.error?.message ?? `Failed to save expense (HTTP ${res.status})`);
      }

      setExpOpen(false);
      setEditingExpenseId(null);
      setSuccessMsg(isEdit ? 'Expense updated successfully.' : 'Expense saved successfully.');
      await loadExpenses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCancelExpense = async (id: string, nextCancelled: boolean) => {
    if (!supabaseUrl || !supabaseAnonKey || !session?.access_token) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/expenses`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id, is_archived: nextCancelled }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(errBody?.error?.message ?? `Unable to update expense (HTTP ${res.status})`);
      }
      setSuccessMsg(nextCancelled ? 'Expense cancelled.' : 'Expense reverted.');
      await loadExpenses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update expense.');
    }
  };

  const dateBounds = getDateRangeBounds(dateFilter, customStartDate, customEndDate);

  const branchFilteredExpenses = [...expenses]
    .filter((e) => (branchFilter === 'all' ? true : e.branch_id === branchFilter))
    .filter((e) => isDateInRange(e.expense_date, dateBounds))
    .sort((a, b) => {
      const dateCmp = String(b.expense_date ?? '').localeCompare(String(a.expense_date ?? ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
    });

  const orderedExpenses = branchFilteredExpenses.filter((e) => {
    const { categoryGroup } = decodeExpenseNotes(e.notes);
    return categoryGroup === categoryFilter;
  });

  const calcRowTotalPaise = (e: ExpenseRowWithCategory) => {
    const { monthAdvancePaise } = decodeExpenseNotes(e.notes);
    const isEmployeeSalary = mapCategoryNameToOption(e.category?.name) === 'Employee salary';
    return (e.net_expense_paise ?? 0) - (isEmployeeSalary ? monthAdvancePaise : 0);
  };

  const allCategorySummaries = EXPENSE_CATEGORY_OPTIONS.map((catGroup) => {
    const rows = branchFilteredExpenses.filter((e) => decodeExpenseNotes(e.notes).categoryGroup === catGroup);
    const totalPaise = rows.reduce((sum, e) => (e.is_archived ? sum : sum + calcRowTotalPaise(e)), 0);
    return { catGroup, rows, totalPaise };
  });

  const visibleSections = allCategorySummaries.filter((s) => s.catGroup === categoryFilter);

  const exportRows = orderedExpenses.map((e, idx) => {
    const br = branches.find((b) => b.id === e.branch_id);
    const { advancePaise, monthAdvancePaise, employeePhone, categoryGroup, notesText } = decodeExpenseNotes(e.notes);
    const isEmployeeSalary = mapCategoryNameToOption(e.category?.name) === 'Employee salary';
    const amountPaise = e.net_expense_paise ?? 0;
    const effectiveMonthAdvancePaise = isEmployeeSalary ? monthAdvancePaise : 0;
    const totalPaise = amountPaise - effectiveMonthAdvancePaise;
    return {
      sno: idx + 1,
      date: e.expense_date,
      time: formatReportedTime(e.created_at),
      branch: br?.branch_name ?? employee?.branch_name ?? '-',
      categoryGroup,
      expenseType: e.category?.name ?? 'Others',
      employeeName: e.vendor_name || '-',
      employeePhone: isEmployeeSalary ? (employeePhone || '-') : '-',
      details: notesText || e.title || '-',
      amountInr: Number((amountPaise / 100).toFixed(2)),
      advanceInr: isEmployeeSalary ? Number((advancePaise / 100).toFixed(2)) : 0,
      monthAdvanceInr: Number((effectiveMonthAdvancePaise / 100).toFixed(2)),
      totalInr: Number((totalPaise / 100).toFixed(2)),
      status: e.is_archived ? 'Cancelled' : 'Active',
    };
  });

  const exportColumns = [
    { header: 'S.No', value: (r: (typeof exportRows)[number]) => r.sno },
    { header: 'Date', value: (r: (typeof exportRows)[number]) => r.date },
    { header: 'Time', value: (r: (typeof exportRows)[number]) => r.time },
    { header: 'Branch', value: (r: (typeof exportRows)[number]) => r.branch },
    { header: 'Category', value: (r: (typeof exportRows)[number]) => r.categoryGroup },
    { header: 'Expense Type', value: (r: (typeof exportRows)[number]) => r.expenseType },
    { header: 'Employee Name', value: (r: (typeof exportRows)[number]) => r.employeeName },
    { header: 'Employee Contact Number', value: (r: (typeof exportRows)[number]) => r.employeePhone },
    { header: 'Details / Notes', value: (r: (typeof exportRows)[number]) => r.details },
    { header: 'Amount (INR)', value: (r: (typeof exportRows)[number]) => r.amountInr },
    { header: 'Advance Amount (INR)', value: (r: (typeof exportRows)[number]) => r.advanceInr },
    { header: 'Advance Taken This Month (INR)', value: (r: (typeof exportRows)[number]) => r.monthAdvanceInr },
    { header: 'Total (INR)', value: (r: (typeof exportRows)[number]) => r.totalInr },
    { header: 'Status', value: (r: (typeof exportRows)[number]) => r.status },
  ];

  const handleDownloadExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(`${categoryFilter} Expenses`);

    sheet.columns = exportColumns.map((col, idx) => {
      const headerLen = col.header.length;
      const maxCellLen = exportRows.reduce((max, row) => {
        const val = col.value(row);
        const len = String(val ?? '').length;
        return Math.max(max, len);
      }, 0);
      return {
        header: col.header,
        key: `col_${idx}`,
        width: Math.min(42, Math.max(10, headerLen + 4, maxCellLen + 4)),
      };
    });

    const headerRow = sheet.getRow(1);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2942' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    const currencyColIndices = new Set([10, 11, 12, 13]); // 1-based: Amount, Advance, Month Advance, Total
    const centeredColIndices = new Set([1, 2, 3, 5, 14]); // S.No, Date, Time, Category, Status

    exportRows.forEach((rowData) => {
      const rowValues: Record<string, unknown> = {};
      exportColumns.forEach((col, idx) => {
        rowValues[`col_${idx}`] = col.value(rowData);
      });
      const addedRow = sheet.addRow(rowValues);
      addedRow.height = 20;
      addedRow.eachCell((cell, colNumber) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
        if (currencyColIndices.has(colNumber)) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (centeredColIndices.has(colNumber)) {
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
    link.download = `expenses-${categoryFilter.toLowerCase().replace(/\s+/g, '-')}-${todayIso()}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const sortedActiveSalaryExpenses = [...expenses]
    .filter((e) => !e.is_archived && mapCategoryNameToOption(e.category?.name) === 'Employee salary')
    .sort((a, b) => {
      const dateCmp = String(b.expense_date ?? '').localeCompare(String(a.expense_date ?? ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
    });

  const employeeDirectory = (() => {
    const byName = new Map<string, { displayName: string; phone: string; remainingAdvancePaise: number }>();
    const byPhone = new Map<string, { displayName: string; phone: string; remainingAdvancePaise: number }>();

    sortedActiveSalaryExpenses.forEach((e) => {
      const displayName = (e.vendor_name ?? '').trim();
      const { advancePaise, monthAdvancePaise, employeePhone } = decodeExpenseNotes(e.notes);
      const cleanPhone = employeePhone.trim();
      const remainingAdvancePaise = Math.max(0, advancePaise - monthAdvancePaise);

      if (displayName) {
        const key = displayName.toLowerCase();
        if (!byName.has(key)) {
          byName.set(key, { displayName, phone: cleanPhone, remainingAdvancePaise });
        } else {
          const existing = byName.get(key)!;
          if (!existing.phone && cleanPhone) existing.phone = cleanPhone;
        }
      }

      if (cleanPhone && !byPhone.has(cleanPhone)) {
        byPhone.set(cleanPhone, { displayName, phone: cleanPhone, remainingAdvancePaise });
      }
    });

    return { byName, byPhone };
  })();

  const employeeNameSuggestions = Array.from(employeeDirectory.byName.values()).map((v) => v.displayName);
  const employeePhoneSuggestions = Array.from(employeeDirectory.byPhone.keys());

  const applyEmployeeMatch = (match?: { displayName: string; phone: string; remainingAdvancePaise: number }) => {
    if (!match) return;
    if (match.displayName && !expEmployeeName.trim()) {
      setExpEmployeeName(match.displayName);
    }
    if (match.phone && !expEmployeePhone.trim()) {
      setExpEmployeePhone(match.phone);
    }
    if (!editingExpenseId) {
      setExpAdvanceInr(match.remainingAdvancePaise > 0 ? String(match.remainingAdvancePaise / 100) : '');
    }
  };

  const openSalaryCalculator = () => {
    setCalcBaseSalary(expAmountInr || '');
    setCalcCompanyDays('30');
    setCalcWorkingDays('30');
    setCalcAbsentDays('0');
    setCalcOpen(true);
  };

  const calculatedSalaryValue = (() => {
    const base = Number(calcBaseSalary || 0);
    const compDays = Number(calcCompanyDays || 0);
    const workDays = Number(calcWorkingDays || 0);
    if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(compDays) || compDays <= 0 || !Number.isFinite(workDays) || workDays < 0) {
      return 0;
    }
    return Math.round(((base * workDays) / compDays) * 100) / 100;
  })();

  const handleApplyCalculatedSalary = () => {
    if (calculatedSalaryValue > 0) {
      setExpAmountInr(calculatedSalaryValue.toFixed(2));
    }
    setCalcOpen(false);
  };

  const content = (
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
            {isOperationsManager && !isDesktopSidebar && (
              <IconButton onClick={() => setMobileOmSidebarOpen(true)} edge="start" aria-label="Open menu">
                <MenuRoundedIcon />
              </IconButton>
            )}
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
              Expense
            </Typography>
            {allCategorySummaries.map((sec) => (
              <Chip
                key={sec.catGroup}
                size="small"
                clickable
                onClick={() => setCategoryFilter(sec.catGroup)}
                label={`${sec.catGroup}: ${formatPaiseInr(sec.totalPaise)}`}
                variant={categoryFilter === sec.catGroup ? 'filled' : 'outlined'}
                sx={{
                  fontWeight: 700,
                  bgcolor: categoryFilter === sec.catGroup ? '#0f766e' : '#ffffff',
                  color: categoryFilter === sec.catGroup ? '#ffffff' : '#0f172a',
                  borderColor: '#cbd5e1',
                }}
              />
            ))}
            {loading && <CircularProgress size={16} />}
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', justifyContent: { xs: 'flex-start', sm: 'flex-end' }, flexWrap: 'wrap', gap: 1 }}
          >
            <FormControl size="small" sx={{ minWidth: 170, bgcolor: '#ffffff', borderRadius: 1.5 }}>
              <InputLabel>Category</InputLabel>
              <Select
                value={categoryFilter}
                label="Category"
                onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategoryGroup)}
              >
                {EXPENSE_CATEGORY_OPTIONS.map((catOption) => (
                  <MenuItem key={catOption} value={catOption}>
                    {catOption}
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

            <FormControl size="small" sx={{ minWidth: 185, bgcolor: '#ffffff', borderRadius: 1.5 }} disabled={!canSwitchBranch}>
              <InputLabel>Filter by Branch</InputLabel>
              <Select
                value={canSwitchBranch ? branchFilter : (employee?.branch_id ?? 'all')}
                label="Filter by Branch"
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                {canSwitchBranch && <MenuItem value="all">All Branches</MenuItem>}
                {branches.map((b) => (
                  <MenuItem key={b.id} value={b.id}>
                    {b.branch_name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Button
              variant="outlined"
              startIcon={<TableViewRoundedIcon />}
              onClick={() => void handleDownloadExcel()}
              disabled={orderedExpenses.length === 0}
              sx={{ fontWeight: 700, height: 40, px: 1.75, whiteSpace: 'nowrap', bgcolor: '#ffffff' }}
            >
              Excel
            </Button>

            <Button
              variant="contained"
              startIcon={<AddRoundedIcon />}
              onClick={openAddDialog}
              sx={{ fontWeight: 700, height: 40, px: 2, whiteSpace: 'nowrap' }}
            >
              Add Expense
            </Button>
          </Stack>
        </Stack>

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
                px: 1,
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
              <TableRow sx={{ bgcolor: '#f1f5f9', '& th': { fontWeight: 700, color: '#334155', lineHeight: 1.2 } }}>
                <TableCell sx={{ width: 36 }}>#</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>Date</TableCell>
                <TableCell>Branch</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Expense Type</TableCell>
                <TableCell>Employee Name</TableCell>
                <TableCell>Details</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Amount</TableCell>
                <TableCell align="right">Advance Amount</TableCell>
                <TableCell align="right">Advance Taken (This Month)</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Total</TableCell>
                <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>Status</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleSections.map((sec) => (
                <>
                  <TableRow key={`cat-header-${sec.catGroup}`} sx={{ bgcolor: '#e2e8f0' }}>
                    <TableCell colSpan={13} sx={{ py: 0.85, px: 1.5 }}>
                      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                          {sec.catGroup} ({sec.rows.length})
                        </Typography>
                        <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f766e' }}>
                          {sec.catGroup} Total: {formatPaiseInr(sec.totalPaise)}
                        </Typography>
                      </Stack>
                    </TableCell>
                  </TableRow>
                  {sec.rows.map((e, idx) => {
                    const br = branches.find((b) => b.id === e.branch_id);
                    const {
                      advancePaise,
                      monthAdvancePaise,
                      employeePhone,
                      categoryGroup,
                      sareeCount,
                      chemicalName,
                      chemicalQty,
                      notesText,
                    } = decodeExpenseNotes(e.notes);
                    const mappedOption = mapCategoryNameToOption(e.category?.name);
                    const isEmployeeSalary = mappedOption === 'Employee salary';
                    const isSareeWork = mappedOption === 'Roll Polishing' || mappedOption === 'Saree Pre-pleating';
                    const isNonMicCategory = categoryGroup !== 'MIC';
                    const isCancelled = Boolean(e.is_archived);
                    return (
                      <TableRow
                        key={e.id}
                        hover
                        sx={isCancelled ? { bgcolor: '#fef2f2', opacity: 0.78 } : undefined}
                      >
                        <TableCell sx={{ fontWeight: 600, color: 'text.secondary' }}>{idx + 1}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {e.expense_date}
                          {e.created_at ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {formatReportedTime(e.created_at)}
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell>{isNonMicCategory && isEmployeeSalary ? '-' : (br?.branch_name ?? employee?.branch_name ?? '-')}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <Chip
                            size="small"
                            label={categoryGroup}
                            variant="outlined"
                            sx={{ fontWeight: 600 }}
                          />
                        </TableCell>
                        <TableCell>{e.category?.name ?? 'Others'}</TableCell>
                        <TableCell>
                          {e.vendor_name || '-'}
                          {(isEmployeeSalary || isSareeWork) && employeePhone ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {employeePhone}
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 600, maxWidth: 180, wordBreak: 'break-word' }}>
                          {e.title}
                          {sareeCount ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              Saree Counts: {sareeCount}
                            </Typography>
                          ) : null}
                          {chemicalName || chemicalQty ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {chemicalName ? `Chemical: ${chemicalName}` : ''}{chemicalQty ? ` (Qty: ${chemicalQty})` : ''}
                            </Typography>
                          ) : null}
                          {notesText ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {notesText}
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {formatPaiseInr(e.net_expense_paise)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {isEmployeeSalary ? formatPaiseInr(advancePaise) : '-'}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {isEmployeeSalary ? formatPaiseInr(monthAdvancePaise) : '-'}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#0f766e', whiteSpace: 'nowrap' }}>
                          {formatPaiseInr((e.net_expense_paise ?? 0) - (isEmployeeSalary ? monthAdvancePaise : 0))}
                        </TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            label={isCancelled ? 'Cancelled' : 'Active'}
                            color={isCancelled ? 'error' : 'success'}
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'flex-end' }}>
                            <Tooltip title="Edit">
                              <IconButton size="small" onClick={() => openEditDialog(e)} aria-label="Edit expense">
                                <EditRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            {!isCancelled ? (
                              <Tooltip title="Cancel">
                                <IconButton
                                  size="small"
                                  color="error"
                                  onClick={() => void handleToggleCancelExpense(e.id, true)}
                                  aria-label="Cancel expense"
                                >
                                  <CancelRoundedIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            ) : (
                              <Tooltip title="Revert">
                                <IconButton
                                  size="small"
                                  color="primary"
                                  onClick={() => void handleToggleCancelExpense(e.id, false)}
                                  aria-label="Revert expense"
                                >
                                  <UndoRoundedIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </>
              ))}
              {!loading && orderedExpenses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={13} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                    No expenses recorded yet. Click &ldquo;Add Expense&rdquo; to add one.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={expOpen} onClose={() => setExpOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ color: '#0f172a', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{editingExpenseId ? 'Edit Expense' : 'Add Expense'}</span>
          <IconButton size="small" onClick={() => setExpOpen(false)} disabled={saving} aria-label="Close dialog">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Category</InputLabel>
              <Select
                value={expCategoryGroup}
                label="Category"
                onChange={(e) => {
                  const nextCat = e.target.value as ExpenseCategoryGroup;
                  setExpCategoryGroup(nextCat);
                  if (nextCat !== 'MIC' && !isOwner) {
                    setExpType('Others');
                  }
                }}
              >
                {EXPENSE_CATEGORY_OPTIONS.map((catOption) => (
                  <MenuItem key={catOption} value={catOption}>
                    {catOption}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth size="small">
              <InputLabel>Expense Type</InputLabel>
              <Select
                value={isOwner || expCategoryGroup === 'MIC' ? expType : 'Others'}
                label="Expense Type"
                onChange={(e) => {
                  const nextType = e.target.value as ExpenseDropdownOption;
                  setExpType(nextType);
                  if (nextType === 'Shop Rent') {
                    const nonTNagar = branches.filter((b) => !isTNagarBranch(b));
                    const current = branches.find((b) => b.id === expBranchId);
                    if (current && isTNagarBranch(current) && nonTNagar.length > 0) {
                      setExpBranchId(nonTNagar[0].id);
                    }
                  }
                }}
              >
                {(isOwner || expCategoryGroup === 'MIC' ? availableExpenseOptions : (['Others'] as const)).map((option) => (
                  <MenuItem key={option} value={option}>
                    {option}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {(expType === 'Employee salary' || expType === 'Roll Polishing' || expType === 'Saree Pre-pleating') && (
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Autocomplete
                    freeSolo
                    options={employeeNameSuggestions}
                    inputValue={expEmployeeName}
                    onInputChange={(_, newValue) => {
                      setExpEmployeeName(newValue);
                      const match = employeeDirectory.byName.get(newValue.trim().toLowerCase());
                      if (match) applyEmployeeMatch(match);
                    }}
                    onChange={(_, selected) => {
                      const name = typeof selected === 'string' ? selected : '';
                      setExpEmployeeName(name);
                      const match = employeeDirectory.byName.get(name.trim().toLowerCase());
                      if (match) {
                        if (match.phone) setExpEmployeePhone(match.phone);
                        if (!editingExpenseId && expType === 'Employee salary') {
                          setExpAdvanceInr(
                            match.remainingAdvancePaise > 0 ? String(match.remainingAdvancePaise / 100) : '',
                          );
                        }
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={expType === 'Employee salary' ? 'Employee Name' : 'Name'}
                        fullWidth
                      />
                    )}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Autocomplete
                    freeSolo
                    options={employeePhoneSuggestions}
                    inputValue={expEmployeePhone}
                    onInputChange={(_, newValue) => {
                      setExpEmployeePhone(newValue);
                      const match = employeeDirectory.byPhone.get(newValue.trim());
                      if (match) applyEmployeeMatch(match);
                    }}
                    onChange={(_, selected) => {
                      const phone = typeof selected === 'string' ? selected : '';
                      setExpEmployeePhone(phone);
                      const match = employeeDirectory.byPhone.get(phone.trim());
                      if (match) applyEmployeeMatch(match);
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={expType === 'Employee salary' ? 'Employee Contact Number' : 'Contact Number'}
                        type="tel"
                        fullWidth
                      />
                    )}
                  />
                </Grid>
                {(expType === 'Roll Polishing' || expType === 'Saree Pre-pleating') && (
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      label="Saree Counts"
                      type="number"
                      value={expSareeCount}
                      onChange={(e) => setExpSareeCount(e.target.value)}
                      fullWidth
                      slotProps={{ htmlInput: { min: 0, step: '1' } }}
                    />
                  </Grid>
                )}
              </Grid>
            )}

            {expType === 'Chemicals' && (
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 7 }}>
                  <Autocomplete
                    freeSolo
                    options={CHEMICAL_LIST_OPTIONS}
                    inputValue={expChemicalName}
                    onInputChange={(_, newValue) => setExpChemicalName(newValue)}
                    onChange={(_, selected) => {
                      if (typeof selected === 'string') setExpChemicalName(selected);
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Chemical Name"
                        fullWidth
                      />
                    )}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 5 }}>
                  <TextField
                    label="Number of Chemicals"
                    type="number"
                    value={expChemicalQty}
                    onChange={(e) => setExpChemicalQty(e.target.value)}
                    fullWidth
                    slotProps={{ htmlInput: { min: 1, step: '1' } }}
                  />
                </Grid>
              </Grid>
            )}

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: expType === 'Employee salary' ? 6 : 12 }}>
                <TextField
                  label={expType === 'Employee salary' ? 'Salary (₹)' : 'Amount (₹)'}
                  type="number"
                  value={expAmountInr}
                  onChange={(e) => setExpAmountInr(e.target.value)}
                  fullWidth
                  required
                  slotProps={{
                    htmlInput: { min: 0, step: '0.01' },
                    input: expType === 'Employee salary'
                      ? {
                          endAdornment: (
                            <InputAdornment position="end">
                              <Tooltip title="Salary Calculator">
                                <IconButton
                                  onClick={openSalaryCalculator}
                                  edge="end"
                                  color="primary"
                                  aria-label="Open salary calculator"
                                >
                                  <CalculateRoundedIcon />
                                </IconButton>
                              </Tooltip>
                            </InputAdornment>
                          ),
                        }
                      : undefined,
                  }}
                />
              </Grid>
              {expType === 'Employee salary' && (
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    label="Advance Amount (₹)"
                    type="number"
                    value={expAdvanceInr}
                    onChange={(e) => setExpAdvanceInr(e.target.value)}
                    fullWidth
                    slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
                  />
                </Grid>
              )}
            </Grid>

            {expType === 'Employee salary' && (
              <Stack spacing={2}>
                <TextField
                  label="Advance taken in this month (₹)"
                  type="number"
                  value={expMonthAdvanceInr}
                  onChange={(e) => setExpMonthAdvanceInr(e.target.value)}
                  fullWidth
                  helperText={`Remaining Advance (Total Advance - Paid Advance): ${formatPaiseInr(
                    Math.max(0, Math.round(Number(expAdvanceInr || 0) * 100) - Math.round(Number(expMonthAdvanceInr || 0) * 100)),
                  )}`}
                  slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
                />
                <TextField
                  label="Total (Salary - Advance Taken This Month)"
                  value={formatPaiseInr(
                    Math.round(Number(expAmountInr || 0) * 100) - Math.round(Number(expMonthAdvanceInr || 0) * 100),
                  )}
                  fullWidth
                  slotProps={{ input: { readOnly: true } }}
                />
              </Stack>
            )}

            <Box>
              <TextField
                label="Date"
                type="text"
                placeholder="YYYY-MM-DD or DD-MM-YYYY"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                fullWidth
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, ml: 0.5 }}>
                Reported Time (Auto): {formatReportedTime(
                  editingExpenseId
                    ? expenses.find((x) => x.id === editingExpenseId)?.created_at
                    : new Date().toISOString(),
                )}
              </Typography>
            </Box>

            {!(expType === 'Employee salary' && expCategoryGroup !== 'MIC') && (
              <FormControl fullWidth size="small" disabled={!canSwitchBranch}>
                <InputLabel>Branch</InputLabel>
                <Select
                  value={expBranchId}
                  label="Branch"
                  onChange={(e) => setExpBranchId(e.target.value)}
                >
                  {(expType === 'Shop Rent' ? branches.filter((b) => !isTNagarBranch(b)) : branches).map((b) => (
                    <MenuItem key={b.id} value={b.id}>
                      {b.branch_name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            <TextField
              label={`${expType} - Notes`}
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              fullWidth
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExpOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void handleSaveExpense()} disabled={saving}>
            {saving ? 'Saving...' : (editingExpenseId ? 'Update Expense' : 'Save Expense')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={calcOpen} onClose={() => setCalcOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ color: '#0f172a', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>Salary Calculator</span>
          <IconButton size="small" onClick={() => setCalcOpen(false)} aria-label="Close salary calculator">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Monthly Salary (₹)"
              type="number"
              value={calcBaseSalary}
              onChange={(e) => setCalcBaseSalary(e.target.value)}
              fullWidth
              slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
            />
            <TextField
              label="Company Working Days"
              type="number"
              value={calcCompanyDays}
              onChange={(e) => {
                const nextComp = e.target.value;
                setCalcCompanyDays(nextComp);
                const compNum = Number(nextComp || 0);
                const absNum = Number(calcAbsentDays || 0);
                if (Number.isFinite(compNum) && compNum >= 0 && Number.isFinite(absNum)) {
                  setCalcWorkingDays(String(Math.max(0, compNum - absNum)));
                }
              }}
              fullWidth
              slotProps={{ htmlInput: { min: 1, step: '0.5' } }}
            />
            <Grid container spacing={2}>
              <Grid size={{ xs: 6 }}>
                <TextField
                  label="Employee Working Days"
                  type="number"
                  value={calcWorkingDays}
                  onChange={(e) => {
                    const nextWork = e.target.value;
                    setCalcWorkingDays(nextWork);
                    const compNum = Number(calcCompanyDays || 0);
                    const workNum = Number(nextWork || 0);
                    if (Number.isFinite(compNum) && Number.isFinite(workNum)) {
                      setCalcAbsentDays(String(Math.max(0, compNum - workNum)));
                    }
                  }}
                  fullWidth
                  slotProps={{ htmlInput: { min: 0, step: '0.5' } }}
                />
              </Grid>
              <Grid size={{ xs: 6 }}>
                <TextField
                  label="Absent Days"
                  type="number"
                  value={calcAbsentDays}
                  onChange={(e) => {
                    const nextAbs = e.target.value;
                    setCalcAbsentDays(nextAbs);
                    const compNum = Number(calcCompanyDays || 0);
                    const absNum = Number(nextAbs || 0);
                    if (Number.isFinite(compNum) && Number.isFinite(absNum)) {
                      setCalcWorkingDays(String(Math.max(0, compNum - absNum)));
                    }
                  }}
                  fullWidth
                  slotProps={{ htmlInput: { min: 0, step: '0.5' } }}
                />
              </Grid>
            </Grid>
            <TextField
              label="Calculated Salary"
              value={formatPaiseInr(Math.round(calculatedSalaryValue * 100))}
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCalcOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleApplyCalculatedSalary} disabled={calculatedSalaryValue <= 0}>
            Apply Salary
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );

  if (!isOperationsManager || !employee) {
    return content;
  }

  return (
    <Box sx={{ width: '100%', minWidth: 0, position: 'relative' }}>
      {!isDesktopSidebar ? (
        <Drawer
          variant="temporary"
          open={mobileOmSidebarOpen}
          onClose={() => setMobileOmSidebarOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{ '& .MuiDrawer-paper': { width: 248, boxSizing: 'border-box' } }}
        >
          <OperationsSidebar
            employeeName={employee.employee_name}
            employeeRole={employee.role}
            employeeBranchName={employee.branch_name}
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
            employeeName={employee.employee_name}
            employeeRole={employee.role}
            employeeBranchName={employee.branch_name}
          />
        </Box>
      )}
      <Box sx={{ minWidth: 0, pl: { xs: 0, lg: '248px' } }}>
        {content}
      </Box>
    </Box>
  );
}
