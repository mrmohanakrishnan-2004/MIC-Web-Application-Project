-- =========================================================
-- MIC Laundry Management System
-- confirm_order_batch payment compatibility validation
--
-- Read-only validation for:
-- supabase/migrations/20260721180000_update_confirm_order_batch_for_payments.sql
--
-- This file intentionally uses SELECT statements only.
-- =========================================================

-- 1. Function exists with the expected signature.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_arguments(p.oid) as arguments,
  pg_get_function_result(p.oid) as result_type
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'confirm_order_batch'
  and pg_get_function_arguments(p.oid) = 'p_order_batch_id uuid';

-- 2. Definition contains payment summary fields.
select
  p.proname as function_name,
  position('total_paid' in pg_get_functiondef(p.oid)) > 0 as contains_total_paid,
  position('balance_amount' in pg_get_functiondef(p.oid)) > 0 as contains_balance_amount,
  position('payment_status' in pg_get_functiondef(p.oid)) > 0 as contains_payment_status
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'confirm_order_batch';

-- 3. Definition still contains SECURITY DEFINER, search_path, employee
-- authorization, branch validation, and row locking markers.
select
  p.proname as function_name,
  p.prosecdef as is_security_definer,
  p.proconfig as function_settings,
  position('SET search_path TO public, pg_temp' in pg_get_functiondef(p.oid)) > 0
    or position('set search_path = public, pg_temp' in pg_get_functiondef(p.oid)) > 0
    as has_expected_search_path,
  position('where e.auth_user_id = v_auth_user_id' in pg_get_functiondef(p.oid)) > 0
    as has_employee_auth_lookup,
  position('v_employee.role not in (''shopkeeper'', ''owner'', ''admin'')' in pg_get_functiondef(p.oid)) > 0
    as has_role_authorization,
  position('v_batch.branch_id <> v_employee.branch_id' in pg_get_functiondef(p.oid)) > 0
    as has_branch_validation,
  position('for update' in lower(pg_get_functiondef(p.oid))) > 0
    as has_row_locking,
  position('pg_advisory_xact_lock' in pg_get_functiondef(p.oid)) > 0
    as has_advisory_locking
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'confirm_order_batch';

-- 4. Confirmed batches have valid non-negative payment summary fields.
select
  id,
  status,
  total_paid,
  balance_amount,
  payment_status
from public.order_batches
where status = 'confirmed'
  and (
    total_paid < 0
    or balance_amount < 0
    or payment_status not in ('unpaid', 'partially_paid', 'paid')
  );

-- 5. Confirmed batches with no payment rows have the expected initialized
-- summary.
select
  ob.id,
  ob.status,
  ob.grand_total,
  ob.total_paid,
  ob.balance_amount,
  ob.payment_status
from public.order_batches ob
where ob.status = 'confirmed'
  and not exists (
    select 1
    from public.payments p
    where p.order_batch_id = ob.id
      and p.is_voided = false
  )
  and (
    ob.total_paid <> 0
    or ob.balance_amount <> greatest(ob.grand_total, 0)
    or ob.payment_status <> case
      when greatest(ob.grand_total, 0) = 0 then 'paid'
      else 'unpaid'
    end
  );

-- 6. Confirm this validation file is read-only by inspection:
-- every executable statement in this file is SELECT.
select
  'validation file uses SELECT statements only' as validation_note;
