-- =========================================================
-- MIC Laundry Management System
-- record_order_batch_payment validation
--
-- Read-only validation for:
-- supabase/migrations/20260721190000_record_order_batch_payment_rpc.sql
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
  and p.proname = 'record_order_batch_payment'
  and pg_get_function_arguments(p.oid) =
    'p_order_batch_id uuid, p_amount numeric, p_payment_method text, p_client_request_id text, p_transaction_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_paid_at timestamp with time zone DEFAULT now()';

-- 2. Return type contains all expected columns.
select
  p.proname as function_name,
  pg_get_function_result(p.oid) like '%payment_id uuid%' as has_payment_id,
  pg_get_function_result(p.oid) like '%order_batch_id uuid%' as has_order_batch_id,
  pg_get_function_result(p.oid) like '%amount numeric%' as has_amount,
  pg_get_function_result(p.oid) like '%payment_method text%' as has_payment_method,
  pg_get_function_result(p.oid) like '%transaction_reference text%' as has_transaction_reference,
  pg_get_function_result(p.oid) like '%notes text%' as has_notes,
  pg_get_function_result(p.oid) like '%client_request_id text%' as has_client_request_id,
  pg_get_function_result(p.oid) like '%paid_at timestamp with time zone%' as has_paid_at,
  pg_get_function_result(p.oid) like '%received_by_employee_id uuid%' as has_received_by_employee_id,
  pg_get_function_result(p.oid) like '%branch_id uuid%' as has_branch_id,
  pg_get_function_result(p.oid) like '%grand_total numeric%' as has_grand_total,
  pg_get_function_result(p.oid) like '%total_paid numeric%' as has_total_paid,
  pg_get_function_result(p.oid) like '%balance_amount numeric%' as has_balance_amount,
  pg_get_function_result(p.oid) like '%payment_status text%' as has_payment_status,
  pg_get_function_result(p.oid) like '%is_duplicate boolean%' as has_is_duplicate
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'record_order_batch_payment';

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
  and p.proname = 'record_order_batch_payment';

-- 4. Function definition contains required safety markers.
select
  p.proname as function_name,
  position('auth.uid()' in pg_get_functiondef(p.oid)) > 0 as has_auth_uid,
  position('not v_employee.is_active' in pg_get_functiondef(p.oid)) > 0 as has_active_employee_validation,
  position('v_employee.role not in (''owner'', ''admin'', ''shopkeeper'')' in pg_get_functiondef(p.oid)) > 0 as has_allowed_role_check,
  position('for update' in lower(pg_get_functiondef(p.oid))) > 0 as has_batch_for_update,
  position('pg_advisory_xact_lock' in pg_get_functiondef(p.oid)) > 0 as has_advisory_lock,
  position('is_voided = false' in pg_get_functiondef(p.oid)) > 0 as has_non_voided_payment_sum,
  position('v_existing_payment.is_voided' in pg_get_functiondef(p.oid)) > 0 as has_voided_idempotency_check,
  position('idempotency key belongs to a voided payment' in pg_get_functiondef(p.oid)) > 0 as has_voided_idempotency_error,
  position('v_current_balance := greatest(v_batch.grand_total - v_current_total_paid' in pg_get_functiondef(p.oid)) > 0 as has_authoritative_duplicate_summary,
  position('invalid payment amount' in pg_get_functiondef(p.oid)) > 0
    and position('NaN' in pg_get_functiondef(p.oid)) > 0
    and position('Infinity' in pg_get_functiondef(p.oid)) > 0
    and position('-Infinity' in pg_get_functiondef(p.oid)) > 0
    as has_non_finite_amount_rejection,
  position('payment amount exceeds outstanding balance' in pg_get_functiondef(p.oid)) > 0 as has_overpayment_prevention,
  position('client_request_id' in pg_get_functiondef(p.oid)) > 0 as has_client_request_id_handling,
  position('insert into public.payments' in lower(pg_get_functiondef(p.oid))) > 0 as has_payment_insert,
  position('update public.order_batches' in lower(pg_get_functiondef(p.oid))) > 0 as has_batch_summary_update
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'record_order_batch_payment';

-- 5. Execute privileges.
select
  grantee,
  privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name = 'record_order_batch_payment'
order by grantee, privilege_type;

select
  has_function_privilege('authenticated', 'public.record_order_batch_payment(uuid, numeric, text, text, text, text, timestamptz)', 'EXECUTE') as authenticated_has_execute,
  has_function_privilege('anon', 'public.record_order_batch_payment(uuid, numeric, text, text, text, text, timestamptz)', 'EXECUTE') as anon_has_execute,
  has_function_privilege('public', 'public.record_order_batch_payment(uuid, numeric, text, text, text, text, timestamptz)', 'EXECUTE') as public_has_execute;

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

-- 7. No payment row has branch_id different from its referenced order batch.
select
  p.id as payment_id,
  p.order_batch_id,
  p.branch_id as payment_branch_id,
  ob.branch_id as batch_branch_id
from public.payments p
join public.order_batches ob on ob.id = p.order_batch_id
where p.branch_id <> ob.branch_id;

-- 8. No non-voided payment total exceeds order_batches.grand_total.
select
  ob.id as order_batch_id,
  ob.grand_total,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
group by ob.id, ob.grand_total
having coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) > ob.grand_total;

-- 9. order_batches payment summaries equal authoritative non-voided sums.
select
  ob.id as order_batch_id,
  ob.total_paid,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
group by ob.id, ob.total_paid
having ob.total_paid <> coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2);

-- 10. balance_amount equals greatest(grand_total - authoritative_total_paid, 0).
select
  ob.id as order_batch_id,
  ob.grand_total,
  ob.balance_amount,
  greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2) as authoritative_balance
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed')
group by ob.id, ob.grand_total, ob.balance_amount
having ob.balance_amount <> greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2);

-- 11. payment_status matches authoritative totals.
select
  ob.id as order_batch_id,
  ob.payment_status,
  coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) as authoritative_total_paid,
  greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2) as authoritative_balance
from public.order_batches ob
left join public.payments p on p.order_batch_id = ob.id
where ob.status in ('confirmed', 'partially_completed', 'completed')
group by ob.id, ob.grand_total, ob.payment_status
having ob.payment_status <> case
  when greatest(ob.grand_total - coalesce(sum(p.amount) filter (where p.is_voided = false), 0), 0)::numeric(12, 2) = 0 then 'paid'
  when coalesce(sum(p.amount) filter (where p.is_voided = false), 0)::numeric(12, 2) > 0 then 'partially_paid'
  else 'unpaid'
end;

-- 12. No blank client_request_id exists.
select
  id,
  client_request_id
from public.payments
where nullif(btrim(client_request_id), '') is null;

-- 13. Reused client_request_id problems; should return zero rows.
select
  client_request_id,
  count(*) as payment_count,
  array_agg(id order by created_at) as payment_ids,
  array_agg(order_batch_id order by created_at) as order_batch_ids
from public.payments
group by client_request_id
having count(*) > 1;

-- 14. client_request_id remains unique.
select
  client_request_id,
  count(*) as duplicate_count
from public.payments
group by client_request_id
having count(*) > 1;

-- 15. No invalid payment methods exist.
select
  id,
  payment_method
from public.payments
where payment_method not in ('cash', 'upi', 'card', 'bank_transfer', 'other');

-- 16. No non-positive amounts exist.
select
  id,
  amount
from public.payments
where amount <= 0;

-- 17. No normal payment row contains void metadata when is_voided = false.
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

-- 18. Validation file uses SELECT statements only.
select
  'validation file uses SELECT statements only' as validation_note;
