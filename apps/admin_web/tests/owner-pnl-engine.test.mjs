import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildDailyAllocationsForExpense,
  buildPnlCsv,
  calculateExpenseAmounts,
  calculatePnl,
  paiseToDecimalString,
  splitPaiseExact,
} from '../src/features/ownerPnl/pnlEngine.ts';

const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'cat-salary', parent_id: null, name: 'Employee Salary', slug: 'employee-salary', is_system_default: true, default_gst_rate_bps: 0, itc_eligible: false, prorate_daily: true, is_cogs: false, is_archived: false, sort_order: 10 },
  { id: 'cat-electricity', parent_id: null, name: 'Electricity Bill', slug: 'electricity-bill', is_system_default: true, default_gst_rate_bps: 0, itc_eligible: false, prorate_daily: true, is_cogs: false, is_archived: false, sort_order: 20 },
  { id: 'cat-other', parent_id: null, name: 'Other Expenses', slug: 'other-expenses', is_system_default: true, default_gst_rate_bps: 0, itc_eligible: false, prorate_daily: false, is_cogs: false, is_archived: false, sort_order: 30 },
];

const STAGING_MOCK_BRANCHES = [
  { id: 'br-hub', branch_code: 'HUB-01', branch_name: 'Central Processing Hub', is_hub: true, overhead_weight: 2, is_active: true },
  { id: 'br-north', branch_code: 'BR-02', branch_name: 'Anna Nagar Branch', is_hub: false, overhead_weight: 1, is_active: true },
  { id: 'br-south', branch_code: 'BR-03', branch_name: 'Velachery Branch', is_hub: false, overhead_weight: 1, is_active: true },
];

const STAGING_MOCK_REVENUES = [
  { id: 'rev-1', branch_id: 'br-hub', entry_date: '2026-12-01', basis: 'both', gross_revenue_paise: 1500000, gst_collected_paise: 0, discount_paise: 0, net_revenue_paise: 1500000, cogs_paise: 250000 },
  { id: 'rev-2', branch_id: 'br-north', entry_date: '2026-12-01', basis: 'both', gross_revenue_paise: 900000, gst_collected_paise: 0, discount_paise: 0, net_revenue_paise: 900000, cogs_paise: 150000 },
  { id: 'rev-3', branch_id: 'br-south', entry_date: '2026-12-01', basis: 'both', gross_revenue_paise: 600000, gst_collected_paise: 0, discount_paise: 0, net_revenue_paise: 600000, cogs_paise: 100000 },
];

const STAGING_MOCK_EXPENSES = [
  { id: 'exp-sal-1', branch_id: 'br-hub', category_id: 'cat-salary', title: 'Hub Staff Salaries (Dec 1-3)', expense_date: '2026-12-01', period_start: '2026-12-01', period_end: '2026-12-03', base_amount_paise: 300000, gst_rate_bps: 0, gst_amount_paise: 0, itc_eligible: false, total_amount_paise: 300000, net_expense_paise: 300000, prorate_daily: true, is_shared_overhead: false, allocation_method: 'direct', is_archived: false },
  { id: 'exp-elec-1', branch_id: 'br-north', category_id: 'cat-electricity', title: 'Anna Nagar EB Bill', expense_date: '2026-12-01', period_start: '2026-12-01', period_end: '2026-12-02', base_amount_paise: 100000, gst_rate_bps: 0, gst_amount_paise: 0, itc_eligible: false, total_amount_paise: 100000, net_expense_paise: 100000, prorate_daily: true, is_shared_overhead: false, allocation_method: 'direct', is_archived: false },
  { id: 'exp-shared-1', branch_id: null, category_id: 'cat-other', title: 'Shared Hub Boiler Maintenance', expense_date: '2026-12-01', period_start: '2026-12-01', period_end: '2026-12-01', base_amount_paise: 90000, gst_rate_bps: 1800, gst_amount_paise: 16200, itc_eligible: true, total_amount_paise: 106200, net_expense_paise: 90000, prorate_daily: false, is_shared_overhead: true, allocation_method: 'equal', is_archived: false },
];

function createExpenseRecord(input) {
  const amounts = calculateExpenseAmounts(input.base_amount_paise, input.gst_rate_bps, input.itc_eligible);
  return {
    id: input.id ?? 'exp-custom-1',
    branch_id: input.is_shared_overhead ? null : input.branch_id,
    category_id: input.category_id,
    title: input.title.trim(),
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

test('splitPaiseExact preserves exact sum with no rounding drift', () => {
  const parts = splitPaiseExact(10000, [1, 1, 1]);
  assert.deepEqual(parts, [3334, 3333, 3333]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 10000);
});

test('calculateExpenseAmounts handles 0% GST and 18% GST with/without ITC', () => {
  const noGst = calculateExpenseAmounts(50000, 0, false);
  assert.deepEqual(noGst, { gstAmountPaise: 0, totalAmountPaise: 50000, netExpensePaise: 50000 });

  const withItc = calculateExpenseAmounts(100000, 1800, true);
  assert.deepEqual(withItc, { gstAmountPaise: 18000, totalAmountPaise: 118000, netExpensePaise: 100000 });

  const withoutItc = calculateExpenseAmounts(100000, 1800, false);
  assert.deepEqual(withoutItc, { gstAmountPaise: 18000, totalAmountPaise: 118000, netExpensePaise: 118000 });
});

test('Accrual vs Cash basis and Daily/Weekly/Monthly/Yearly (CY & FY) P&L reconcile to exact paise across 3 branches', () => {
  const common = {
    branches: STAGING_MOCK_BRANCHES,
    categories: DEFAULT_EXPENSE_CATEGORIES,
    revenues: STAGING_MOCK_REVENUES,
    expenses: STAGING_MOCK_EXPENSES,
    branchId: 'all',
    startDate: '2026-04-01',
    endDate: '2027-03-31',
  };

  // Consolidated revenue = 1500000 + 900000 + 600000 = 3000000 paise
  // Consolidated COGS = 250000 + 150000 + 100000 = 500000 paise
  // Consolidated expenses = 300000 (salary) + 100000 (elec) + 90000 (shared, ITC excluded) = 490000 paise
  // Total expenses = 990000 paise; Net Profit = 2010000 paise
  for (const timeframe of ['daily', 'weekly', 'monthly', 'yearly']) {
    for (const yearMode of ['FY', 'CY']) {
      for (const basis of ['accrual', 'cash']) {
        const res = calculatePnl({ ...common, timeframe, yearMode, basis });
        assert.equal(res.totals.netRevenuePaise, 3000000);
        assert.equal(res.totals.cogsPaise, 500000);
        assert.equal(res.totals.employeeSalaryPaise, 300000);
        assert.equal(res.totals.electricityBillPaise, 100000);
        assert.equal(res.totals.sharedOverheadPaise, 90000);
        assert.equal(res.totals.totalExpensesPaise, 990000);
        assert.equal(res.totals.netProfitLossPaise, 2010000);
      }
    }
  }

  // Verify sum of 3 branches individually equals consolidated totals
  const branchSums = STAGING_MOCK_BRANCHES.map((b) =>
    calculatePnl({ ...common, branchId: b.id, timeframe: 'monthly', yearMode: 'FY', basis: 'accrual' }).totals,
  ).reduce(
    (acc, t) => ({
      netRevenuePaise: acc.netRevenuePaise + t.netRevenuePaise,
      totalExpensesPaise: acc.totalExpensesPaise + t.totalExpensesPaise,
      netProfitLossPaise: acc.netProfitLossPaise + t.netProfitLossPaise,
    }),
    { netRevenuePaise: 0, totalExpensesPaise: 0, netProfitLossPaise: 0 },
  );

  assert.equal(branchSums.netRevenuePaise, 3000000);
  assert.equal(branchSums.totalExpensesPaise, 990000);
  assert.equal(branchSums.netProfitLossPaise, 2010000);

  const fullSummary = calculatePnl({ ...common, timeframe: 'monthly', yearMode: 'FY', basis: 'accrual' });
  assert.equal(fullSummary.branchBreakdown?.length, 3);
  assert.equal(
    fullSummary.branchBreakdown.reduce((s, b) => s + b.netProfitLossPaise, 0),
    2010000,
  );
});

test('Custom category expense updates P&L immediately and CSV export matches totals', () => {
  const customCat = {
    id: 'cat-detergent',
    parent_id: null,
    name: 'Specialty Chemical',
    slug: 'specialty-chemical',
    is_system_default: false,
    default_gst_rate_bps: 1800,
    itc_eligible: false,
    prorate_daily: false,
    is_cogs: false,
    is_archived: false,
    sort_order: 40,
  };

  const newExp = createExpenseRecord({
    branch_id: 'br-south',
    category_id: customCat.id,
    title: 'Stain Remover Drum',
    expense_date: '2026-12-01',
    period_start: '2026-12-01',
    period_end: '2026-12-01',
    base_amount_paise: 10000,
    gst_rate_bps: 1800,
    itc_eligible: false,
    prorate_daily: false,
    is_shared_overhead: false,
    allocation_method: 'direct',
  });

  const summary = calculatePnl({
    branches: STAGING_MOCK_BRANCHES,
    categories: [...DEFAULT_EXPENSE_CATEGORIES, customCat],
    revenues: STAGING_MOCK_REVENUES,
    expenses: [...STAGING_MOCK_EXPENSES, newExp],
    branchId: 'all',
    timeframe: 'monthly',
    basis: 'accrual',
    yearMode: 'FY',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  });

  assert.equal(summary.totals.customExpensesPaise, 11800);
  assert.equal(summary.totals.netProfitLossPaise, 2010000 - 11800);

  const csv = buildPnlCsv(summary);
  const lastLine = csv.trim().split('\n').at(-1) ?? '';
  assert.ok(lastLine.includes(paiseToDecimalString(summary.totals.netProfitLossPaise)));
  assert.ok(lastLine.includes(paiseToDecimalString(summary.totals.customExpensesPaise)));
});

test('Daily proration spreads across days with exact paise sum', () => {
  const allocs = buildDailyAllocationsForExpense(STAGING_MOCK_EXPENSES[0], STAGING_MOCK_BRANCHES);
  assert.equal(allocs.length, 3);
  assert.equal(allocs.reduce((s, a) => s + a.allocated_paise, 0), 300000);
});
