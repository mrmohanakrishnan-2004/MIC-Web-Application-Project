-- =========================================================
-- MIC Laundry Management System
-- Payment Module Foundation Validation
--
-- Run after applying:
-- supabase/migrations/20260721170000_create_payments_foundation.sql
-- =========================================================

-- 1. payments table exists
select
  table_schema,
  table_name
from information_schema.tables
where table_schema = 'public'
  and table_name = 'payments';

-- 2. expected columns and data types
select
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'payments'
order by ordinal_position;

-- 3. payment_method constraint contains all required values
select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.payments'::regclass
  and conname like '%payment_method%';

-- 4. amount must be greater than zero
select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.payments'::regclass
  and pg_get_constraintdef(oid) ilike '%amount%> 0%';

-- 5. client_request_id uniqueness
select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.payments'::regclass
  and conname = 'payments_client_request_id_key';

-- 6. client_request_id cannot be empty or whitespace
select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.payments'::regclass
  and conname = 'payments_client_request_id_not_blank_check';

-- 7. void consistency constraint
select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.payments'::regclass
  and conname = 'payments_void_state_check';

-- 8. foreign keys
select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.payments'::regclass
  and contype = 'f'
order by conname;

-- 9. RLS is enabled
select
  schemaname,
  tablename,
  rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename = 'payments';

-- 10. anon has no unsafe privileges
select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'payments'
  and grantee = 'anon'
order by privilege_type;

-- 11. authenticated has no direct unrestricted update/delete/insert
select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'payments'
  and grantee = 'authenticated'
order by privilege_type;

-- 12. payment SELECT policy is restricted to owner/admin and same-branch shopkeeper
select
  policyname,
  cmd,
  roles,
  qual
from pg_policies
where schemaname = 'public'
  and tablename = 'payments'
  and policyname = 'payments_select_authenticated_staff'
  and qual like '%role = ''shopkeeper''%'
  and qual like '%owner%'
  and qual like '%admin%'
  and qual not like '%operations_manager%'
  and qual not like '%washing_staff%'
  and qual not like '%ironing_staff%'
  and qual not like '%delivery_person%'
order by policyname;

-- 13. payment summary fields on order_batches
select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'order_batches'
  and column_name in ('total_paid', 'balance_amount', 'payment_status')
order by column_name;

select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.order_batches'::regclass
  and pg_get_constraintdef(oid) ilike any (array[
    '%total_paid%',
    '%balance_amount%',
    '%payment_status%'
  ])
order by conname;

-- 14. existing payable order batches have balance_amount matching grand_total
-- when total_paid is zero.
select
  id,
  status,
  grand_total,
  total_paid,
  balance_amount,
  payment_status
from public.order_batches
where status in ('confirmed', 'partially_completed', 'completed')
  and total_paid = 0
  and (
    balance_amount <> greatest(grand_total, 0)
    or payment_status <> case when greatest(grand_total, 0) = 0 then 'paid' else 'unpaid' end
  );

-- 15. draft/cancelled batches are initialized as non-payable with zero balance.
select
  id,
  status,
  grand_total,
  total_paid,
  balance_amount,
  payment_status
from public.order_batches
where status in ('draft', 'cancelled')
  and (
    total_paid <> 0
    or balance_amount <> 0
    or payment_status <> 'unpaid'
  );

-- 16. indexes exist
select
  schemaname,
  tablename,
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and (
    tablename = 'payments'
    or (tablename = 'order_batches' and indexname = 'order_batches_payment_status_idx')
  )
order by tablename, indexname;

-- 17. policies
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'payments'
order by policyname;
