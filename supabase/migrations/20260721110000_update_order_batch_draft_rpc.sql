-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- RPC: public.update_order_batch_draft(...)
--
-- Purpose:
-- Updates editable customer-visit details on an existing
-- order batch while it remains in draft status.
--
-- Important:
-- - This does not create operational orders.
-- - This does not create order_items.
-- - This does not update totals or pricing.
-- - This does not confirm or cancel the batch.
-- - This does not write to workflow queue tables.
-- =========================================================

create or replace function public.update_order_batch_draft(
  p_batch_id uuid,
  p_source_type text,
  p_delivery_type text,
  p_expected_delivery_at timestamptz default null,
  p_expected_delivery_time time default null,
  p_is_express boolean default false,
  p_notes text default null
)
returns table (
  id uuid,
  batch_number text,
  customer_id uuid,
  branch_id uuid,
  created_by_employee_id uuid,
  order_date date,
  source_type text,
  delivery_type text,
  expected_delivery_at timestamptz,
  expected_delivery_time time,
  is_express boolean,
  total_pieces integer,
  base_subtotal numeric,
  express_charge_total numeric,
  grand_total numeric,
  notes text,
  status text,
  created_at timestamptz,
  updated_at timestamptz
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
  v_notes text;
begin
  if p_batch_id is null then
    raise exception 'batch id required'
      using errcode = '22023';
  end if;

  if p_source_type is null or p_source_type not in ('walk_in', 'home_pickup') then
    raise exception 'invalid source type'
      using errcode = '22023';
  end if;

  if p_delivery_type is null or p_delivery_type not in ('customer_pickup', 'home_delivery') then
    raise exception 'invalid delivery type'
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

  -- Lock the batch before access/status checks so concurrent edits are
  -- serialized and the function remains atomic.
  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  -- Owner/admin remain branch-restricted in this first implementation.
  -- No branch_id is accepted from the frontend.
  if v_batch.branch_id <> v_employee.branch_id then
    raise exception 'batch branch access denied'
      using errcode = '42501';
  end if;

  -- Shopkeepers may update only their own draft batches. Owner/admin may
  -- update any draft batch inside their assigned branch.
  if v_employee.role = 'shopkeeper'
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied'
      using errcode = '42501';
  end if;

  -- Only draft batches are editable. Any other status, confirmed_at, or
  -- cancelled_at means the visit has moved beyond draft editing.
  if v_batch.status <> 'draft'
     or v_batch.confirmed_at is not null
     or v_batch.cancelled_at is not null then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  v_notes := nullif(btrim(coalesce(p_notes, '')), '');

  -- Visit-level draft editing only. Totals, customer, branch, status,
  -- order items, and operational workflow records are intentionally not
  -- touched here.
  update public.order_batches ob
  set
    source_type = p_source_type,
    delivery_type = p_delivery_type,
    expected_delivery_at = p_expected_delivery_at,
    expected_delivery_time = p_expected_delivery_time,
    is_express = coalesce(p_is_express, false),
    notes = v_notes,
    updated_at = now()
  where ob.id = v_batch.id
  returning ob.* into v_batch;

  return query
  select
    ob.id,
    ob.batch_number,
    ob.customer_id,
    ob.branch_id,
    ob.created_by_employee_id,
    ob.order_date,
    ob.source_type,
    ob.delivery_type,
    ob.expected_delivery_at,
    ob.expected_delivery_time,
    ob.is_express,
    ob.total_pieces,
    ob.base_subtotal,
    ob.express_charge_total,
    ob.grand_total,
    ob.notes,
    ob.status,
    ob.created_at,
    ob.updated_at
  from public.order_batches ob
  where ob.id = v_batch.id;
end;
$$;

revoke all on function public.update_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) from public;

revoke all on function public.update_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) from anon;

grant execute on function public.update_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) to authenticated;

-- =========================================================
-- Read-only validation examples
-- =========================================================

-- 1. Check that the function exists:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   pg_get_function_arguments(p.oid) as arguments
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'update_order_batch_draft';

-- 2. Check execute privileges:
-- select
--   grantee,
--   privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public'
--   and routine_name = 'update_order_batch_draft'
-- order by grantee, privilege_type;

-- 3. Check that the function is SECURITY DEFINER:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   p.prosecdef as is_security_definer
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'update_order_batch_draft';

-- 4. Inspect a recently updated draft batch:
-- select
--   id,
--   customer_id,
--   branch_id,
--   created_by_employee_id,
--   source_type,
--   delivery_type,
--   is_express,
--   notes,
--   status,
--   updated_at
-- from public.order_batches
-- where status = 'draft'
-- order by updated_at desc
-- limit 10;

-- 5. Confirm authenticated users did not receive direct UPDATE grants:
-- select
--   grantee,
--   privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and table_name = 'order_batches'
--   and grantee = 'authenticated'
--   and privilege_type = 'UPDATE';
