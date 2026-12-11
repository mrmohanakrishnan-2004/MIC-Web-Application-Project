-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- RPC: public.remove_order_item(...)
--
-- Purpose:
-- Deletes one existing draft Shopkeeper cart item.
--
-- Important:
-- - Validates authenticated employee, branch, draft batch, and draft order.
-- - Deletes the operational order automatically when its final item is
--   removed.
-- - Recalculates totals from order_items/orders; never decrements totals
--   manually.
-- =========================================================

create or replace function public.remove_order_item(
  p_order_item_id uuid
)
returns table (
  batch_id uuid,
  order_id uuid,
  remaining_pieces integer,
  order_total numeric,
  batch_total numeric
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
  v_order public.orders;
  v_item public.order_items;
  v_remaining_pieces integer;
  v_order_base_subtotal numeric(12, 2);
  v_order_express_charge_total numeric(12, 2);
  v_order_final_total numeric(12, 2);
  v_batch_total_pieces integer;
  v_batch_base_subtotal numeric(12, 2);
  v_batch_express_charge_total numeric(12, 2);
  v_batch_grand_total numeric(12, 2);
  v_order_was_deleted boolean := false;
  v_lock_key text;
begin
  if p_order_item_id is null then
    raise exception 'order item id required'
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

  select oi.*
  into v_item
  from public.order_items oi
  where oi.id = p_order_item_id
  for update;

  if not found then
    raise exception 'order item not found'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_order
  from public.orders o
  where o.id = v_item.order_id
  for update;

  if not found then
    raise exception 'order not found'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id is null then
    raise exception 'order batch missing'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_order.order_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id
     or v_order.branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if v_employee.role = 'shopkeeper'
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied'
      using errcode = '42501';
  end if;

  if v_batch.status <> 'draft'
     or v_batch.confirmed_at is not null
     or v_batch.cancelled_at is not null then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  if v_order.status <> 'draft'
     or v_order.confirmed_at is not null
     or v_order.cancelled_at is not null then
    raise exception 'order is not editable'
      using errcode = 'P0001';
  end if;

  -- Match the cart RPC locking shape: serialize writes that touch this
  -- batch/service operational order, while row locks protect the specific
  -- item/order/batch records.
  v_lock_key := v_batch.id::text || ':' || v_order.service_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  delete from public.order_items oi
  where oi.id = v_item.id;

  select
    coalesce(sum(oi.quantity), 0)::integer,
    coalesce(sum(oi.base_line_total), 0)::numeric(12, 2),
    coalesce(sum(oi.express_charge_total), 0)::numeric(12, 2),
    coalesce(sum(oi.final_line_total), 0)::numeric(12, 2)
  into
    v_remaining_pieces,
    v_order_base_subtotal,
    v_order_express_charge_total,
    v_order_final_total
  from public.order_items oi
  where oi.order_id = v_order.id;

  if v_remaining_pieces = 0 then
    delete from public.orders o
    where o.id = v_order.id
      and o.status = 'draft'
      and o.confirmed_at is null
      and o.cancelled_at is null;

    v_order_was_deleted := true;
    v_order_final_total := 0;
  else
    update public.orders o
    set
      total_dress_count = v_remaining_pieces,
      base_subtotal = v_order_base_subtotal,
      express_charge_total = v_order_express_charge_total,
      final_total = v_order_final_total,
      subtotal = v_order_base_subtotal,
      total_amount = v_order_final_total,
      balance_amount = greatest(v_order_final_total - o.paid_amount, 0),
      updated_at = now()
    where o.id = v_order.id;
  end if;

  select
    coalesce(sum(o.total_dress_count), 0)::integer,
    coalesce(sum(o.base_subtotal), 0)::numeric(12, 2),
    coalesce(sum(o.express_charge_total), 0)::numeric(12, 2),
    coalesce(sum(o.final_total), 0)::numeric(12, 2)
  into
    v_batch_total_pieces,
    v_batch_base_subtotal,
    v_batch_express_charge_total,
    v_batch_grand_total
  from public.orders o
  where o.order_batch_id = v_batch.id;

  update public.order_batches ob
  set
    total_pieces = v_batch_total_pieces,
    base_subtotal = v_batch_base_subtotal,
    express_charge_total = v_batch_express_charge_total,
    grand_total = v_batch_grand_total,
    updated_at = now()
  where ob.id = v_batch.id;

  return query
  select
    v_batch.id,
    case when v_order_was_deleted then null::uuid else v_order.id end,
    v_remaining_pieces,
    v_order_final_total,
    v_batch_grand_total;
end;
$$;

comment on function public.remove_order_item(uuid) is
  'Deletes one draft Shopkeeper cart item, deletes an empty draft operational order, and recalculates order/batch totals.';

revoke all on function public.remove_order_item(uuid) from public;
revoke all on function public.remove_order_item(uuid) from anon;

grant execute on function public.remove_order_item(uuid) to authenticated;

-- =========================================================
-- Read-only validation examples
-- =========================================================

-- Function exists:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   pg_get_function_arguments(p.oid) as arguments,
--   pg_get_function_result(p.oid) as result_type
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'remove_order_item';

-- Execute privileges:
-- select
--   grantee,
--   privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public'
--   and routine_name = 'remove_order_item'
-- order by grantee, privilege_type;

-- SECURITY DEFINER check:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   p.prosecdef as is_security_definer
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'remove_order_item';

-- Inspect remaining cart rows for a batch after removal:
-- select
--   ob.id as batch_id,
--   ob.total_pieces,
--   ob.grand_total,
--   o.id as order_id,
--   o.order_number,
--   o.total_dress_count,
--   o.final_total,
--   oi.id as order_item_id,
--   oi.item_name,
--   oi.quantity,
--   oi.final_line_total
-- from public.order_batches ob
-- left join public.orders o on o.order_batch_id = ob.id
-- left join public.order_items oi on oi.order_id = o.id
-- where ob.id = '<BATCH_ID>'::uuid
-- order by o.created_at, oi.created_at;

-- =========================================================
-- Transactional test examples
-- Replace placeholder UUIDs before running. Keep inside rollback.
-- =========================================================

-- begin;
--
-- -- 1. Remove one item:
-- select * from public.remove_order_item(
--   '<ORDER_ITEM_ID>'::uuid
-- );
--
-- -- 2. Verify totals were recalculated from remaining rows:
-- select
--   o.id,
--   o.total_dress_count,
--   o.base_subtotal,
--   o.express_charge_total,
--   o.final_total
-- from public.orders o
-- where o.id = '<ORDER_ID>'::uuid;
--
-- select
--   ob.id,
--   ob.total_pieces,
--   ob.base_subtotal,
--   ob.express_charge_total,
--   ob.grand_total
-- from public.order_batches ob
-- where ob.id = '<BATCH_ID>'::uuid;
--
-- -- 3. Verify no zero-item service order remains:
-- select
--   o.id,
--   o.order_number,
--   o.service_name_snapshot,
--   count(oi.id) as item_count
-- from public.orders o
-- left join public.order_items oi on oi.order_id = o.id
-- where o.order_batch_id = '<BATCH_ID>'::uuid
-- group by o.id, o.order_number, o.service_name_snapshot
-- having count(oi.id) = 0;
--
-- rollback;

-- =========================================================
-- Rollback
-- =========================================================

-- revoke all on function public.remove_order_item(uuid) from public;
-- revoke all on function public.remove_order_item(uuid) from anon;
-- revoke all on function public.remove_order_item(uuid) from authenticated;
--
-- drop function if exists public.remove_order_item(uuid);
