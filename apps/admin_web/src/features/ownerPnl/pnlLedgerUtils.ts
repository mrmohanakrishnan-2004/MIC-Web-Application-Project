import { supabase } from '../../lib/supabase';
import type { ExpenseRecord, PnlBranch, RevenueLedgerEntry } from './pnlTypes';

export const PNL_CATEGORIES = ['MIC', 'Floor Tech', 'Hostel', 'SS Mahal'] as const;
export type PnlCategoryGroup = (typeof PNL_CATEGORIES)[number];

export type ExpenseRow = ExpenseRecord & {
  created_at?: string;
  category?: { id: string; name: string; slug: string } | null;
};

export type RevenueRow = RevenueLedgerEntry & {
  created_at?: string;
  notes?: string | null;
};

export type OrderPaymentIncomeRow = {
  id: string;
  entry_date: string;
  paid_at: string;
  branch_id: string | null;
  amount_paise: number;
  payment_method: string | null;
  order_number: string | null;
  customer_name: string | null;
};

export type LedgerItem = {
  id: string;
  date: string;
  createdAt?: string;
  branchId: string | null;
  branchName: string;
  categoryGroup: PnlCategoryGroup;
  entryType: 'Income' | 'Expense';
  subType: string;
  details: string;
  incomePaise: number;
  rawIncomePaise: number;
  expensePaise: number;
  isCancelled: boolean;
  editCount: number;
  isEditableIncome: boolean;
  paymentMethod?: string | null;
};

export type PaymentModeFilter = 'all' | 'cash' | 'upi';

export const PAYMENT_MODE_OPTIONS: { value: PaymentModeFilter; label: string }[] = [
  { value: 'all', label: 'All Modes' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
];

export function matchesPaymentMode(item: LedgerItem, mode: PaymentModeFilter): boolean {
  if (mode === 'all') return true;
  return item.paymentMethod === mode;
}

export const PNL_GROUP_PREFIX = '[PNL_GROUP:';

export function encodeRevenueNotes(
  categoryGroup: PnlCategoryGroup,
  detailsText: string,
  notesText = '',
  options?: { isCancelled?: boolean; editCount?: number },
): string {
  const cleanDetails = detailsText.trim();
  const cleanNotes = notesText.trim();
  const combined = cleanNotes ? `${cleanDetails} — ${cleanNotes}` : cleanDetails;
  const prefixes: string[] = [];
  if (options?.isCancelled) prefixes.push('[REV_CANCELLED]');
  if ((options?.editCount ?? 0) > 0) prefixes.push(`[REV_EDIT_COUNT:${options?.editCount}]`);
  prefixes.push(`${PNL_GROUP_PREFIX}${categoryGroup}]`);
  const tag = prefixes.join('');
  return combined ? `${tag}\n${combined}` : tag;
}

export function decodeRevenueNotes(rawNotes?: string | null): {
  categoryGroup: PnlCategoryGroup;
  detailsText: string;
  isCancelled: boolean;
  editCount: number;
} {
  if (!rawNotes) {
    return { categoryGroup: 'MIC', detailsText: 'Sales Revenue', isCancelled: false, editCount: 0 };
  }
  let remaining = rawNotes;
  let isCancelled = false;
  let editCount = 0;

  if (remaining.startsWith('[REV_CANCELLED]')) {
    isCancelled = true;
    remaining = remaining.slice('[REV_CANCELLED]'.length).trimStart();
  }

  const editMatch = remaining.match(/^\[REV_EDIT_COUNT:(\d+)\]\s*(.*)$/s);
  if (editMatch) {
    editCount = Number(editMatch[1] ?? 0);
    remaining = editMatch[2] ?? '';
  }

  const match = remaining.match(/^\[PNL_GROUP:([^\]]*)\]\s*(.*)$/s);
  if (!match) {
    return {
      categoryGroup: 'MIC',
      detailsText: remaining.trim() || 'Sales Revenue',
      isCancelled,
      editCount,
    };
  }
  const rawGroup = (match[1] ?? '').trim();
  const categoryGroup: PnlCategoryGroup =
    rawGroup === 'Floor Tech' || rawGroup === 'Hostel' || rawGroup === 'SS Mahal' ? rawGroup : 'MIC';
  return {
    categoryGroup,
    detailsText: (match[2] ?? '').trim() || `${categoryGroup} Income`,
    isCancelled,
    editCount,
  };
}

export function decodeExpenseMeta(rawNotes?: string | null): {
  monthAdvancePaise: number;
  categoryGroup: PnlCategoryGroup;
  notesText: string;
} {
  if (!rawNotes) return { monthAdvancePaise: 0, categoryGroup: 'MIC', notesText: '' };
  let remaining = rawNotes;
  let monthAdvancePaise = 0;
  let categoryGroup: PnlCategoryGroup = 'MIC';

  const advMatch = remaining.match(/^\[ADVANCE_PAISE:(\d+)\]\s*(.*)$/s);
  if (advMatch) remaining = advMatch[2] ?? '';

  const monthMatch = remaining.match(/^\[MONTH_ADVANCE_PAISE:(\d+)\]\s*(.*)$/s);
  if (monthMatch) {
    monthAdvancePaise = Number(monthMatch[1] ?? 0);
    remaining = monthMatch[2] ?? '';
  }

  const phoneMatch = remaining.match(/^\[EMP_PHONE:([^\]]*)\]\s*(.*)$/s);
  if (phoneMatch) remaining = phoneMatch[2] ?? '';

  const groupMatch = remaining.match(/^\[EXP_GROUP:([^\]]*)\]\s*(.*)$/s);
  if (groupMatch) {
    const val = (groupMatch[1] ?? '').trim();
    if (val === 'Floor Tech' || val === 'MIC' || val === 'Hostel' || val === 'SS Mahal') {
      categoryGroup = val;
    }
    remaining = groupMatch[2] ?? '';
  }

  const sareeMatch = remaining.match(/^\[SAREE_COUNT:([^\]]*)\]\s*(.*)$/s);
  if (sareeMatch) remaining = sareeMatch[2] ?? '';

  const chemNameMatch = remaining.match(/^\[CHEM_NAME:([^\]]*)\]\s*(.*)$/s);
  if (chemNameMatch) remaining = chemNameMatch[2] ?? '';

  const chemQtyMatch = remaining.match(/^\[CHEM_QTY:([^\]]*)\]\s*(.*)$/s);
  if (chemQtyMatch) remaining = chemQtyMatch[2] ?? '';

  return { monthAdvancePaise, categoryGroup, notesText: remaining.trim() };
}

export function buildPnlLedgerItems(
  revenues: RevenueRow[],
  expenses: ExpenseRow[],
  branches: PnlBranch[],
  orderPayments: OrderPaymentIncomeRow[] = [],
): LedgerItem[] {
  const branchNameFor = (branchId: string | null) => {
    if (!branchId) return '-';
    return branches.find((b) => b.id === branchId)?.branch_name ?? '-';
  };

  const revItems: LedgerItem[] = revenues
    .filter((r) => r.entry_date >= '2026-12-01')
    .map((r) => {
      const { categoryGroup, detailsText, isCancelled, editCount } = decodeRevenueNotes(r.notes);
      const rawAmount = Number(r.net_revenue_paise ?? 0);
      return {
        id: `rev-${r.id}`,
        date: r.entry_date,
        createdAt: r.created_at,
        branchId: r.branch_id,
        branchName: categoryGroup === 'MIC' ? branchNameFor(r.branch_id) : '-',
        categoryGroup,
        entryType: 'Income',
        subType: 'Revenue / Income',
        details: detailsText,
        incomePaise: isCancelled ? 0 : rawAmount,
        rawIncomePaise: rawAmount,
        expensePaise: 0,
        isCancelled,
        editCount,
        isEditableIncome: true,
        paymentMethod: null,
      };
    });

  const orderPayItems: LedgerItem[] = orderPayments
    .filter((p) => p.entry_date >= '2026-12-01')
    .map((p) => {
      const rawAmount = Number(p.amount_paise ?? 0);
      const methodLabel = p.payment_method ? `Order Payment (${p.payment_method})` : 'Order Payment';
      const detailLabel = [p.order_number, p.customer_name].filter(Boolean).join(' — ') || 'Order Payment';
      return {
        id: `pay-${p.id}`,
        date: p.entry_date,
        createdAt: p.paid_at,
        branchId: p.branch_id,
        branchName: branchNameFor(p.branch_id),
        categoryGroup: 'MIC',
        entryType: 'Income',
        subType: methodLabel,
        details: detailLabel,
        incomePaise: rawAmount,
        rawIncomePaise: rawAmount,
        expensePaise: 0,
        isCancelled: false,
        editCount: 0,
        isEditableIncome: false,
        paymentMethod: p.payment_method ? p.payment_method.trim().toLowerCase() : null,
      };
    });

  const expItems: LedgerItem[] = expenses
    .filter((e) => !e.is_archived && e.expense_date >= '2026-12-01')
    .map((e) => {
      const { monthAdvancePaise, categoryGroup, notesText } = decodeExpenseMeta(e.notes);
      const isSalary = (e.category?.name ?? '').toLowerCase().includes('salary');
      const netExpPaise = (e.net_expense_paise ?? 0) - (isSalary ? monthAdvancePaise : 0);
      return {
        id: `exp-${e.id}`,
        date: e.expense_date,
        createdAt: e.created_at,
        branchId: e.branch_id,
        branchName: categoryGroup !== 'MIC' && isSalary ? '-' : branchNameFor(e.branch_id),
        categoryGroup,
        entryType: 'Expense',
        subType: e.category?.name ?? 'Others',
        details: notesText ? `${e.title} — ${notesText}` : e.title,
        incomePaise: 0,
        rawIncomePaise: 0,
        expensePaise: netExpPaise,
        isCancelled: false,
        editCount: 0,
        isEditableIncome: false,
        paymentMethod: null,
      };
    });

  return [...revItems, ...orderPayItems, ...expItems];
}

export async function fetchPnlLedgerSources(
  accessToken: string,
  supabaseUrl?: string,
  supabaseAnonKey?: string,
): Promise<{
  branches: PnlBranch[];
  revenues: RevenueRow[];
  orderPayments: OrderPaymentIncomeRow[];
  expenses: ExpenseRow[];
  revenueError?: string;
}> {
  const [brRes, revRes, payRes] = await Promise.all([
    supabase
      .from('branches')
      .select('id, branch_code, branch_name, is_hub, overhead_weight, is_active')
      .eq('is_active', true)
      .order('branch_code'),
    supabase
      .from('revenue_ledger')
      .select('*')
      .gte('entry_date', '2026-12-01')
      .order('entry_date', { ascending: false }),
    supabase.rpc('owner_pnl_order_payments', { p_from: '2026-12-01' }),
  ]);

  const branches = (brRes.data ?? []) as PnlBranch[];
  const revenues = revRes.error ? [] : ((revRes.data ?? []) as RevenueRow[]);
  const orderPayments = payRes.error ? [] : ((payRes.data ?? []) as OrderPaymentIncomeRow[]);
  let expenses: ExpenseRow[] = [];

  if (supabaseUrl && supabaseAnonKey) {
    const expRes = await fetch(`${supabaseUrl}/functions/v1/expenses?branchId=all`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: supabaseAnonKey,
        'Content-Type': 'application/json',
      },
    });
    if (expRes.ok) {
      const expJson = (await expRes.json()) as { expenses?: ExpenseRow[] };
      expenses = expJson.expenses ?? [];
      return {
        branches,
        revenues,
        orderPayments,
        expenses,
        revenueError: revRes.error?.message ?? payRes.error?.message,
      };
    }
  }

  const expQ = await supabase
    .from('expenses')
    .select('*, category:expense_categories(id, name, slug)')
    .eq('is_archived', false)
    .gte('expense_date', '2026-12-01')
    .order('expense_date', { ascending: false });
  if (expQ.data) expenses = expQ.data as ExpenseRow[];

  return {
    branches,
    revenues,
    orderPayments,
    expenses,
    revenueError: revRes.error?.message ?? payRes.error?.message,
  };
}
