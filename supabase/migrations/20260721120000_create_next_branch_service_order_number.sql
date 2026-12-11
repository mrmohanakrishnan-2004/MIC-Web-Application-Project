-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- Function:
-- public.next_branch_service_order_number(p_branch_id uuid, p_service_id uuid)
--
-- Purpose:
-- Generates a transaction-safe service-specific operational
-- order number for Option B orders.
--
-- Format:
-- <branch order_prefix>-<service service_code><5-digit sequence>
--
-- Example only:
-- MIC1-IR00001
--
-- Notes:
-- - Reuses public.branches.order_prefix.
-- - Reuses public.services.service_code.
-- - Reuses public.branch_service_order_counters.
-- - Does not modify public.next_branch_order_number().
-- - Does not create tables, triggers, views, or RPC workflow records.
-- =========================================================

create or replace function public.next_branch_service_order_number(
  p_branch_id uuid,
  p_service_id uuid
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_branch_prefix text;
  v_service_code text;
  v_sequence bigint;
begin
  if p_branch_id is null then
    raise exception 'branch id required'
      using errcode = '22023';
  end if;

  if p_service_id is null then
    raise exception 'service id required'
      using errcode = '22023';
  end if;

  select btrim(b.order_prefix)
  into v_branch_prefix
  from public.branches b
  where b.id = p_branch_id
    and b.is_active = true;

  if not found then
    raise exception 'active branch not found'
      using errcode = 'P0001';
  end if;

  if v_branch_prefix is null or v_branch_prefix = '' then
    raise exception 'order prefix is not configured for branch %', p_branch_id
      using errcode = 'P0001';
  end if;

  select upper(btrim(s.service_code))
  into v_service_code
  from public.services s
  where s.id = p_service_id
    and s.is_active = true;

  if not found then
    raise exception 'active service not found'
      using errcode = 'P0001';
  end if;

  if v_service_code is null or v_service_code = '' then
    raise exception 'service code is not configured for service %', p_service_id
      using errcode = 'P0001';
  end if;

  -- Transaction-safe counter:
  -- The primary key on (branch_id, service_id) ensures one counter row
  -- per branch/service pair. The INSERT ... ON CONFLICT DO UPDATE
  -- atomically locks and increments only that pair, preventing duplicate
  -- numbers under concurrent calls while allowing other branch/service
  -- counters to advance independently.
  insert into public.branch_service_order_counters (
    branch_id,
    service_id,
    next_sequence
  )
  values (
    p_branch_id,
    p_service_id,
    2
  )
  on conflict (branch_id, service_id)
  do update
    set next_sequence = public.branch_service_order_counters.next_sequence + 1,
        updated_at = now()
  returning next_sequence - 1
  into v_sequence;

  return v_branch_prefix || '-' || v_service_code || lpad(v_sequence::text, 5, '0');
end;
$$;

revoke all on function public.next_branch_service_order_number(uuid, uuid) from public;
revoke all on function public.next_branch_service_order_number(uuid, uuid) from anon;
revoke all on function public.next_branch_service_order_number(uuid, uuid) from authenticated;

-- =========================================================
-- Read-only validation examples
-- =========================================================

-- Check that the function exists:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   pg_get_function_arguments(p.oid) as arguments,
--   pg_get_function_result(p.oid) as result_type
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'next_branch_service_order_number';

-- Check execute privileges and confirm authenticated has no direct EXECUTE:
-- select
--   grantee,
--   privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public'
--   and routine_name = 'next_branch_service_order_number'
-- order by grantee, privilege_type;
--
-- Expected: no EXECUTE row for grantee = 'authenticated'.

-- Check that the function is SECURITY DEFINER:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   p.prosecdef as is_security_definer
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'next_branch_service_order_number';

-- Inspect branch/service counters:
-- select
--   c.branch_id,
--   b.order_prefix,
--   c.service_id,
--   s.service_code,
--   c.next_sequence,
--   c.updated_at
-- from public.branch_service_order_counters c
-- join public.branches b on b.id = c.branch_id
-- join public.services s on s.id = c.service_id
-- order by b.order_prefix, s.service_code;

-- Rollback, if this migration must be reverted manually:
-- revoke all on function public.next_branch_service_order_number(uuid, uuid) from public;
-- revoke all on function public.next_branch_service_order_number(uuid, uuid) from anon;
-- revoke all on function public.next_branch_service_order_number(uuid, uuid) from authenticated;
-- drop function if exists public.next_branch_service_order_number(uuid, uuid);
