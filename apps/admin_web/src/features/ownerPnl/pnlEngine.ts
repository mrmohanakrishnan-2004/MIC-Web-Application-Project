import type {
  BranchPnlRow,
  ExpenseCategory,
  ExpenseDailyAllocation,
  ExpenseRecord,
  PnlBasis,
  PnlBranch,
  PnlBucketRow,
  PnlSummary,
  PnlTimeframe,
  RevenueLedgerEntry,
  YearMode,
} from './pnlTypes';

export function splitPaiseExact(totalPaise: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const intTotal = Math.round(totalPaise);
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);
  if (sumWeights <= 0) {
    const base = Math.floor(intTotal / weights.length);
    const rem = intTotal - base * weights.length;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }
  const raw = weights.map((w) => Math.floor((intTotal * w) / sumWeights));
  let rem = intTotal - raw.reduce((a, b) => a + b, 0);
  let i = 0;
  while (rem > 0) {
    raw[i % raw.length] += 1;
    rem -= 1;
    i += 1;
  }
  return raw;
}

export function enumerateDaysIso(startIso: string, endIso: string): string[] {
  const days: string[] = [];
  const cur = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  while (cur <= end) {
    days.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

export function calculateExpenseAmounts(
  baseAmountPaise: number,
  gstRateBps: number,
  itcEligible: boolean,
): { gstAmountPaise: number; totalAmountPaise: number; netExpensePaise: number } {
  const base = Math.max(0, Math.round(baseAmountPaise));
  const bps = Math.max(0, Math.round(gstRateBps));
  const gstAmountPaise = Math.round((base * bps) / 10000);
  const totalAmountPaise = base + gstAmountPaise;
  const netExpensePaise = itcEligible ? base : totalAmountPaise;
  return { gstAmountPaise, totalAmountPaise, netExpensePaise };
}

export function buildDailyAllocationsForExpense(
  expense: ExpenseRecord,
  branches: PnlBranch[],
  revenueByBranch?: Map<string, number>,
): ExpenseDailyAllocation[] {
  if (expense.is_archived) return [];
  const dates = expense.prorate_daily
    ? enumerateDaysIso(expense.period_start, expense.period_end)
    : [expense.expense_date];
  const dayShares = splitPaiseExact(expense.net_expense_paise, dates.map(() => 1));

  let targetBranches: Array<{ id: string; weight: number }> = [];
  if (expense.is_shared_overhead) {
    const active = branches.filter((b) => b.is_active);
    targetBranches = active.map((b) => {
      if (expense.allocation_method === 'custom_weight') {
        return { id: b.id, weight: Math.max(0.0001, b.overhead_weight) };
      }
      if (expense.allocation_method === 'revenue_share' && revenueByBranch) {
        return { id: b.id, weight: Math.max(1, revenueByBranch.get(b.id) ?? 0) };
      }
      return { id: b.id, weight: 1 };
    });
  } else if (expense.branch_id) {
    targetBranches = [{ id: expense.branch_id, weight: 1 }];
  }

  const out: ExpenseDailyAllocation[] = [];
  dates.forEach((d, dIdx) => {
    const branchShares = splitPaiseExact(
      dayShares[dIdx],
      targetBranches.map((b) => b.weight),
    );
    targetBranches.forEach((b, bIdx) => {
      out.push({
        expense_id: expense.id,
        branch_id: b.id,
        allocation_date: d,
        allocated_paise: branchShares[bIdx],
        allocation_type: expense.is_shared_overhead ? 'shared_overhead' : 'direct',
      });
    });
  });

  return out;
}

export function getPeriodBucketKey(dateIso: string, timeframe: PnlTimeframe, yearMode: YearMode): string {
  if (timeframe === 'daily') return dateIso;
  if (timeframe === 'monthly') return dateIso.slice(0, 7);
  if (timeframe === 'yearly') {
    const [y, m] = dateIso.split('-').map(Number);
    if (yearMode === 'FY') {
      const fyStart = m >= 4 ? y : y - 1;
      return `FY ${fyStart}-${String(fyStart + 1).slice(-2)}`;
    }
    return String(y);
  }
  const d = new Date(`${dateIso}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

export function calculatePnl(params: {
  branches: PnlBranch[];
  categories: ExpenseCategory[];
  revenues: RevenueLedgerEntry[];
  expenses: ExpenseRecord[];
  branchId: string;
  timeframe: PnlTimeframe;
  basis: PnlBasis;
  yearMode: YearMode;
  startDate: string;
  endDate: string;
}): PnlSummary {
  const { branches, categories, revenues, expenses, branchId, timeframe, basis, yearMode, startDate, endDate } = params;
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const revenueByBranch = new Map<string, number>();
  for (const r of revenues) {
    if (r.entry_date < startDate || r.entry_date > endDate) continue;
    revenueByBranch.set(r.branch_id, (revenueByBranch.get(r.branch_id) ?? 0) + r.net_revenue_paise);
  }

  const branchTotals = new Map<string, BranchPnlRow>();
  for (const br of branches) {
    if (branchId !== 'all' && br.id !== branchId) continue;
    branchTotals.set(br.id, {
      branchId: br.id,
      branchCode: br.branch_code,
      branchName: br.branch_name,
      netRevenuePaise: 0,
      cogsPaise: 0,
      operatingExpensesPaise: 0,
      totalExpensesPaise: 0,
      netProfitLossPaise: 0,
      marginPct: 0,
    });
  }

  const buckets = new Map<string, PnlBucketRow>();
  const ensure = (period: string): PnlBucketRow => {
    let b = buckets.get(period);
    if (!b) {
      b = {
        period,
        netRevenuePaise: 0,
        cogsPaise: 0,
        employeeSalaryPaise: 0,
        electricityBillPaise: 0,
        customExpensesPaise: 0,
        sharedOverheadPaise: 0,
        totalExpensesPaise: 0,
        netProfitLossPaise: 0,
      };
      buckets.set(period, b);
    }
    return b;
  };

  for (const r of revenues) {
    if (r.entry_date < startDate || r.entry_date > endDate) continue;
    if (branchId !== 'all' && r.branch_id !== branchId) continue;
    const b = ensure(getPeriodBucketKey(r.entry_date, timeframe, yearMode));
    b.netRevenuePaise += r.net_revenue_paise;
    b.cogsPaise += r.cogs_paise;
    const brRow = branchTotals.get(r.branch_id);
    if (brRow) {
      brRow.netRevenuePaise += r.net_revenue_paise;
      brRow.cogsPaise += r.cogs_paise;
    }
  }

  for (const exp of expenses) {
    if (exp.is_archived) continue;
    const cat = catMap.get(exp.category_id);
    const effectiveExp: ExpenseRecord = basis === 'cash' ? { ...exp, prorate_daily: false } : exp;
    const allocs = buildDailyAllocationsForExpense(effectiveExp, branches, revenueByBranch);

    for (const a of allocs) {
      if (branchId !== 'all' && a.branch_id !== branchId) continue;
      if (a.allocation_date < startDate || a.allocation_date > endDate) continue;

      const b = ensure(getPeriodBucketKey(a.allocation_date, timeframe, yearMode));
      const brRow = branchTotals.get(a.branch_id);
      if (cat?.is_cogs) {
        b.cogsPaise += a.allocated_paise;
        if (brRow) brRow.cogsPaise += a.allocated_paise;
      } else {
        if (brRow) brRow.operatingExpensesPaise += a.allocated_paise;
        if (a.allocation_type === 'shared_overhead') {
          b.sharedOverheadPaise += a.allocated_paise;
        } else if (cat?.slug === 'employee-salary') {
          b.employeeSalaryPaise += a.allocated_paise;
        } else if (cat?.slug === 'electricity-bill') {
          b.electricityBillPaise += a.allocated_paise;
        } else {
          b.customExpensesPaise += a.allocated_paise;
        }
      }
    }
  }

  const rows = Array.from(buckets.values())
    .sort((x, y) => x.period.localeCompare(y.period))
    .map((b) => {
      b.totalExpensesPaise =
        b.cogsPaise +
        b.employeeSalaryPaise +
        b.electricityBillPaise +
        b.customExpensesPaise +
        b.sharedOverheadPaise;
      b.netProfitLossPaise = b.netRevenuePaise - b.totalExpensesPaise;
      return b;
    });

  const branchBreakdown = Array.from(branchTotals.values())
    .map((br) => {
      br.totalExpensesPaise = br.cogsPaise + br.operatingExpensesPaise;
      br.netProfitLossPaise = br.netRevenuePaise - br.totalExpensesPaise;
      br.marginPct =
        br.netRevenuePaise > 0
          ? Math.round((br.netProfitLossPaise / br.netRevenuePaise) * 1000) / 10
          : br.netProfitLossPaise < 0
            ? -100
            : 0;
      return br;
    })
    .sort((a, b) => b.netProfitLossPaise - a.netProfitLossPaise);

  const totals = rows.reduce(
    (acc, r) => ({
      netRevenuePaise: acc.netRevenuePaise + r.netRevenuePaise,
      cogsPaise: acc.cogsPaise + r.cogsPaise,
      employeeSalaryPaise: acc.employeeSalaryPaise + r.employeeSalaryPaise,
      electricityBillPaise: acc.electricityBillPaise + r.electricityBillPaise,
      customExpensesPaise: acc.customExpensesPaise + r.customExpensesPaise,
      sharedOverheadPaise: acc.sharedOverheadPaise + r.sharedOverheadPaise,
      totalExpensesPaise: acc.totalExpensesPaise + r.totalExpensesPaise,
      netProfitLossPaise: acc.netProfitLossPaise + r.netProfitLossPaise,
    }),
    {
      netRevenuePaise: 0,
      cogsPaise: 0,
      employeeSalaryPaise: 0,
      electricityBillPaise: 0,
      customExpensesPaise: 0,
      sharedOverheadPaise: 0,
      totalExpensesPaise: 0,
      netProfitLossPaise: 0,
    },
  );

  return { rows, branchBreakdown, totals };
}

export function formatPaiseInr(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${rem}`;
}

export function formatPaiseCompactInr(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const absRupees = Math.abs(paise) / 100;
  if (absRupees >= 10000000) return `${sign}₹${(absRupees / 10000000).toFixed(2)}Cr`;
  if (absRupees >= 100000) return `${sign}₹${(absRupees / 100000).toFixed(2)}L`;
  if (absRupees >= 1000) return `${sign}₹${(absRupees / 1000).toFixed(1)}K`;
  return `${sign}₹${Math.round(absRupees).toLocaleString('en-IN')}`;
}

export function paiseToDecimalString(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${rupees}.${rem}`;
}

export function buildPnlCsv(summary: PnlSummary): string {
  const headers = [
    'Period',
    'Total Sales (INR)',
    'Direct Material Cost (INR)',
    'Staff Salary (INR)',
    'Electricity Bill (INR)',
    'Other Costs (INR)',
    'Shared Common Bills (INR)',
    'Total Costs (INR)',
    'Net Profit/Loss (INR)',
  ];
  const lines = [headers.join(',')];
  for (const r of summary.rows) {
    lines.push(
      [
        `"${r.period}"`,
        paiseToDecimalString(r.netRevenuePaise),
        paiseToDecimalString(r.cogsPaise),
        paiseToDecimalString(r.employeeSalaryPaise),
        paiseToDecimalString(r.electricityBillPaise),
        paiseToDecimalString(r.customExpensesPaise),
        paiseToDecimalString(r.sharedOverheadPaise),
        paiseToDecimalString(r.totalExpensesPaise),
        paiseToDecimalString(r.netProfitLossPaise),
      ].join(','),
    );
  }
  const t = summary.totals;
  lines.push(
    [
      '"TOTAL"',
      paiseToDecimalString(t.netRevenuePaise),
      paiseToDecimalString(t.cogsPaise),
      paiseToDecimalString(t.employeeSalaryPaise),
      paiseToDecimalString(t.electricityBillPaise),
      paiseToDecimalString(t.customExpensesPaise),
      paiseToDecimalString(t.sharedOverheadPaise),
      paiseToDecimalString(t.totalExpensesPaise),
      paiseToDecimalString(t.netProfitLossPaise),
    ].join(','),
  );
  return lines.join('\n');
}
