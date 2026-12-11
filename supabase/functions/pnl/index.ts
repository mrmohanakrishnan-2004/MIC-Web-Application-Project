import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders, errorResponse, jsonResponse, requireOwner } from '../_shared/owner-auth.ts';

function getBucketKey(dateIso: string, timeframe: string, yearMode: string): string {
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

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET') return errorResponse('METHOD_NOT_ALLOWED', 'Only GET is supported.', 405);

  const auth = await requireOwner(req);
  if (auth instanceof Response) return auth;
  const { adminClient } = auth;

  const url = new URL(req.url);
  const branchId = url.searchParams.get('branchId') ?? 'all';
  const timeframe = url.searchParams.get('timeframe') ?? 'monthly';
  const basis = url.searchParams.get('basis') ?? 'accrual';
  const yearMode = url.searchParams.get('yearMode') ?? 'FY';
  const startDate = url.searchParams.get('startDate') ?? '2026-04-01';
  const endDate = url.searchParams.get('endDate') ?? '2027-03-31';

  const { data: branchesData } = await adminClient
    .from('branches')
    .select('id, branch_code, branch_name, is_hub, overhead_weight, is_active')
    .eq('is_active', true)
    .order('branch_code', { ascending: true });

  let revQuery = adminClient
    .from('revenue_ledger')
    .select('branch_id, entry_date, net_revenue_paise, cogs_paise')
    .in('basis', [basis, 'both'])
    .gte('entry_date', startDate)
    .lte('entry_date', endDate);
  if (branchId !== 'all') revQuery = revQuery.eq('branch_id', branchId);

  const { data: revenues, error: revError } = await revQuery;
  if (revError) return errorResponse('DB_ERROR', revError.message, 500);

  let allocQuery = adminClient
    .from('expense_daily_allocations')
    .select('branch_id, allocation_date, allocated_paise, allocation_type, expense:expenses!inner(category_id, is_archived, expense_date, category:expense_categories(slug, name, is_cogs))')
    .eq('expense.is_archived', false);

  if (basis === 'accrual') {
    allocQuery = allocQuery.gte('allocation_date', startDate).lte('allocation_date', endDate);
  }
  if (branchId !== 'all') allocQuery = allocQuery.eq('branch_id', branchId);

  const { data: allocs, error: allocError } = await allocQuery;
  if (allocError) return errorResponse('DB_ERROR', allocError.message, 500);

  type Bucket = {
    period: string;
    netRevenuePaise: number;
    cogsPaise: number;
    employeeSalaryPaise: number;
    electricityBillPaise: number;
    customExpensesPaise: number;
    sharedOverheadPaise: number;
    totalExpensesPaise: number;
    netProfitLossPaise: number;
  };

  type BranchRow = {
    branchId: string;
    branchCode: string;
    branchName: string;
    netRevenuePaise: number;
    cogsPaise: number;
    operatingExpensesPaise: number;
    totalExpensesPaise: number;
    netProfitLossPaise: number;
    marginPct: number;
  };

  const branchTotals = new Map<string, BranchRow>();
  for (const br of branchesData ?? []) {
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

  const buckets = new Map<string, Bucket>();
  const ensure = (period: string): Bucket => {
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

  for (const r of revenues ?? []) {
    const b = ensure(getBucketKey(r.entry_date, timeframe, yearMode));
    const revAmt = Number(r.net_revenue_paise ?? 0);
    const cogsAmt = Number(r.cogs_paise ?? 0);
    b.netRevenuePaise += revAmt;
    b.cogsPaise += cogsAmt;
    const brRow = branchTotals.get(r.branch_id);
    if (brRow) {
      brRow.netRevenuePaise += revAmt;
      brRow.cogsPaise += cogsAmt;
    }
  }

  for (const a of allocs ?? []) {
    const exp = a.expense as unknown as {
      expense_date: string;
      category?: { slug?: string; is_cogs?: boolean } | null;
    } | null;
    const effectiveDate = basis === 'cash' ? (exp?.expense_date ?? a.allocation_date) : a.allocation_date;
    if (effectiveDate < startDate || effectiveDate > endDate) continue;

    const b = ensure(getBucketKey(effectiveDate, timeframe, yearMode));
    const amt = Number(a.allocated_paise ?? 0);
    const slug = exp?.category?.slug ?? '';
    const brRow = branchTotals.get(a.branch_id);

    if (exp?.category?.is_cogs) {
      b.cogsPaise += amt;
      if (brRow) brRow.cogsPaise += amt;
    } else {
      if (brRow) brRow.operatingExpensesPaise += amt;
      if (a.allocation_type === 'shared_overhead') {
        b.sharedOverheadPaise += amt;
      } else if (slug === 'employee-salary') {
        b.employeeSalaryPaise += amt;
      } else if (slug === 'electricity-bill') {
        b.electricityBillPaise += amt;
      } else {
        b.customExpensesPaise += amt;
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

  return jsonResponse({
    basis,
    timeframe,
    yearMode,
    branchId,
    startDate,
    endDate,
    branches: branchesData ?? [],
    rows,
    branchBreakdown,
    totals,
  });
});
