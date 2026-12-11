begin;

create or replace function public.operations_delivery_person_orders()
returns table(
  id uuid,
  batch_number text,
  order_date date,
  created_at timestamptz,
  delivered_at timestamptz,
  actual_delivery_date date,
  delivery_type text,
  status text,
  payment_status text,
  grand_total numeric,
  total_pieces integer,
  notes text,
  branch_id uuid,
  branch_name text,
  customer_name text,
  customer_mobile text,
  order_numbers jsonb,
  services_summary text,
  orders_pieces integer,
  orders_total numeric,
  effective_delivery_at timestamptz
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
begin
  v_auth_user_id := auth.uid();
  if v_auth_user_id is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
    and e.is_active = true
  limit 1;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  return query
  select
    ob.id,
    ob.batch_number,
    ob.order_date,
    ob.created_at,
    ob.delivered_at,
    ob.actual_delivery_date,
    ob.delivery_type,
    ob.status,
    ob.payment_status,
    ob.grand_total,
    ob.total_pieces,
    ob.notes,
    ob.branch_id,
    coalesce(b.branch_name, 'Branch') as branch_name,
    coalesce(c.customer_name, 'Customer') as customer_name,
    coalesce(c.mobile, '') as customer_mobile,
    coalesce(
      jsonb_agg(o.order_number order by o.created_at, o.order_number)
        filter (where o.id is not null and o.order_number is not null),
      '[]'::jsonb
    ) as order_numbers,
    coalesce(
      string_agg(distinct o.service_name_snapshot, ', ')
        filter (where o.id is not null and o.service_name_snapshot is not null),
      ''
    ) as services_summary,
    coalesce(ob.total_pieces, 0)::integer as orders_pieces,
    coalesce(ob.grand_total, 0)::numeric(12, 2) as orders_total,
    coalesce(
      ob.actual_delivery_date::timestamptz,
      max(o.actual_delivery_date)::timestamptz,
      ob.delivered_at,
      max(o.delivered_at),
      ob.order_date::timestamptz,
      ob.created_at
    ) as effective_delivery_at
  from public.order_batches ob
  left join public.customers c on c.id = ob.customer_id
  left join public.branches b on b.id = ob.branch_id
  left join public.orders o on o.order_batch_id = ob.id and o.status <> 'cancelled'
  where ob.status <> 'cancelled'
    and (
      ob.delivery_type = 'home_delivery'
      or coalesce(ob.notes, '') ilike '%[Delivery Person:%'
    )
  group by
    ob.id,
    ob.batch_number,
    ob.order_date,
    ob.created_at,
    ob.delivered_at,
    ob.actual_delivery_date,
    ob.delivery_type,
    ob.status,
    ob.payment_status,
    ob.grand_total,
    ob.total_pieces,
    ob.notes,
    ob.branch_id,
    b.branch_name,
    c.customer_name,
    c.mobile
  order by ob.delivered_at desc nulls last, ob.created_at desc
  limit 500;
end;
$function$;

revoke all on function public.operations_delivery_person_orders() from public, anon;
grant execute on function public.operations_delivery_person_orders() to authenticated, service_role;

commit;
