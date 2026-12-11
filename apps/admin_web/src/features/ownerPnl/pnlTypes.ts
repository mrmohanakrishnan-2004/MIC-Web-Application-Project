export type PnlTimeframe = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type PnlBasis = 'accrual' | 'cash';
export type YearMode = 'CY' | 'FY';
export type AllocationMethod = 'direct' | 'equal' | 'revenue_share' | 'custom_weight';

export interface PnlBranch {
  id: string;
  branch_code: string;
  branch_name: string;
  is_hub: boolean;
  overhead_weight: number;
  is_active: boolean;
}

export interface ExpenseCategory {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  is_system_default: boolean;
  default_gst_rate_bps: number;
  itc_eligible: boolean;
  prorate_daily: boolean;
  is_cogs: boolean;
  is_archived: boolean;
  sort_order: number;
}

export interface RevenueLedgerEntry {
  id: string;
  branch_id: string;
  entry_date: string;
  basis: 'accrual' | 'cash' | 'both';
  gross_revenue_paise: number;
  gst_collected_paise: number;
  discount_paise: number;
  net_revenue_paise: number;
  cogs_paise: number;
}

export interface ExpenseRecord {
  id: string;
  branch_id: string | null;
  category_id: string;
  title: string;
  vendor_name?: string | null;
  expense_date: string;
  period_start: string;
  period_end: string;
  base_amount_paise: number;
  gst_rate_bps: number;
  gst_amount_paise: number;
  itc_eligible: boolean;
  total_amount_paise: number;
  net_expense_paise: number;
  prorate_daily: boolean;
  is_shared_overhead: boolean;
  allocation_method: AllocationMethod;
  is_archived: boolean;
  notes?: string | null;
}

export interface ExpenseDailyAllocation {
  expense_id: string;
  branch_id: string;
  allocation_date: string;
  allocated_paise: number;
  allocation_type: 'direct' | 'shared_overhead';
}

export interface PnlBucketRow {
  period: string;
  netRevenuePaise: number;
  cogsPaise: number;
  employeeSalaryPaise: number;
  electricityBillPaise: number;
  customExpensesPaise: number;
  sharedOverheadPaise: number;
  totalExpensesPaise: number;
  netProfitLossPaise: number;
}

export interface BranchPnlRow {
  branchId: string;
  branchCode: string;
  branchName: string;
  netRevenuePaise: number;
  cogsPaise: number;
  operatingExpensesPaise: number;
  totalExpensesPaise: number;
  netProfitLossPaise: number;
  marginPct: number;
}

export interface PnlSummary {
  rows: PnlBucketRow[];
  branchBreakdown?: BranchPnlRow[];
  totals: Omit<PnlBucketRow, 'period'>;
}
