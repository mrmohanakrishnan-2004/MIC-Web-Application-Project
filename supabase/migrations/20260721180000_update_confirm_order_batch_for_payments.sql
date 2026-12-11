-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Payment Module
--
-- Migration: update confirm_order_batch() for payment summaries
--
-- Purpose:
-- Extends the existing public.confirm_order_batch(uuid) RPC so newly
-- confirmed batches initialize payment summary fields.
--
-- Important:
-- - Does not create payment recording RPCs.
-- - Does not change frontend, QR, garment-tag, numbering, or cart logic.
-- - Preserves the existing function signature, return type, authorization,
--   row locking, idempotency behavior, calculations, SECURITY DEFINER, and
--   search_path.
-- - Already-confirmed batches return from the idempotency branch before the
--   final batch update, so existing payment fields are not reset.
-- =========================================================

create or replace function public.confirm_order_batch(
  p_order_batch_id uuid
)
returns table (
  batch_id uuid,
  batch_status text,
  confirmed_at timestamptz,
  customer_id uuid,
  branch_id uuid,
  total_operational_orders integer,
  total_pieces integer,
  base_subtotal numeric,
  express_charge_total numeric,
  grand_total numeric,
  child_orders jsonb
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_branch public.branches;
  v_batch public.order_batches;
  v_confirmation_timestamp timestamptz;
  v_total_operational_orders integer;
  v_total_pieces integer;
  v_base_subtotal numeric(12, 2);
  v_express_charge_total numeric(12, 2);
  v_grand_total numeric(12, 2);
  v_child_orders jsonb;
  v_invalid_order public.orders;
  v_invalid_item public.order_items;
  v_invalid_service_id uuid;
  v_invalid_customer_id uuid;
  v_invalid_branch_id uuid;
begin
  if p_order_batch_id is null then
    raise exception 'order batch id required'
      using errcode = '22023';
  end if;

  v_auth_user_id := auth.uid();

  if v_auth_user_id is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
  limit 1;

  if not found then
    raise exception 'employee profile not found'
      using errcode = 'P0001';
  end if;

  if not v_employee.is_active then
    raise exception 'inactive employee'
      using errcode = 'P0001';
  end if;

  if v_employee.role not in ('shopkeeper', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  select b.*
  into v_branch
  from public.branches b
  where b.id = v_employee.branch_id
  limit 1;

  if not found then
    raise exception 'employee branch not found'
      using errcode = 'P0001';
  end if;

  if not v_branch.is_active then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;

  -- Batch-level transaction lock: prevents concurrent edits/confirmation
  -- for the same customer visit while the function recalculates totals.
  perform pg_advisory_xact_lock(hashtextextended(p_order_batch_id::text, 0));

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_order_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.cancelled_at is not null
     or v_batch.status = 'cancelled' then
    raise exception 'batch is cancelled'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id then
    raise exception 'batch branch access denied'
      using errcode = '42501';
  end if;

  if v_employee.role = 'shopkeeper'
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.customers c
    where c.id = v_batch.customer_id
  ) then
    raise exception 'customer not found'
      using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.branches b
    where b.id = v_batch.branch_id
      and b.is_active = true
  ) then
    raise exception 'batch branch not found'
      using errcode = 'P0001';
  end if;

  -- Idempotency: if already confirmed, preserve timestamps and return the
  -- existing confirmed summary without changing data.
  if v_batch.status = 'confirmed'
     and v_batch.confirmed_at is not null then
    select
      count(*)::integer,
      coalesce(sum(o.total_dress_count), 0)::integer,
      coalesce(sum(o.base_subtotal), 0)::numeric(12, 2),
      coalesce(sum(o.express_charge_total), 0)::numeric(12, 2),
      coalesce(sum(o.final_total), 0)::numeric(12, 2),
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'order_id', o.id,
            'order_number', o.order_number,
            'service_id', o.service_id,
            'service_code', o.service_code_snapshot,
            'service_name', o.service_name_snapshot,
            'is_express', o.is_express,
            'total_pieces', o.total_dress_count,
            'base_subtotal', o.base_subtotal,
            'express_charge_total', o.express_charge_total,
            'final_total', o.final_total,
            'current_stage', o.current_stage,
            'status', o.status
          )
          order by o.created_at, o.order_number
        ),
        '[]'::jsonb
      )
    into
      v_total_operational_orders,
      v_total_pieces,
      v_base_subtotal,
      v_express_charge_total,
      v_grand_total,
      v_child_orders
    from public.orders o
    where o.order_batch_id = v_batch.id;

    return query
    select
      v_batch.id,
      v_batch.status,
      v_batch.confirmed_at,
      v_batch.customer_id,
      v_batch.branch_id,
      v_total_operational_orders,
      v_total_pieces,
      v_base_subtotal,
      v_express_charge_total,
      v_grand_total,
      v_child_orders;
    return;
  end if;

  if v_batch.status <> 'draft' then
    raise exception 'batch is not confirmable'
      using errcode = 'P0001';
  end if;

  -- Lock all child operational orders before cleanup/validation.
  perform 1
  from public.orders o
  where o.order_batch_id = v_batch.id
  order by o.created_at, o.id
  for update;

  -- Remove zero-item draft service orders so the confirmed cart can never
  -- contain service sections such as "Dry Cleaning (0) ₹0".
  delete from public.orders o
  where o.order_batch_id = v_batch.id
    and o.status = 'draft'
    and o.confirmed_at is null
    and o.cancelled_at is null
    and not exists (
      select 1
      from public.order_items oi
      where oi.order_id = o.id
    );

  select o.*
  into v_invalid_order
  from public.orders o
  where o.order_batch_id = v_batch.id
    and (
      o.cancelled_at is not null
      or o.status = 'cancelled'
      or o.status <> 'draft'
      or o.confirmed_at is not null
    )
  order by o.created_at, o.id
  limit 1;

  if found then
    raise exception 'operational order is not confirmable'
      using errcode = 'P0001';
  end if;

  select count(*)::integer
  into v_total_operational_orders
  from public.orders o
  where o.order_batch_id = v_batch.id;

  if v_total_operational_orders = 0 then
    raise exception 'batch has no operational orders'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_invalid_order
  from public.orders o
  where o.order_batch_id = v_batch.id
    and not exists (
      select 1
      from public.order_items oi
      where oi.order_id = o.id
    )
  order by o.created_at, o.id
  limit 1;

  if found then
    raise exception 'operational order has no items'
      using errcode = 'P0001';
  end if;

  select o.customer_id
  into v_invalid_customer_id
  from public.orders o
  left join public.customers c on c.id = o.customer_id
  where o.order_batch_id = v_batch.id
    and c.id is null
  limit 1;

  if found then
    raise exception 'order customer not found'
      using errcode = 'P0001';
  end if;

  select o.branch_id
  into v_invalid_branch_id
  from public.orders o
  left join public.branches b on b.id = o.branch_id and b.is_active = true
  where o.order_batch_id = v_batch.id
    and b.id is null
  limit 1;

  if found then
    raise exception 'order branch not found'
      using errcode = 'P0001';
  end if;

  select o.service_id
  into v_invalid_service_id
  from public.orders o
  left join public.services s on s.id = o.service_id and s.is_active = true
  where o.order_batch_id = v_batch.id
    and (o.service_id is null or s.id is null)
  limit 1;

  if found then
    raise exception 'order service not found'
      using errcode = 'P0001';
  end if;

  select oi.*
  into v_invalid_item
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  left join public.services s on s.id = oi.service_id and s.is_active = true
  left join public.garment_items gi on gi.id = oi.garment_item_id and gi.is_active = true
  where o.order_batch_id = v_batch.id
    and (
      oi.quantity <= 0
      or oi.final_unit_price < 0
      or oi.final_line_total < 0
      or oi.base_unit_price is null
      or oi.express_charge_unit is null
      or oi.system_calculated_unit_price is null
      or oi.final_unit_price is null
      or oi.base_line_total is null
      or oi.express_charge_total is null
      or oi.final_line_total is null
      or oi.price_source not in ('catalogue', 'manual_override', 'custom')
      or (
        oi.price_source = 'manual_override'
        and nullif(btrim(coalesce(oi.price_override_reason, '')), '') is null
      )
      or (
        oi.price_source = 'custom'
        and (
          oi.is_custom_item is not true
          or nullif(btrim(coalesce(oi.item_name, '')), '') is null
        )
      )
      or (
        oi.price_source <> 'custom'
        and (
          oi.is_custom_item is not false
          or oi.garment_item_id is null
          or gi.id is null
        )
      )
      or oi.service_id is null
      or s.id is null
      or oi.service_id <> o.service_id
    )
  order by oi.created_at, oi.id
  limit 1;

  if found then
    raise exception 'invalid order item'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(oi.quantity), 0)::integer
  into v_total_pieces
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.order_batch_id = v_batch.id;

  if v_total_pieces <= 0 then
    raise exception 'batch total quantity is zero'
      using errcode = 'P0001';
  end if;

  -- Recalculate each child operational order from its item rows.
  with order_totals as (
    select
      o.id as order_id,
      coalesce(sum(oi.quantity), 0)::integer as total_pieces,
      coalesce(sum(oi.stain_count), 0)::integer as total_stains,
      coalesce(sum(oi.base_line_total), 0)::numeric(12, 2) as base_subtotal,
      coalesce(sum(oi.express_charge_total), 0)::numeric(12, 2) as express_charge_total,
      coalesce(sum(oi.final_line_total), 0)::numeric(12, 2) as final_total
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    where o.order_batch_id = v_batch.id
    group by o.id
  )
  update public.orders o
  set
    total_dress_count = ot.total_pieces,
    stain_count = ot.total_stains,
    base_subtotal = ot.base_subtotal,
    express_charge_total = ot.express_charge_total,
    final_total = ot.final_total,
    subtotal = ot.base_subtotal,
    total_amount = ot.final_total,
    balance_amount = greatest(ot.final_total - o.paid_amount, 0),
    updated_at = now()
  from order_totals ot
  where o.id = ot.order_id;

  select
    count(*)::integer,
    coalesce(sum(o.total_dress_count), 0)::integer,
    coalesce(sum(o.base_subtotal), 0)::numeric(12, 2),
    coalesce(sum(o.express_charge_total), 0)::numeric(12, 2),
    coalesce(sum(o.final_total), 0)::numeric(12, 2)
  into
    v_total_operational_orders,
    v_total_pieces,
    v_base_subtotal,
    v_express_charge_total,
    v_grand_total
  from public.orders o
  where o.order_batch_id = v_batch.id;

  v_confirmation_timestamp := now();

  update public.orders o
  set
    status = 'confirmed',
    confirmed_at = v_confirmation_timestamp,
    updated_at = v_confirmation_timestamp
  where o.order_batch_id = v_batch.id
    and o.status = 'draft'
    and o.confirmed_at is null
    and o.cancelled_at is null;

  update public.order_batches ob
  set
    status = 'confirmed',
    confirmed_at = v_confirmation_timestamp,
    total_pieces = v_total_pieces,
    base_subtotal = v_base_subtotal,
    express_charge_total = v_express_charge_total,
    grand_total = v_grand_total,
    total_paid = 0,
    balance_amount = greatest(v_grand_total, 0),
    payment_status = case
      when greatest(v_grand_total, 0) = 0 then 'paid'
      else 'unpaid'
    end,
    updated_at = v_confirmation_timestamp
  where ob.id = v_batch.id
  returning * into v_batch;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'order_id', o.id,
        'order_number', o.order_number,
        'service_id', o.service_id,
        'service_code', o.service_code_snapshot,
        'service_name', o.service_name_snapshot,
        'is_express', o.is_express,
        'total_pieces', o.total_dress_count,
        'base_subtotal', o.base_subtotal,
        'express_charge_total', o.express_charge_total,
        'final_total', o.final_total,
        'current_stage', o.current_stage,
        'status', o.status
      )
      order by o.created_at, o.order_number
    ),
    '[]'::jsonb
  )
  into v_child_orders
  from public.orders o
  where o.order_batch_id = v_batch.id;

  return query
  select
    v_batch.id,
    v_batch.status,
    v_batch.confirmed_at,
    v_batch.customer_id,
    v_batch.branch_id,
    v_total_operational_orders,
    v_total_pieces,
    v_base_subtotal,
    v_express_charge_total,
    v_grand_total,
    v_child_orders;
end;
$$;

comment on function public.confirm_order_batch(uuid) is
  'Confirms one draft Shopkeeper order batch after deleting zero-item draft service orders, validating child orders/items, recalculating totals, initializing payment summary fields, and returning a confirmed child-order summary.';

revoke all on function public.confirm_order_batch(uuid) from public;
revoke all on function public.confirm_order_batch(uuid) from anon;

grant execute on function public.confirm_order_batch(uuid) to authenticated;

-- =========================================================
-- Rollback
-- =========================================================

-- To roll back, replace public.confirm_order_batch(uuid) with the previous
-- reviewed function definition from:
-- supabase/migrations/20260721160000_confirm_order_batch_rpc.sql
