import type { ExpenseCategory, ExpenseRecord, PnlBranch, RevenueLedgerEntry } from './pnlTypes';
import { calculateExpenseAmounts } from './pnlEngine';

export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  {
    id: 'cat-salary',
    parent_id: null,
    name: 'Employee Salary',
    slug: 'employee-salary',
    is_system_default: true,
    default_gst_rate_bps: 0,
    itc_eligible: false,
    prorate_daily: true,
    is_cogs: false,
    is_archived: false,
    sort_order: 10,
  },
  {
    id: 'cat-electricity',
    parent_id: null,
    name: 'Electricity Bill',
    slug: 'electricity-bill',
    is_system_default: true,
    default_gst_rate_bps: 0,
    itc_eligible: false,
    prorate_daily: true,
    is_cogs: false,
    is_archived: false,
    sort_order: 20,
  },
  {
    id: 'cat-other',
    parent_id: null,
    name: 'Other Expenses',
    slug: 'other-expenses',
    is_system_default: true,
    default_gst_rate_bps: 0,
    itc_eligible: false,
    prorate_daily: false,
    is_cogs: false,
    is_archived: false,
    sort_order: 30,
  },
];

export const STAGING_MOCK_BRANCHES: PnlBranch[] = [
  { id: 'br-hub', branch_code: 'HUB-01', branch_name: 'Central Processing Hub', is_hub: true, overhead_weight: 2, is_active: true },
  { id: 'br-north', branch_code: 'BR-02', branch_name: 'Anna Nagar Branch', is_hub: false, overhead_weight: 1, is_active: true },
  { id: 'br-south', branch_code: 'BR-03', branch_name: 'Velachery Branch', is_hub: false, overhead_weight: 1, is_active: true },
];

export const STAGING_MOCK_REVENUES: RevenueLedgerEntry[] = [
  { id: 'rev-1', branch_id: 'br-hub', entry_date: '2026-12-01', basis: 'both', gross_revenue_paise: 1500000, gst_collected_paise: 0, discount_paise: 0, net_revenue_paise: 1500000, cogs_paise: 250000 },
  { id: 'rev-2', branch_id: 'br-north', entry_date: '2026-12-01', basis: 'both', gross_revenue_paise: 900000, gst_collected_paise: 0, discount_paise: 0, net_revenue_paise: 900000, cogs_paise: 150000 },
  { id: 'rev-3', branch_id: 'br-south', entry_date: '2026-12-01', basis: 'both', gross_revenue_paise: 600000, gst_collected_paise: 0, discount_paise: 0, net_revenue_paise: 600000, cogs_paise: 100000 },
];

export const STAGING_MOCK_EXPENSES: ExpenseRecord[] = [
  {
    id: 'exp-sal-1',
    branch_id: 'br-hub',
    category_id: 'cat-salary',
    title: 'Hub Staff Salaries (Dec 1-3)',
    expense_date: '2026-12-01',
    period_start: '2026-12-01',
    period_end: '2026-12-03',
    base_amount_paise: 300000,
    gst_rate_bps: 0,
    gst_amount_paise: 0,
    itc_eligible: false,
    total_amount_paise: 300000,
    net_expense_paise: 300000,
    prorate_daily: true,
    is_shared_overhead: false,
    allocation_method: 'direct',
    is_archived: false,
  },
  {
    id: 'exp-elec-1',
    branch_id: 'br-north',
    category_id: 'cat-electricity',
    title: 'Anna Nagar EB Bill',
    expense_date: '2026-12-01',
    period_start: '2026-12-01',
    period_end: '2026-12-02',
    base_amount_paise: 100000,
    gst_rate_bps: 0,
    gst_amount_paise: 0,
    itc_eligible: false,
    total_amount_paise: 100000,
    net_expense_paise: 100000,
    prorate_daily: true,
    is_shared_overhead: false,
    allocation_method: 'direct',
    is_archived: false,
  },
  {
    id: 'exp-shared-1',
    branch_id: null,
    category_id: 'cat-other',
    title: 'Shared Hub Boiler Maintenance',
    expense_date: '2026-12-01',
    period_start: '2026-12-01',
    period_end: '2026-12-01',
    base_amount_paise: 90000,
    gst_rate_bps: 0,
    gst_amount_paise: 0,
    itc_eligible: false,
    total_amount_paise: 90000,
    net_expense_paise: 90000,
    prorate_daily: false,
    is_shared_overhead: true,
    allocation_method: 'equal',
    is_archived: false,
  },
];

export function createExpenseRecord(input: {
  id?: string;
  branch_id: string | null;
  category_id: string;
  title: string;
  vendor_name?: string;
  expense_date: string;
  period_start: string;
  period_end: string;
  base_amount_paise: number;
  gst_rate_bps: number;
  itc_eligible: boolean;
  prorate_daily: boolean;
  is_shared_overhead: boolean;
  allocation_method: ExpenseRecord['allocation_method'];
}): ExpenseRecord {
  const amounts = calculateExpenseAmounts(input.base_amount_paise, input.gst_rate_bps, input.itc_eligible);
  return {
    id: input.id ?? `exp-${Date.now().toString(36)}`,
    branch_id: input.is_shared_overhead ? null : input.branch_id,
    category_id: input.category_id,
    title: input.title.trim(),
    vendor_name: input.vendor_name?.trim() || null,
    expense_date: input.expense_date,
    period_start: input.period_start,
    period_end: input.period_end,
    base_amount_paise: Math.round(input.base_amount_paise),
    gst_rate_bps: Math.round(input.gst_rate_bps),
    gst_amount_paise: amounts.gstAmountPaise,
    itc_eligible: input.itc_eligible,
    total_amount_paise: amounts.totalAmountPaise,
    net_expense_paise: amounts.netExpensePaise,
    prorate_daily: input.prorate_daily,
    is_shared_overhead: input.is_shared_overhead,
    allocation_method: input.allocation_method,
    is_archived: false,
  };
}
