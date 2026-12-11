begin;

create table public.order_import_provenance (
  order_batch_id uuid primary key references public.order_batches(id) on delete restrict,
  source_system text not null,
  source_order_id text not null,
  import_batch text not null,
  imported_at timestamptz not null default now(),
  unique (source_system, import_batch, source_order_id)
);

alter table public.order_import_provenance enable row level security;
revoke all on table public.order_import_provenance from public, anon, authenticated;

do $$
declare
  v_order_count integer;
  v_batch_count integer;
  v_zero_item_count integer;
  v_paid_marker_count integer;
  v_without_paid_marker_count integer;
  v_unique_order_number_count integer;
  v_expected_source_type_count integer;
  v_matching_batch_number_count integer;
begin
  with candidate as (
    select
      o.id,
      o.order_batch_id,
      o.order_number,
      ob.batch_number,
      ob.source_type,
      exists (
        select 1
        from public.order_items i
        where i.order_id = o.id
      ) as has_order_items,
      exists (
        select 1
        from public.payments p
        where p.order_batch_id = o.order_batch_id
          and not coalesce(p.is_voided, false)
          and p.client_request_id like 'fabklean-history-20260908-TN-%'
      ) as has_paid_marker
    from public.orders o
    join public.order_batches ob on ob.id = o.order_batch_id
    where o.order_number ~ '^TN-[0-9]{5}$'
      and substring(o.order_number from 4)::integer between 41580 and 49734
  )
  select
    count(*)::integer,
    count(distinct order_batch_id)::integer,
    count(*) filter (where not has_order_items)::integer,
    count(*) filter (where has_paid_marker)::integer,
    count(*) filter (where not has_paid_marker)::integer,
    count(distinct order_number)::integer,
    count(*) filter (where source_type in ('walk_in', 'home_pickup'))::integer,
    count(*) filter (where batch_number = order_number)::integer
  into
    v_order_count,
    v_batch_count,
    v_zero_item_count,
    v_paid_marker_count,
    v_without_paid_marker_count,
    v_unique_order_number_count,
    v_expected_source_type_count,
    v_matching_batch_number_count
  from candidate;

  if v_order_count <> 8121
     or v_batch_count <> 8121
     or v_zero_item_count <> 8121
     or v_paid_marker_count <> 7322
     or v_without_paid_marker_count <> 799
     or v_unique_order_number_count <> 8121
     or v_expected_source_type_count <> 8121
     or v_matching_batch_number_count <> 8121
     or exists (select 1 from public.order_import_provenance) then
    raise exception 'Fabklean provenance backfill invariants failed'
      using errcode = 'P0001';
  end if;
end;
$$;

insert into public.order_import_provenance (
  order_batch_id,
  source_system,
  source_order_id,
  import_batch
)
select
  o.order_batch_id,
  'fabklean',
  o.order_number,
  'fabklean-history-20260908'
from public.orders o
where o.order_number ~ '^TN-[0-9]{5}$'
  and substring(o.order_number from 4)::integer between 41580 and 49734;

do $$
declare
  v_inserted_count integer;
begin
  select count(*)::integer
  into v_inserted_count
  from public.order_import_provenance
  where source_system = 'fabklean'
    and import_batch = 'fabklean-history-20260908';

  if v_inserted_count <> 8121 then
    raise exception 'Fabklean provenance inserted %, expected 8121', v_inserted_count
      using errcode = 'P0001';
  end if;
end;
$$;

create function public.shopkeeper_historical_order_lookup(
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
      and ip.import_batch = 'fabklean-history-20260908'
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
