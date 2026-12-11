begin;

create or replace function public.shopkeeper_historical_order_lookup(
  p_search text,
  p_page integer default 1,
  p_page_size integer default 30
)
returns table(batch jsonb, total_count bigint)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_employee public.employees;
  v_search text := nullif(btrim(p_search), '');
  v_digits text;
  v_page_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
  v_page integer := greatest(coalesce(p_page, 1), 1);
begin
  if auth.uid() is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  if v_search is null or char_length(v_search) < 3 then
    raise exception 'historical lookup requires at least three characters'
      using errcode = '22023';
  end if;

  v_digits := nullif(regexp_replace(v_search, '[^0-9]', '', 'g'), '');

  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active
  limit 1;

  if not found or v_employee.role not in ('shopkeeper', 'operations_manager', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  return query
  with result_rows as (
    select
      ob.id,
      ob.created_at,
      ob.order_date,
      ob.branch_id,
      b.branch_name,
      c.customer_name,
      c.mobile,
      ob.status,
      ob.payment_status,
      ob.total_paid,
      ob.balance_amount,
      ob.grand_total,
      ob.total_pieces,
      o.id as order_id,
      o.order_number,
      o.service_id,
      o.service_code_snapshot,
      o.service_name_snapshot,
      o.current_stage,
      o.status as order_status,
      o.total_dress_count,
      o.total_amount,
      count(*) over () as total_rows
    from public.order_import_provenance ip
    join public.order_batches ob on ob.id = ip.order_batch_id
    join public.orders o on o.order_batch_id = ob.id
    join public.customers c on c.id = ob.customer_id
    join public.branches b on b.id = ob.branch_id
    where ip.source_system = 'fabklean'
      and (
        o.order_number ilike '%' || v_search || '%'
        or ob.batch_number ilike '%' || v_search || '%'
        or c.customer_name ilike '%' || v_search || '%'
        or (
          v_digits is not null
          and regexp_replace(coalesce(c.mobile, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
        )
      )
  )
  select
    jsonb_build_object(
      'is_historical', true,
      'order_batch_id', id,
      'placed_at', created_at,
      'order_date', order_date,
      'customer_name', customer_name,
      'customer_mobile', mobile,
      'branch_id', branch_id,
      'branch_name', branch_name,
      'overall_stage', initcap(coalesce(current_stage, order_status, status)),
      'batch_status', status,
      'payment_status', coalesce(payment_status, 'unpaid'),
      'total_paid', coalesce(total_paid, 0),
      'balance_amount', coalesce(balance_amount, 0),
      'grand_total', coalesce(grand_total, total_amount, 0),
      'total_pieces', coalesce(total_pieces, total_dress_count, 0),
      'order_ids', jsonb_build_array(order_number),
      'services', jsonb_build_array(jsonb_build_object(
        'orderId', order_id,
        'orderNumber', order_number,
        'serviceId', service_id,
        'serviceCode', service_code_snapshot,
        'serviceName', service_name_snapshot,
        'currentStage', current_stage,
        'status', order_status,
        'pieceCount', coalesce(total_dress_count, 0),
        'subtotal', coalesce(total_amount, 0),
        'items', '[]'::jsonb
      )),
      'service_orders', jsonb_build_array(jsonb_build_object(
        'orderId', order_id,
        'orderNumber', order_number,
        'serviceId', service_id,
        'serviceCode', service_code_snapshot,
        'serviceName', service_name_snapshot,
        'currentStage', current_stage,
        'status', order_status,
        'pieceCount', coalesce(total_dress_count, 0),
        'subtotal', coalesce(total_amount, 0),
        'items', '[]'::jsonb
      ))
    ),
    total_rows
  from result_rows
  order by order_date desc, created_at desc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.shopkeeper_historical_order_lookup(text, integer, integer) from public, anon;
grant execute on function public.shopkeeper_historical_order_lookup(text, integer, integer) to authenticated;

commit;
