-- Rollback-only full dry run for 20261009120000_operations_payment_reports_and_order_exports.sql
-- Manual Staging verification only. This executes the full latest migration in
-- one transaction and rolls it back. Do not run against Production.

begin;

create or replace function public.operations_payment_report_rows(
  p_start_date date,
  p_end_date date,
  p_branch_id uuid default null,
  p_payment_method text default null,
  p_order_type text default null,
  p_search text default null,
  p_page integer default 1,
  p_page_size integer default 50
)
returns table (
  payment_id uuid,
  order_batch_id uuid,
  service_order_id uuid,
  order_number text,
  batch_number text,
  branch_id uuid,
  branch_name text,
  customer_name text,
  order_type text,
  payment_date timestamptz,
  payment_method text,
  amount numeric,
  received_by_employee_name text,
  received_by_employee_code text,
  total_count bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees%rowtype;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 50), 1), 1000);
  v_start_at timestamptz;
  v_end_at timestamptz;
begin
  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'operations payment report access denied' using errcode = '42501';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'invalid payment report date range' using errcode = '22023';
  end if;

  if p_payment_method is not null and p_payment_method not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
    raise exception 'invalid payment method filter' using errcode = '22023';
  end if;

  if p_order_type is not null and p_order_type not in ('shop_order', 'home_delivery') then
    raise exception 'invalid order type filter' using errcode = '22023';
  end if;

  v_start_at := p_start_date::timestamp at time zone 'Asia/Kolkata';
  v_end_at := (p_end_date + 1)::timestamp at time zone 'Asia/Kolkata';

  return query
  with payment_base as (
    select
      p.id as payment_id,
      p.order_batch_id,
      p.order_id as service_order_id,
      coalesce(po.order_number, bon.order_numbers, ob.batch_number) as order_number,
      ob.batch_number,
      p.branch_id,
      b.branch_name,
      c.customer_name,
      case
        when coalesce(po.delivery_type, ob.delivery_type) = 'home_delivery'
          then 'home_delivery'
        else 'shop_order'
      end as order_type,
      p.paid_at as payment_date,
      p.payment_method,
      p.amount,
      e.employee_name as received_by_employee_name,
      e.employee_code as received_by_employee_code
    from public.payments p
    join public.order_batches ob on ob.id = p.order_batch_id
    join public.branches b on b.id = p.branch_id
    join public.customers c on c.id = ob.customer_id
    left join public.employees e on e.id = p.received_by_employee_id
    left join public.orders po on po.id = p.order_id
    left join lateral (
      select string_agg(o.order_number, ', ' order by o.created_at, o.order_number) as order_numbers
      from public.orders o
      where o.order_batch_id = p.order_batch_id
    ) bon on true
    where p.is_voided = false
      and p.paid_at >= v_start_at
      and p.paid_at < v_end_at
      and (p_branch_id is null or p.branch_id = p_branch_id)
      and (p_payment_method is null or p.payment_method = p_payment_method)
  ),
  filtered as (
    select *
    from payment_base pb
    where (p_order_type is null or pb.order_type = p_order_type)
      and (
        nullif(btrim(coalesce(p_search, '')), '') is null
        or pb.order_number ilike '%' || btrim(p_search) || '%'
        or pb.batch_number ilike '%' || btrim(p_search) || '%'
        or pb.customer_name ilike '%' || btrim(p_search) || '%'
      )
  )
  select
    f.payment_id,
    f.order_batch_id,
    f.service_order_id,
    f.order_number,
    f.batch_number,
    f.branch_id,
    f.branch_name,
    f.customer_name,
    f.order_type,
    f.payment_date,
    f.payment_method,
    f.amount,
    f.received_by_employee_name,
    f.received_by_employee_code,
    count(*) over() as total_count
  from filtered f
  order by f.payment_date desc, f.payment_id desc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

create or replace function public.operations_payment_report_summary(
  p_start_date date,
  p_end_date date,
  p_branch_id uuid default null,
  p_payment_method text default null,
  p_order_type text default null,
  p_search text default null
)
returns table (
  total_amount numeric,
  payment_count bigint,
  by_method jsonb,
  by_branch jsonb,
  by_order_type jsonb
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees%rowtype;
  v_start_at timestamptz;
  v_end_at timestamptz;
begin
  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'operations payment report access denied' using errcode = '42501';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'invalid payment report date range' using errcode = '22023';
  end if;

  if p_payment_method is not null and p_payment_method not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
    raise exception 'invalid payment method filter' using errcode = '22023';
  end if;

  if p_order_type is not null and p_order_type not in ('shop_order', 'home_delivery') then
    raise exception 'invalid order type filter' using errcode = '22023';
  end if;

  v_start_at := p_start_date::timestamp at time zone 'Asia/Kolkata';
  v_end_at := (p_end_date + 1)::timestamp at time zone 'Asia/Kolkata';

  return query
  with payment_base as (
    select
      p.id as payment_id,
      p.branch_id,
      b.branch_name,
      c.customer_name,
      case
        when coalesce(po.delivery_type, ob.delivery_type) = 'home_delivery'
          then 'home_delivery'
        else 'shop_order'
      end as order_type,
      p.payment_method,
      p.amount,
      coalesce(po.order_number, bon.order_numbers, ob.batch_number) as order_number,
      ob.batch_number
    from public.payments p
    join public.order_batches ob on ob.id = p.order_batch_id
    join public.branches b on b.id = p.branch_id
    join public.customers c on c.id = ob.customer_id
    left join public.orders po on po.id = p.order_id
    left join lateral (
      select string_agg(o.order_number, ', ' order by o.created_at, o.order_number) as order_numbers
      from public.orders o
      where o.order_batch_id = p.order_batch_id
    ) bon on true
    where p.is_voided = false
      and p.paid_at >= v_start_at
      and p.paid_at < v_end_at
      and (p_branch_id is null or p.branch_id = p_branch_id)
      and (p_payment_method is null or p.payment_method = p_payment_method)
  ),
  rows as (
    select *
    from payment_base pb
    where (p_order_type is null or pb.order_type = p_order_type)
      and (
        nullif(btrim(coalesce(p_search, '')), '') is null
        or pb.order_number ilike '%' || btrim(p_search) || '%'
        or pb.batch_number ilike '%' || btrim(p_search) || '%'
        or pb.customer_name ilike '%' || btrim(p_search) || '%'
      )
  )
  select
    coalesce(sum(rows.amount), 0)::numeric as total_amount,
    count(*)::bigint as payment_count,
    coalesce((
      select jsonb_agg(jsonb_build_object('payment_method', x.payment_method, 'amount', x.amount, 'payment_count', x.payment_count) order by x.payment_method)
      from (
        select r.payment_method, sum(r.amount)::numeric as amount, count(*)::bigint as payment_count
        from rows r
        group by r.payment_method
      ) x
    ), '[]'::jsonb) as by_method,
    coalesce((
      select jsonb_agg(jsonb_build_object('branch_id', x.branch_id, 'branch_name', x.branch_name, 'amount', x.amount, 'payment_count', x.payment_count) order by x.branch_name)
      from (
        select r.branch_id, r.branch_name, sum(r.amount)::numeric as amount, count(*)::bigint as payment_count
        from rows r
        group by r.branch_id, r.branch_name
      ) x
    ), '[]'::jsonb) as by_branch,
    coalesce((
      select jsonb_agg(jsonb_build_object('order_type', x.order_type, 'amount', x.amount, 'payment_count', x.payment_count) order by x.order_type)
      from (
        select r.order_type, sum(r.amount)::numeric as amount, count(*)::bigint as payment_count
        from rows r
        group by r.order_type
      ) x
    ), '[]'::jsonb) as by_order_type
  from rows;
end;
$$;

drop function if exists public.operations_order_export_rows(date, date, uuid, text, text, text, uuid, text, text, text, text);
drop function if exists public.operations_order_export_rows(date, date, uuid, text, text, text, uuid, text, text, text, text, text);

create or replace function public.operations_order_export_rows(
  p_start_date date default null,
  p_end_date date default null,
  p_branch_id uuid default null,
  p_order_type text default null,
  p_status text default null,
  p_queue_key text default null,
  p_service_id uuid default null,
  p_stage text default null,
  p_priority text default null,
  p_search text default null,
  p_date_scope text default 'all',
  p_source_type text default null
)
returns table (
  order_id uuid,
  order_batch_id uuid,
  order_number text,
  batch_number text,
  order_date date,
  confirmed_at timestamptz,
  branch_name text,
  customer_name text,
  order_type text,
  service_name text,
  current_stage text,
  status text,
  total_pieces integer,
  grand_total numeric,
  total_paid numeric,
  batch_total_paid numeric,
  unallocated_batch_paid numeric,
  balance_amount numeric,
  payment_status text,
  expected_delivery_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees%rowtype;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_today_start_at timestamptz := ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata';
  v_today_end_at timestamptz := (((now() at time zone 'Asia/Kolkata')::date + 1))::timestamp at time zone 'Asia/Kolkata';
begin
  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'operations order export access denied' using errcode = '42501';
  end if;

  if p_start_date is not null and p_end_date is not null and p_end_date < p_start_date then
    raise exception 'invalid order export date range' using errcode = '22023';
  end if;

  if (p_start_date is null) is distinct from (p_end_date is null) then
    raise exception 'order export date range requires both start and end dates' using errcode = '22023';
  end if;

  if p_order_type is not null and p_order_type not in ('shop_order', 'home_delivery') then
    raise exception 'invalid order type filter' using errcode = '22023';
  end if;

  if p_source_type is not null and p_source_type not in ('walk_in', 'home_pickup') then
    raise exception 'invalid source type filter' using errcode = '22023';
  end if;

  if p_queue_key is not null
     and p_queue_key not in ('received', 'in-process', 'waiting-washing', 'waiting-ironing', 'ready', 'delayed') then
    raise exception 'invalid operations queue filter' using errcode = '22023';
  end if;

  if coalesce(p_date_scope, 'all') not in ('all', 'today') then
    raise exception 'invalid order export date scope' using errcode = '22023';
  end if;

  v_start_at := case
    when p_start_date is null then null
    else p_start_date::timestamp at time zone 'Asia/Kolkata'
  end;
  v_end_at := case
    when p_end_date is null then null
    else (p_end_date + 1)::timestamp at time zone 'Asia/Kolkata'
  end;

  return query
  with filtered as (
    select
      v.order_id,
      v.order_batch_id,
      v.order_number,
      ob.batch_number,
      ob.order_date,
      v.confirmed_at,
      v.branch_name,
      v.customer_name,
      case
        when coalesce(o.delivery_type, v.delivery_type, ob.delivery_type) = 'home_delivery'
          then 'home_delivery'
        else 'shop_order'
      end as order_type,
      coalesce(o.source_type, ob.source_type) as source_type,
      v.service_name,
      v.current_stage,
      coalesce(o.status, ob.status) as status,
      coalesce(v.total_garments, ob.total_pieces, 0)::integer as total_pieces,
      coalesce(nullif(o.final_total, 0), nullif(o.total_amount, 0), 0)::numeric as grand_total,
      coalesce(service_payments.total_paid, 0)::numeric as total_paid,
      coalesce(batch_payments.total_paid, 0)::numeric as batch_total_paid,
      case
        when active_orders.active_order_count > 1 then coalesce(unallocated_batch_payments.total_paid, 0)
        else 0
      end::numeric as unallocated_batch_paid,
      greatest(
        coalesce(nullif(o.final_total, 0), nullif(o.total_amount, 0), 0) - coalesce(service_payments.total_paid, 0),
        0
      )::numeric as balance_amount,
      case
        when greatest(coalesce(nullif(o.final_total, 0), nullif(o.total_amount, 0), 0) - coalesce(service_payments.total_paid, 0), 0) = 0 then 'paid'
        when active_orders.active_order_count > 1
          and coalesce(unallocated_batch_payments.total_paid, 0) > 0
          then 'allocation_unknown'
        when coalesce(service_payments.total_paid, 0) > 0 then 'partially_paid'
        else 'unpaid'
      end as payment_status,
      v.expected_delivery_at,
      v.priority,
      v.service_id,
      v.current_location_branch_id,
      v.is_delayed,
      v.transfer_status,
      ob.order_date::timestamp at time zone 'Asia/Kolkata' as export_reference_at
    from public.operations_manager_orders_view v
    join public.order_batches ob on ob.id = v.order_batch_id
    join public.orders o on o.id = v.order_id
    left join lateral (
      select count(*)::integer as active_order_count
      from public.orders sibling
      where sibling.order_batch_id = ob.id
        and coalesce(sibling.status, '') <> 'cancelled'
        and coalesce(sibling.current_stage, '') <> 'cancelled'
    ) active_orders on true
    left join lateral (
      select coalesce(sum(p.amount), 0)::numeric as total_paid
      from public.payments p
      where p.is_voided = false
        and (
          p.order_id = o.id
          or (
            p.order_id is null
            and p.order_batch_id = ob.id
            and active_orders.active_order_count = 1
          )
        )
    ) service_payments on true
    left join lateral (
      select coalesce(sum(p.amount), 0)::numeric as total_paid
      from public.payments p
      where p.is_voided = false
        and p.order_batch_id = ob.id
    ) batch_payments on true
    left join lateral (
      select coalesce(sum(p.amount), 0)::numeric as total_paid
      from public.payments p
      where p.is_voided = false
        and p.order_batch_id = ob.id
        and p.order_id is null
    ) unallocated_batch_payments on true
  )
  select
    f.order_id,
    f.order_batch_id,
    f.order_number,
    f.batch_number,
    f.order_date,
    f.confirmed_at,
    f.branch_name,
    f.customer_name,
    f.order_type,
    f.service_name,
    f.current_stage,
    f.status,
    f.total_pieces,
    f.grand_total,
    f.total_paid,
    f.batch_total_paid,
    f.unallocated_batch_paid,
    f.balance_amount,
    f.payment_status,
    f.expected_delivery_at
  from filtered f
  where (p_branch_id is null or f.current_location_branch_id = p_branch_id)
    and (p_service_id is null or f.service_id = p_service_id)
    and (p_stage is null or f.current_stage = p_stage)
    and (p_priority is null or f.priority = p_priority)
    and (p_order_type is null or f.order_type = p_order_type)
    and (p_source_type is null or f.source_type = p_source_type)
    and (p_status is null or f.status = p_status)
    and (
      nullif(btrim(coalesce(p_search, '')), '') is null
      or f.order_number ilike '%' || btrim(p_search) || '%'
      or f.batch_number ilike '%' || btrim(p_search) || '%'
      or f.customer_name ilike '%' || btrim(p_search) || '%'
    )
    and (
      p_start_date is null
      or f.export_reference_at >= v_start_at
    )
    and (
      p_end_date is null
      or f.export_reference_at < v_end_at
    )
    and (
      coalesce(p_date_scope, 'all') <> 'today'
      or f.export_reference_at >= v_today_start_at
    )
    and (
      coalesce(p_date_scope, 'all') <> 'today'
      or f.export_reference_at < v_today_end_at
    )
    and (
      p_queue_key is null
      or (p_queue_key = 'received' and f.current_stage = 'received')
      or (p_queue_key = 'waiting-washing' and f.current_stage = 'waiting_for_washing')
      or (p_queue_key = 'waiting-ironing' and f.current_stage = 'waiting_for_ironing')
      or (p_queue_key = 'ready' and f.current_stage = 'ready')
      or (p_queue_key = 'delayed' and f.is_delayed = true)
      or (
        p_queue_key = 'in-process'
        and (
          f.current_stage in ('sorting', 'tagging', 'waiting_for_washing', 'washing', 'drying', 'waiting_for_ironing', 'ironing', 'quality_check', 'packing')
          or f.transfer_status in ('in_transit', 'overdue_not_received')
        )
      )
    )
  order by f.expected_delivery_at nulls last, f.order_number;
end;
$$;

revoke all on function public.operations_payment_report_rows(date, date, uuid, text, text, text, integer, integer) from public;
revoke all on function public.operations_payment_report_rows(date, date, uuid, text, text, text, integer, integer) from anon;
revoke all on function public.operations_payment_report_summary(date, date, uuid, text, text, text) from public;
revoke all on function public.operations_payment_report_summary(date, date, uuid, text, text, text) from anon;
revoke all on function public.operations_order_export_rows(date, date, uuid, text, text, text, uuid, text, text, text, text, text) from public;
revoke all on function public.operations_order_export_rows(date, date, uuid, text, text, text, uuid, text, text, text, text, text) from anon;

grant execute on function public.operations_payment_report_rows(date, date, uuid, text, text, text, integer, integer) to authenticated;
grant execute on function public.operations_payment_report_summary(date, date, uuid, text, text, text) to authenticated;
grant execute on function public.operations_order_export_rows(date, date, uuid, text, text, text, uuid, text, text, text, text, text) to authenticated;


do $$
begin
  perform 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_order_export_rows'
    and pg_get_function_arguments(p.oid) like '%p_source_type text%'
    and pg_get_function_result(p.oid) like '%batch_total_paid numeric%'
    and pg_get_function_result(p.oid) like '%unallocated_batch_paid numeric%'
    and pg_get_functiondef(p.oid) like '%allocation_unknown%';

  if not found then
    raise exception 'operations_order_export_rows dry-run verification failed';
  end if;

  perform 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_payment_report_rows'
    and pg_get_functiondef(p.oid) like '%coalesce(po.delivery_type, ob.delivery_type) = ''home_delivery''%'
    and pg_get_functiondef(p.oid) not like '%source_type%home_delivery%';

  if not found then
    raise exception 'operations_payment_report_rows order_type classification verification failed';
  end if;

  perform 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_payment_report_summary'
    and pg_get_functiondef(p.oid) like '%coalesce(po.delivery_type, ob.delivery_type) = ''home_delivery''%'
    and pg_get_functiondef(p.oid) not like '%source_type%home_delivery%';

  if not found then
    raise exception 'operations_payment_report_summary order_type classification verification failed';
  end if;
end;
$$;

rollback;
