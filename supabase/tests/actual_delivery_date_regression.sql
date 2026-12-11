-- MIC Laundry Management System
-- Regression checklist for actual delivery date.
--
-- Run only in an isolated Staging/local transaction with known fixture orders.
-- This file intentionally avoids hard-coded production data.

begin;

-- 1. Schema exists and no historical backfill is implied by the migration.
select
  to_regclass('public.orders') is not null as orders_exists,
  to_regclass('public.order_batches') is not null as order_batches_exists,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'actual_delivery_date'
      and data_type = 'date'
  ) as orders_actual_delivery_date_exists,
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'order_batches'
      and column_name = 'actual_delivery_date'
      and data_type = 'date'
  ) as batches_actual_delivery_date_exists;

-- 2. RPC signatures preserve backward-compatible one-argument calls through
-- defaulted p_actual_delivery_date, while exposing the explicit date argument.
select
  to_regprocedure('public.mark_service_order_delivered(uuid,date)') is not null
    as service_delivery_rpc_with_date_exists,
  to_regprocedure('public.mark_order_batch_delivered(uuid,date)') is not null
    as batch_delivery_rpc_with_date_exists;

-- 3. Manual fixture assertions to run after creating a ready service order:
--
-- set role authenticated;
-- select set_config('request.jwt.claim.sub', '<SHOPKEEPER_AUTH_UID>', true);
--
-- A. Today:
-- select * from public.mark_service_order_delivered('<READY_ORDER_ID>'::uuid, current_date);
-- select actual_delivery_date = current_date as actual_date_is_today,
--        delivered_at::date = current_date as delivered_at_is_system_today
-- from public.orders
-- where id = '<READY_ORDER_ID>'::uuid;
--
-- B. Yesterday:
-- select * from public.mark_service_order_delivered('<READY_ORDER_ID>'::uuid, current_date - 1);
-- select actual_delivery_date = current_date - 1 as actual_date_is_yesterday,
--        delivered_at::date = current_date as delivered_at_is_system_today
-- from public.orders
-- where id = '<READY_ORDER_ID>'::uuid;
--
-- C. Future date must reject:
-- select * from public.mark_service_order_delivered('<READY_ORDER_ID>'::uuid, current_date + 1);
-- Expected: ERROR 22023 actual delivery date cannot be in the future.
--
-- D. Existing authorization remains unchanged:
-- repeat the same delivery attempts as an unauthorized/inactive employee and
-- expect the existing 42501/P0001 authorization errors.

rollback;
