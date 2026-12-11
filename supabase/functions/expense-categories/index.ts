import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders, errorResponse, jsonResponse, requireActiveEmployee, requireOwner, writeFinancialAuditLog } from '../_shared/owner-auth.ts';

function toSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (req.method === 'GET') {
    const auth = await requireActiveEmployee(req);
    if (auth instanceof Response) return auth;
    const { adminClient } = auth;

    const { data, error } = await adminClient
      .from('expense_categories')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) return errorResponse('DB_ERROR', error.message, 500);
    return jsonResponse({ categories: data ?? [] });
  }

  const auth = await requireOwner(req);
  if (auth instanceof Response) return auth;
  const { adminClient, ownerEmployee } = auth;

  if (req.method === 'POST') {
    const body = await req.json();
    const name = String(body.name ?? '').trim();
    if (!name) return errorResponse('INVALID_INPUT', 'Category name is required.', 400);

    const payload = {
      parent_id: body.parent_id ?? null,
      name,
      slug: body.slug ? toSlug(String(body.slug)) : `${toSlug(name)}-${Date.now().toString(36)}`,
      is_system_default: false,
      default_gst_rate_bps: Number(body.default_gst_rate_bps ?? 0),
      itc_eligible: Boolean(body.itc_eligible ?? false),
      prorate_daily: Boolean(body.prorate_daily ?? false),
      is_cogs: Boolean(body.is_cogs ?? false),
      sort_order: Number(body.sort_order ?? 100),
      created_by: ownerEmployee.id,
    };

    const { data, error } = await adminClient
      .from('expense_categories')
      .insert(payload)
      .select('*')
      .single();

    if (error) return errorResponse('DB_ERROR', error.message, 400);
    await writeFinancialAuditLog(adminClient, ownerEmployee, {
      action: 'create_expense_category',
      entityType: 'expense_category',
      entityId: data.id,
      afterState: data,
    });
    return jsonResponse({ category: data }, 201);
  }

  if (req.method === 'PATCH') {
    const body = await req.json();
    const id = String(body.id ?? '').trim();
    if (!id) return errorResponse('INVALID_INPUT', 'Category id is required.', 400);

    const { data: before } = await adminClient
      .from('expense_categories')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!before) return errorResponse('NOT_FOUND', 'Expense category not found.', 404);

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.parent_id !== undefined) updates.parent_id = body.parent_id;
    if (body.default_gst_rate_bps !== undefined) updates.default_gst_rate_bps = Number(body.default_gst_rate_bps);
    if (body.itc_eligible !== undefined) updates.itc_eligible = Boolean(body.itc_eligible);
    if (body.prorate_daily !== undefined) updates.prorate_daily = Boolean(body.prorate_daily);
    if (body.is_cogs !== undefined) updates.is_cogs = Boolean(body.is_cogs);
    if (body.is_archived !== undefined) {
      if (before.is_system_default && Boolean(body.is_archived)) {
        return errorResponse('INVALID_INPUT', 'System default categories cannot be archived.', 400);
      }
      updates.is_archived = Boolean(body.is_archived);
    }

    const { data, error } = await adminClient
      .from('expense_categories')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (error) return errorResponse('DB_ERROR', error.message, 400);
    await writeFinancialAuditLog(adminClient, ownerEmployee, {
      action: 'update_expense_category',
      entityType: 'expense_category',
      entityId: id,
      beforeState: before,
      afterState: data,
    });
    return jsonResponse({ category: data });
  }

  return errorResponse('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
});
