import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders, errorResponse, jsonResponse, requireActiveEmployee, requireOwner, writeFinancialAuditLog } from '../_shared/owner-auth.ts';

function splitPaiseExact(totalPaise: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);
  if (sumWeights <= 0) {
    const base = Math.floor(totalPaise / weights.length);
    const rem = totalPaise - base * weights.length;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }
  const raw = weights.map((w) => Math.floor((totalPaise * w) / sumWeights));
  let rem = totalPaise - raw.reduce((a, b) => a + b, 0);
  let i = 0;
  while (rem > 0) {
    raw[i % raw.length] += 1;
    rem -= 1;
    i += 1;
  }
  return raw;
}

function enumerateDays(startIso: string, endIso: string): string[] {
  const days: string[] = [];
  const cur = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  while (cur <= end) {
    days.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

async function resolveCategoryId(
  adminClient: ReturnType<typeof import('npm:@supabase/supabase-js@2').createClient>,
  employeeId: string,
  categoryIdInput?: unknown,
  categoryNameInput?: unknown,
): Promise<string> {
  const categoryId = categoryIdInput ? String(categoryIdInput).trim() : '';
  if (categoryId) return categoryId;

  const categoryName = categoryNameInput ? String(categoryNameInput).trim() : '';
  if (!categoryName) return '';

  const slugMap: Record<string, string> = {
    'employee salary': 'employee-salary',
    'eb bill': 'electricity-bill',
    'shop rent': 'shop-rent',
    'advance': 'advance',
    'roll polishing': 'roll-polishing',
    'saree pre-pleating': 'saree-pre-pleating',
    'chemicals': 'chemicals',
    'others': 'other-expenses',
  };
  const targetSlug =
    slugMap[categoryName.toLowerCase()] ??
    (categoryName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other-expenses');

  const { data: existingCat } = await adminClient
    .from('expense_categories')
    .select('id')
    .eq('slug', targetSlug)
    .maybeSingle();

  if (existingCat?.id) return existingCat.id;

  const { data: createdCat } = await adminClient
    .from('expense_categories')
    .insert({
      name: categoryName,
      slug: targetSlug,
      is_system_default: false,
      default_gst_rate_bps: 0,
      itc_eligible: false,
      prorate_daily: false,
      is_cogs: false,
      sort_order: 40,
      created_by: employeeId,
    })
    .select('id')
    .single();

  return createdCat?.id ?? '';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (req.method === 'GET') {
    const auth = await requireActiveEmployee(req);
    if (auth instanceof Response) return auth;
    const { adminClient, ownerEmployee } = auth;

    const url = new URL(req.url);
    const branchId = url.searchParams.get('branchId');
    const includeArchived = url.searchParams.get('includeArchived') === 'true';
    const isOwner = ownerEmployee.role === 'owner';
    const isHq = isOwner || ownerEmployee.role === 'admin' || ownerEmployee.role === 'operations_manager';

    let query = adminClient
      .from('expenses')
      .select('*, category:expense_categories(id, name, slug, is_cogs)')
      .order('expense_date', { ascending: false });

    if (!includeArchived) {
      query = query.eq('is_archived', false);
    }

    if (!isOwner) {
      query = query.eq('is_shared_overhead', false);
    }

    if (isHq) {
      if (branchId && branchId !== 'all') {
        query = isOwner
          ? query.or(`branch_id.eq.${branchId},is_shared_overhead.eq.true`)
          : query.eq('branch_id', branchId);
      }
    } else if (ownerEmployee.branch_id) {
      query = query.or(`branch_id.eq.${ownerEmployee.branch_id},created_by.eq.${ownerEmployee.id}`);
    } else {
      query = query.eq('created_by', ownerEmployee.id);
    }

    const { data, error } = await query;
    if (error) return errorResponse('DB_ERROR', error.message, 500);
    return jsonResponse({ expenses: data ?? [] });
  }

  if (req.method === 'POST') {
    const auth = await requireActiveEmployee(req);
    if (auth instanceof Response) return auth;
    const { adminClient, ownerEmployee } = auth;

    const body = await req.json();
    const isOwner = ownerEmployee.role === 'owner';
    const isHq = isOwner || ownerEmployee.role === 'admin' || ownerEmployee.role === 'operations_manager';

    const baseAmountPaise = Math.round(Number(body.base_amount_paise ?? 0));
    const gstRateBps = Math.round(Number(body.gst_rate_bps ?? 0));
    const itcEligible = Boolean(body.itc_eligible ?? false);
    const gstAmountPaise = Math.round((baseAmountPaise * gstRateBps) / 10000);
    const totalAmountPaise = baseAmountPaise + gstAmountPaise;
    const netExpensePaise = itcEligible ? baseAmountPaise : totalAmountPaise;

    const expenseDate = String(body.expense_date ?? '').slice(0, 10);
    const periodStart = String(body.period_start ?? expenseDate).slice(0, 10);
    const periodEnd = String(body.period_end ?? expenseDate).slice(0, 10);
    const prorateDaily = Boolean(body.prorate_daily ?? false);
    const isSharedOverhead = isOwner ? Boolean(body.is_shared_overhead ?? false) : false;
    const allocationMethod = isSharedOverhead
      ? String(body.allocation_method ?? 'equal')
      : 'direct';
    const targetBranchId = isSharedOverhead
      ? null
      : (isHq ? (body.branch_id || ownerEmployee.branch_id) : (ownerEmployee.branch_id || body.branch_id));

    const categoryId = await resolveCategoryId(
      adminClient,
      ownerEmployee.id,
      body.category_id,
      body.category_name,
    );

    const { data: expense, error } = await adminClient
      .from('expenses')
      .insert({
        branch_id: targetBranchId,
        category_id: categoryId,
        title: String(body.title ?? '').trim(),
        vendor_name: body.vendor_name ? String(body.vendor_name).trim() : null,
        expense_date: expenseDate,
        period_start: periodStart,
        period_end: periodEnd,
        base_amount_paise: baseAmountPaise,
        gst_rate_bps: gstRateBps,
        gst_amount_paise: gstAmountPaise,
        itc_eligible: itcEligible,
        total_amount_paise: totalAmountPaise,
        net_expense_paise: netExpensePaise,
        prorate_daily: prorateDaily,
        is_shared_overhead: isSharedOverhead,
        allocation_method: allocationMethod,
        notes: body.notes ?? null,
        created_by: ownerEmployee.id,
      })
      .select('*')
      .single();

    if (error || !expense) return errorResponse('DB_ERROR', error?.message ?? 'Failed to save expense', 400);

    // Build exact-paise daily & branch allocations
    const dates = prorateDaily ? enumerateDays(periodStart, periodEnd) : [expenseDate];
    const dayShares = splitPaiseExact(netExpensePaise, dates.map(() => 1));

    let targetBranches: Array<{ id: string; weight: number }> = [];
    if (isSharedOverhead) {
      const { data: branches } = await adminClient
        .from('branches')
        .select('id, overhead_weight')
        .eq('is_active', true)
        .order('branch_code', { ascending: true });
      targetBranches = (branches ?? []).map((b) => ({
        id: b.id,
        weight: allocationMethod === 'custom_weight' ? Number(b.overhead_weight ?? 1) : 1,
      }));
    } else if (expense.branch_id) {
      targetBranches = [{ id: expense.branch_id, weight: 1 }];
    }

    const allocations: Array<{
      expense_id: string;
      branch_id: string;
      allocation_date: string;
      allocated_paise: number;
      allocation_type: 'direct' | 'shared_overhead';
    }> = [];

    dates.forEach((d, dIdx) => {
      const branchShares = splitPaiseExact(
        dayShares[dIdx],
        targetBranches.map((b) => b.weight),
      );
      targetBranches.forEach((b, bIdx) => {
        allocations.push({
          expense_id: expense.id,
          branch_id: b.id,
          allocation_date: d,
          allocated_paise: branchShares[bIdx],
          allocation_type: isSharedOverhead ? 'shared_overhead' : 'direct',
        });
      });
    });

    if (allocations.length > 0) {
      await adminClient.from('expense_daily_allocations').insert(allocations);
    }

    await writeFinancialAuditLog(adminClient, ownerEmployee, {
      action: 'create_expense',
      entityType: 'expense',
      entityId: expense.id,
      afterState: expense,
    });

    return jsonResponse({ expense, allocationsCount: allocations.length }, 201);
  }

  if (req.method === 'PATCH') {
    const auth = await requireActiveEmployee(req);
    if (auth instanceof Response) return auth;
    const { adminClient, ownerEmployee } = auth;
    const isOwner = ownerEmployee.role === 'owner';
    const isHq = isOwner || ownerEmployee.role === 'admin' || ownerEmployee.role === 'operations_manager';

    const body = await req.json();
    const id = String(body.id ?? '').trim();
    if (!id) return errorResponse('INVALID_INPUT', 'Expense id is required.', 400);

    const { data: before } = await adminClient.from('expenses').select('*').eq('id', id).maybeSingle();
    if (!before) return errorResponse('NOT_FOUND', 'Expense not found.', 404);

    if (!isOwner && before.is_shared_overhead) {
      return errorResponse('FORBIDDEN', 'Only Owner can modify shared overhead expenses.', 403);
    }
    if (!isHq && before.branch_id !== ownerEmployee.branch_id && before.created_by !== ownerEmployee.id) {
      return errorResponse('FORBIDDEN', 'You can only modify expenses for your branch.', 403);
    }

    const updates: Record<string, unknown> = {};
    if (body.is_archived !== undefined) updates.is_archived = Boolean(body.is_archived);
    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.vendor_name !== undefined) updates.vendor_name = body.vendor_name ? String(body.vendor_name).trim() : null;
    if (body.expense_date !== undefined) {
      const expDate = String(body.expense_date).slice(0, 10);
      updates.expense_date = expDate;
      updates.period_start = String(body.period_start ?? expDate).slice(0, 10);
      updates.period_end = String(body.period_end ?? expDate).slice(0, 10);
    }
    if (body.base_amount_paise !== undefined) {
      const basePaise = Math.round(Number(body.base_amount_paise ?? 0));
      updates.base_amount_paise = basePaise;
      updates.gst_amount_paise = 0;
      updates.total_amount_paise = basePaise;
      updates.net_expense_paise = basePaise;
    }
    if (body.branch_id !== undefined && isHq && !before.is_shared_overhead) {
      updates.branch_id = body.branch_id;
    }
    if (body.category_id !== undefined || body.category_name !== undefined) {
      const resolvedCatId = await resolveCategoryId(
        adminClient,
        ownerEmployee.id,
        body.category_id,
        body.category_name,
      );
      if (resolvedCatId) updates.category_id = resolvedCatId;
    }
    if (body.notes !== undefined) updates.notes = body.notes;

    const { data, error } = await adminClient
      .from('expenses')
      .update(updates)
      .eq('id', id)
      .select('*, category:expense_categories(id, name, slug, is_cogs)')
      .single();
    if (error) return errorResponse('DB_ERROR', error.message, 400);

    await writeFinancialAuditLog(adminClient, ownerEmployee, {
      action: 'update_expense',
      entityType: 'expense',
      entityId: id,
      beforeState: before,
      afterState: data,
    });
    return jsonResponse({ expense: data });
  }

  return errorResponse('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
});
