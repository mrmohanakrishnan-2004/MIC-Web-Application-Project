-- =========================================================
-- MIC Laundry Management System
-- get_order_batch_payment_summary validation
--
-- Read-only validation for:
-- supabase/migrations/20260721200000_get_order_batch_payment_summary_rpc.sql
--
-- This file intentionally uses SELECT statements only.
-- =========================================================

-- 1. Function exists with exact signature.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_arguments(p.oid) as arguments,
  pg_get_function_result(p.oid) as result_type
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'get_order_batch_payment_summary'
  and pg_get_function_arguments(p.oid) = 'p_order_batch_id uuid';

-- 2. Expected return columns exist.
select
  p.proname as function_name,
  pg_get_function_result(p.oid) like '%order_batch_id uuid%' as has_order_batch_id,
  pg_get_function_result(p.oid) like '%batch_number text%' as has_batch_number,
  pg_get_function_result(p.oid) like '%customer_id uuid%' as has_customer_id,
  pg_get_function_result(p.oid) like '%customer_name text%' as has_customer_name,
  pg_get_function_result(p.oid) like '%customer_mobile text%' as has_customer_mobile,
  pg_get_function_result(p.oid) like '%branch_id uuid%' as has_branch_id,
  pg_get_function_result(p.oid) like '%branch_code text%' as has_branch_code,
  pg_get_function_result(p.oid) like '%branch_name text%' as has_branch_name,
  pg_get_function_result(p.oid) like '%batch_status text%' as has_batch_status,
  pg_get_function_result(p.oid) like '%confirmed_at timestamp with time zone%' as has_confirmed_at,
  pg_get_function_result(p.oid) like '%grand_total numeric%' as has_grand_total,
  pg_get_function_result(p.oid) like '%total_paid numeric%' as has_total_paid,
  pg_get_function_result(p.oid) like '%balance_amount numeric%' as has_balance_amount,
  pg_get_function_result(p.oid) like '%payment_status text%' as has_payment_status,
  pg_get_function_result(p.oid) like '%payment_count integer%' as has_payment_count,
  pg_get_function_result(p.oid) like '%payments jsonb%' as has_payments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'get_order_batch_payment_summary';

-- 3. Function is SECURITY DEFINER and search_path is public, pg_temp.
select
  p.proname as function_name,
  p.prosecdef as is_security_definer,
  p.proconfig as function_settings,
  position('SET search_path TO public, pg_temp' in pg_get_functiondef(p.oid)) > 0
    or position('set search_path = public, pg_temp' in pg_get_functiondef(p.oid)) > 0
    as has_expected_search_path
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'get_order_batch_payment_summary';

-- 4. Function definition contains required safety and summary markers.
select
  p.proname as function_name,
  position('auth.uid()' in pg_get_functiondef(p.oid)) > 0 as has_auth_uid,
  position('not v_employee.is_active' in pg_get_functiondef(p.oid)) > 0 as has_active_employee_validation,
  position('v_employee.role not in (''owner'', ''admin'', ''shopkeeper'')' in pg_get_functiondef(p.oid)) > 0 as has_allowed_role_check,
  position('v_batch.branch_id <> v_employee.branch_id' in pg_get_functiondef(p.oid)) > 0 as has_same_branch_validation,
  position('p.is_voided = false' in pg_get_functiondef(p.oid)) > 0 as has_non_voided_payment_sum,
  position('''is_voided'', ph.is_voided' in pg_get_functiondef(p.oid)) > 0 as has_voided_payment_history_inclusion,
  position('jsonb_agg' in pg_get_functiondef(p.oid)) > 0
    and position('jsonb_build_object' in pg_get_functiondef(p.oid)) > 0
    as has_jsonb_aggregation,
  position('order by ph.paid_at asc, ph.created_at asc, ph.id asc' in lower(pg_get_functiondef(p.oid))) > 0 as has_deterministic_payment_ordering,
  position('greatest(v_batch.grand_total - v_authoritative_total_paid, 0)' in pg_get_functiondef(p.oid)) > 0 as has_authoritative_balance_formula,
  position('v_batch.status not in (''confirmed'', ''partially_completed'', ''completed'')' in pg_get_functiondef(p.oid)) > 0 as has_payable_lifecycle_rule,
  position('update public.order_batches' in lower(pg_get_functiondef(p.oid))) = 0 as does_not_update_order_batches
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'get_order_batch_payment_summary';

-- 5. Execute privileges.
select
  grantee,
  privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name = 'get_order_batch_payment_summary'
order by grantee, privilege_type;

select
  has_function_privilege('authenticated', 'public.get_order_batch_payment_summary(uuid)', 'EXECUTE') as authenticated_has_execute,
  has_function_privilege('anon', 'public.get_order_batch_payment_summary(uuid)', 'EXECUTE') as anon_has_execute,
  has_function_privilege('public', 'public.get_order_batch_payment_summary(uuid)', 'EXECUTE') as public_has_execute;

-- 6. payments table still has no direct authenticated INSERT/UPDATE/DELETE grants.
select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'payments'
  and grantee = 'authenticated'
  and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
order by privilege_type;

-- 7. Authoritative total_paid never exceeds grand_total; should return zero rows.
select
  ob.id as order_batch_id,
  ob.grand_total,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed')
group by ob.id, ob.grand_total
having coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) > ob.grand_total;

-- 8. Payment history retains voided rows in the underlying data model.
select
  p.id,
  p.order_batch_id,
  p.amount,
  p.is_voided,
  p.voided_at,
  p.voided_by_employee_id,
  p.void_reason
from public.payments p
where p.is_voided = true
order by p.paid_at asc, p.created_at asc, p.id asc;

-- 9. No blank client_request_id values exist; should return zero rows.
select
  id,
  client_request_id
from public.payments
where nullif(btrim(client_request_id), '') is null;

-- 10. Validation file uses SELECT statements only.
select
  'validation file uses SELECT statements only' as validation_note;
