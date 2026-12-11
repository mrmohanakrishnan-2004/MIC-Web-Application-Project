-- =========================================================
-- MIC Laundry Management System
-- void_order_batch_payment validation
--
-- Read-only validation for:
-- supabase/migrations/20260721210000_void_order_batch_payment_rpc.sql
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
  and p.proname = 'void_order_batch_payment'
  and pg_get_function_arguments(p.oid) = 'p_payment_id uuid, p_void_reason text';

-- 2. Expected return columns exist.
select
  p.proname as function_name,
  pg_get_function_result(p.oid) like '%payment_id uuid%' as has_payment_id,
  pg_get_function_result(p.oid) like '%order_batch_id uuid%' as has_order_batch_id,
  pg_get_function_result(p.oid) like '%payment_amount numeric%' as has_payment_amount,
  pg_get_function_result(p.oid) like '%payment_method text%' as has_payment_method,
  pg_get_function_result(p.oid) like '%client_request_id text%' as has_client_request_id,
  pg_get_function_result(p.oid) like '%is_voided boolean%' as has_is_voided,
  pg_get_function_result(p.oid) like '%voided_at timestamp with time zone%' as has_voided_at,
  pg_get_function_result(p.oid) like '%voided_by_employee_id uuid%' as has_voided_by_employee_id,
  pg_get_function_result(p.oid) like '%voided_by_employee_name text%' as has_voided_by_employee_name,
  pg_get_function_result(p.oid) like '%void_reason text%' as has_void_reason,
  pg_get_function_result(p.oid) like '%grand_total numeric%' as has_grand_total,
  pg_get_function_result(p.oid) like '%total_paid numeric%' as has_total_paid,
  pg_get_function_result(p.oid) like '%balance_amount numeric%' as has_balance_amount,
  pg_get_function_result(p.oid) like '%payment_status text%' as has_payment_status,
  pg_get_function_result(p.oid) like '%is_already_voided boolean%' as has_is_already_voided
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'void_order_batch_payment';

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
  and p.proname = 'void_order_batch_payment';

-- 4. Function definition contains required safety and behavior markers.
select
  p.proname as function_name,
  position('auth.uid()' in pg_get_functiondef(p.oid)) > 0 as has_auth_uid,
  position('v_employee.role not in (''owner'', ''admin'')' in pg_get_functiondef(p.oid)) > 0 as has_owner_admin_authorization,
  position(
    'v_employee.role not in (''owner'', ''admin'')'
    in lower(pg_get_functiondef(p.oid))
  ) > 0 as shopkeeper_rejected_by_role_check,
  position('pg_advisory_xact_lock' in pg_get_functiondef(p.oid)) > 0 as has_advisory_lock,
  position('from public.payments p' in lower(pg_get_functiondef(p.oid))) > 0
    and position('for update' in lower(pg_get_functiondef(p.oid))) > 0
    as has_payment_for_update,
  position('from public.order_batches ob' in lower(pg_get_functiondef(p.oid))) > 0
    and position('for update' in lower(pg_get_functiondef(p.oid))) > 0
    as has_order_batches_for_update,
  position('if v_payment.is_voided then' in pg_get_functiondef(p.oid)) > 0 as has_already_voided_handling,
  position('void reason required' in pg_get_functiondef(p.oid)) > 0 as has_mandatory_void_reason,
  position('is_voided = true' in pg_get_functiondef(p.oid)) > 0
    and position('voided_at = v_void_timestamp' in pg_get_functiondef(p.oid)) > 0
    and position('voided_by_employee_id = v_employee.id' in pg_get_functiondef(p.oid)) > 0
    and position('void_reason = v_void_reason' in pg_get_functiondef(p.oid)) > 0
    as updates_void_audit_fields,
  position('p.amount =' in lower(pg_get_functiondef(p.oid))) = 0
    and position('p.payment_method =' in lower(pg_get_functiondef(p.oid))) = 0
    and position('p.client_request_id =' in lower(pg_get_functiondef(p.oid))) = 0
    as does_not_update_immutable_payment_fields,
  position('p.is_voided = false' in pg_get_functiondef(p.oid)) > 0 as has_non_voided_payment_sum,
  position('update public.order_batches' in lower(pg_get_functiondef(p.oid))) > 0 as has_order_batches_summary_update
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'void_order_batch_payment';

-- 5. Execute privileges.
select
  grantee,
  privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name = 'void_order_batch_payment'
order by grantee, privilege_type;

select
  has_function_privilege('authenticated', 'public.void_order_batch_payment(uuid, text)', 'EXECUTE') as authenticated_has_execute,
  has_function_privilege('anon', 'public.void_order_batch_payment(uuid, text)', 'EXECUTE') as anon_has_execute,
  has_function_privilege('public', 'public.void_order_batch_payment(uuid, text)', 'EXECUTE') as public_has_execute;

-- 6. payments table still has no direct authenticated UPDATE/DELETE grants.
select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'payments'
  and grantee = 'authenticated'
  and privilege_type in ('UPDATE', 'DELETE')
order by privilege_type;

-- 7. No voided payment row has missing void metadata; should return zero rows.
select
  id,
  is_voided,
  voided_at,
  voided_by_employee_id,
  void_reason
from public.payments
where is_voided = true
  and (
    voided_at is null
    or voided_by_employee_id is null
    or nullif(btrim(coalesce(void_reason, '')), '') is null
  );

-- 8. No non-voided payment row has void metadata; should return zero rows.
select
  id,
  is_voided,
  voided_at,
  voided_by_employee_id,
  void_reason
from public.payments
where is_voided = false
  and (
    voided_at is not null
    or voided_by_employee_id is not null
    or void_reason is not null
  );

-- 9. No active non-voided payment total exceeds grand_total; should return zero rows.
select
  ob.id as order_batch_id,
  ob.grand_total,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed', 'cancelled')
group by ob.id, ob.grand_total
having coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) > ob.grand_total;

-- 10. order_batches.total_paid equals authoritative non-voided payment sum.
select
  ob.id as order_batch_id,
  ob.total_paid,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed', 'cancelled')
group by ob.id, ob.total_paid
having ob.total_paid <> coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2);

-- 11. order_batches.balance_amount matches authoritative formula.
select
  ob.id as order_batch_id,
  ob.grand_total,
  ob.balance_amount,
  greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2) as authoritative_balance
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed', 'cancelled')
group by ob.id, ob.grand_total, ob.balance_amount
having ob.balance_amount <> greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2);

-- 12. order_batches.payment_status matches authoritative totals.
select
  ob.id as order_batch_id,
  ob.payment_status,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid,
  greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2) as authoritative_balance
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed', 'cancelled')
group by ob.id, ob.grand_total, ob.payment_status
having ob.payment_status <> case
  when greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2) = 0 then 'paid'
  when coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) > 0 then 'partially_paid'
  else 'unpaid'
end;

-- 13. Original immutable payment fields remain available.
select
  id,
  order_batch_id,
  branch_id,
  amount,
  payment_method,
  transaction_reference,
  notes,
  client_request_id,
  received_by_employee_id,
  paid_at,
  created_at
from public.payments
order by created_at desc, id
limit 50;

-- 14. Validation file uses SELECT statements only.
select
  'validation file uses SELECT statements only' as validation_note;
