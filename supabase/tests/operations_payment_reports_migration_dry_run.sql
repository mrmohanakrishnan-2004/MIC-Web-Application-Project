-- Rollback-only Staging dry run for:
--   20261009120000_operations_payment_reports_and_order_exports.sql
--
-- Run manually in Staging only. This script does not modify customer/order
-- data. It validates required schema dependencies and rolls back any session
-- work at the end.

begin;

do $$
begin
  if to_regclass('public.payments') is null then
    raise exception 'missing table: public.payments';
  end if;

  if to_regclass('public.order_batches') is null then
    raise exception 'missing table: public.order_batches';
  end if;

  if to_regclass('public.orders') is null then
    raise exception 'missing table: public.orders';
  end if;

  if to_regclass('public.operations_manager_orders_view') is null then
    raise exception 'missing view: public.operations_manager_orders_view';
  end if;

  perform 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'payments'
    and column_name in ('id', 'order_batch_id', 'order_id', 'branch_id', 'amount', 'payment_method', 'paid_at', 'received_by_employee_id', 'is_voided')
  having count(*) = 9;
  if not found then
    raise exception 'payments schema dependency mismatch';
  end if;

  perform 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'order_batches'
    and column_name in ('id', 'batch_number', 'customer_id', 'branch_id', 'order_date', 'source_type', 'delivery_type')
  having count(*) = 7;
  if not found then
    raise exception 'order_batches schema dependency mismatch';
  end if;

  perform 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'orders'
    and column_name in ('id', 'order_batch_id', 'order_number', 'status', 'current_stage', 'source_type', 'delivery_type', 'final_total', 'total_amount')
  having count(*) = 9;
  if not found then
    raise exception 'orders schema dependency mismatch';
  end if;

  perform 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'employees'
    and column_name in ('id', 'auth_user_id', 'role', 'is_active')
  having count(*) = 4;
  if not found then
    raise exception 'employees auth schema dependency mismatch';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'operations_order_export_rows'
      and (
        pg_get_function_arguments(p.oid) not like '%p_source_type text%'
        or pg_get_function_result(p.oid) not like '%batch_total_paid numeric%'
        or pg_get_function_result(p.oid) not like '%unallocated_batch_paid numeric%'
      )
  ) then
    raise exception 'stale operations_order_export_rows signature or return structure still present';
  end if;
end;
$$;

rollback;
