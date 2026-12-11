-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- RPC: public.create_order_batch_draft(...)
--
-- Purpose:
-- Creates one internal draft order batch representing one
-- customer visit.
--
-- Important:
-- - This does not create operational orders.
-- - This does not create order_items.
-- - This does not generate service order numbers.
-- - This does not generate QR codes.
-- - This does not calculate final pricing.
-- - This does not confirm the batch.
-- - This does not write to workflow queue tables.
-- =========================================================

create or replace function public.create_order_batch_draft(
  p_customer_id uuid,
  p_source_type text default 'walk_in',
  p_delivery_type text default 'customer_pickup',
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
  v_branch_id uuid;
  v_branch public.branches;
  v_customer public.customers;
  v_notes text;
  v_existing_batch public.order_batches;
  v_batch public.order_batches;
  v_lock_key text;
begin
  -- Auth is mandatory. The frontend must not pass employee_id.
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

  -- Branch resolution is intentionally branch-safe and simple:
  -- shopkeepers use their assigned branch; owner/admin also use their
  -- assigned branch in this first implementation. No arbitrary branch_id
  -- is accepted from the frontend.
  v_branch_id := v_employee.branch_id;

  if v_branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  select b.*
  into v_branch
  from public.branches b
  where b.id = v_branch_id
  limit 1;

  if not found then
    raise exception 'employee branch not found'
      using errcode = 'P0001';
  end if;

  if not v_branch.is_active then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;

  if p_source_type is null or p_source_type not in ('walk_in', 'home_pickup') then
    raise exception 'invalid source type'
      using errcode = '22023';
  end if;

  if p_delivery_type is null or p_delivery_type not in ('customer_pickup', 'home_delivery') then
    raise exception 'invalid delivery type'
      using errcode = '22023';
  end if;

  select c.*
  into v_customer
  from public.customers c
  where c.id = p_customer_id
  limit 1;

  if not found then
    raise exception 'customer not found'
      using errcode = 'P0001';
  end if;

  if not v_customer.is_active then
    raise exception 'inactive customer'
      using errcode = 'P0001';
  end if;

  v_notes := nullif(btrim(coalesce(p_notes, '')), '');

  -- Duplicate-draft protection:
  -- A repeated click or network retry for the same employee/customer/branch
  -- should not create multiple empty customer-visit batches. The advisory
  -- transaction lock serializes concurrent attempts for this narrow key.
  -- If a recent empty draft exists, return it idempotently. The two-minute
  -- window avoids blocking legitimate separate visits later.
  v_lock_key := v_employee.id::text || ':' || p_customer_id::text || ':' || v_branch_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  select ob.*
  into v_existing_batch
  from public.order_batches ob
  where ob.customer_id = p_customer_id
    and ob.branch_id = v_branch_id
    and ob.created_by_employee_id = v_employee.id
    and ob.status = 'draft'
    and ob.created_at >= now() - interval '2 minutes'
    and not exists (
      select 1
      from public.orders o
      where o.order_batch_id = ob.id
    )
  order by ob.created_at desc
  limit 1;

  if found then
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
    where ob.id = v_existing_batch.id;

    return;
  end if;

  -- The batch is an internal customer-visit container. Customer-visible
  -- service order numbers such as TN-DC0001 are generated later when
  -- independent operational orders are created.
  insert into public.order_batches (
    batch_number,
    customer_id,
    branch_id,
    created_by_employee_id,
    order_date,
    source_type,
    delivery_type,
    expected_delivery_at,
    expected_delivery_time,
    is_express,
    total_pieces,
    base_subtotal,
    express_charge_total,
    grand_total,
    notes,
    status,
    confirmed_at,
    cancelled_at
  )
  values (
    null,
    p_customer_id,
    v_branch_id,
    v_employee.id,
    (now() at time zone 'Asia/Kolkata')::date,
    p_source_type,
    p_delivery_type,
    p_expected_delivery_at,
    p_expected_delivery_time,
    coalesce(p_is_express, false),
    0,
    0,
    0,
    0,
    v_notes,
    'draft',
    null,
    null
  )
  returning * into v_batch;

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

revoke all on function public.create_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) from public;

revoke all on function public.create_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) from anon;

grant execute on function public.create_order_batch_draft(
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

-- Check that the function exists:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   pg_get_function_arguments(p.oid) as arguments
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'create_order_batch_draft';

-- Check execute privileges:
-- select
--   grantee,
--   privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public'
--   and routine_name = 'create_order_batch_draft'
-- order by grantee, privilege_type;

-- Check recent draft batches:
-- select
--   id,
--   customer_id,
--   branch_id,
--   created_by_employee_id,
--   status,
--   created_at
-- from public.order_batches
-- where status = 'draft'
--   and created_at >= now() - interval '2 minutes'
-- order by created_at desc;

-- Confirm no direct authenticated insert/update grants were added:
-- select
--   grantee,
--   privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and table_name = 'order_batches'
--   and grantee = 'authenticated'
-- order by privilege_type;
