create or replace function public.operations_global_order_search(
  p_search text,
  p_limit integer default 30
)
returns table (
  result_type text,
  is_historical boolean,
  order_id uuid,
  order_batch_id uuid,
  order_number text,
  batch_number text,
  customer_name text,
  customer_mobile text,
  customer_alternate_mobile text,
  branch_id uuid,
  branch_name text,
  service_code text,
  service_name text,
  current_stage text,
  order_status text,
  batch_status text,
  total_pieces integer,
  grand_total numeric,
  total_paid numeric,
  balance_amount numeric,
  order_date date,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_employee public.employees;
  v_search text := nullif(btrim(p_search), '');
  v_digits text;
  v_is_phone_search boolean;
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  if auth.uid() is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  if v_search is null or char_length(v_search) < 2 then
    raise exception 'global order search requires at least two characters'
      using errcode = '22023';
  end if;

  v_digits := nullif(regexp_replace(v_search, '[^0-9]', '', 'g'), '');
  v_is_phone_search := v_search ~ '^[0-9[:space:]+()/-]+$';

  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true
  limit 1;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  return query
  with matched_orders as (
    select
      case
        when o.order_number = v_search or ob.batch_number = v_search then 0
        when o.order_number ilike v_search || '%' or ob.batch_number ilike v_search || '%' then 1
        when c.customer_name ilike v_search || '%' then 2
        else 3
      end as match_rank,
      (ip.order_batch_id is not null) as is_historical,
      o.id as order_id,
      ob.id as order_batch_id,
      o.order_number,
      ob.batch_number,
      c.customer_name,
      c.mobile as customer_mobile,
      c.alternate_mobile as customer_alternate_mobile,
      ob.branch_id,
      b.branch_name,
      o.service_code_snapshot as service_code,
      o.service_name_snapshot as service_name,
      o.current_stage,
      o.status as order_status,
      ob.status as batch_status,
      coalesce(nullif(o.total_dress_count, 0), ob.total_pieces, 0)::integer as total_pieces,
      coalesce(ob.grand_total, o.total_amount, 0)::numeric as grand_total,
      coalesce(ob.total_paid, o.paid_amount, 0)::numeric as total_paid,
      coalesce(ob.balance_amount, o.balance_amount, 0)::numeric as balance_amount,
      ob.order_date,
      ob.created_at
    from public.orders o
    join public.order_batches ob on ob.id = o.order_batch_id
    join public.customers c on c.id = ob.customer_id
    join public.branches b on b.id = ob.branch_id
    left join public.order_import_provenance ip
      on ip.order_batch_id = ob.id
     and ip.source_system = 'fabklean'
     and ip.import_batch = 'fabklean-history-20260908'
    where (
      o.order_number ilike '%' || v_search || '%'
      or ob.batch_number ilike '%' || v_search || '%'
      or c.customer_name ilike '%' || v_search || '%'
      or (
        v_is_phone_search
        and v_digits is not null
        and (
          regexp_replace(coalesce(c.mobile, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
          or regexp_replace(coalesce(c.alternate_mobile, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
          or regexp_replace(coalesce(c.normalized_mobile, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
          or regexp_replace(coalesce(c.alternate_mobile_normalized, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
        )
      )
    )
  ),
  limited_rows as (
    select
      *,
      count(*) over () as result_count
    from matched_orders
    order by match_rank, is_historical, order_date desc nulls last, created_at desc, order_number
    limit v_limit
  )
  select
    case when lr.is_historical then 'historical' else 'current' end,
    lr.is_historical,
    lr.order_id,
    lr.order_batch_id,
    lr.order_number,
    lr.batch_number,
    lr.customer_name,
    lr.customer_mobile,
    lr.customer_alternate_mobile,
    lr.branch_id,
    lr.branch_name,
    lr.service_code,
    lr.service_name,
    lr.current_stage,
    lr.order_status,
    lr.batch_status,
    lr.total_pieces,
    lr.grand_total,
    lr.total_paid,
    lr.balance_amount,
    lr.order_date,
    lr.created_at,
    lr.result_count
  from limited_rows lr
  order by lr.match_rank, lr.is_historical, lr.order_date desc nulls last, lr.created_at desc, lr.order_number;
end;
$$;

revoke all on function public.operations_global_order_search(text, integer) from public, anon;
grant execute on function public.operations_global_order_search(text, integer) to authenticated;
