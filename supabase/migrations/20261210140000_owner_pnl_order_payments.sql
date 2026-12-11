begin;

create or replace function public.owner_pnl_order_payments(p_from date default '2026-12-01')
returns table(
  id uuid,
  entry_date date,
  paid_at timestamptz,
  branch_id uuid,
  amount_paise bigint,
  payment_method text,
  order_number text,
  customer_name text
)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_from date := greatest(coalesce(p_from, '2026-12-01'::date), '2026-12-01'::date);
begin
  if auth.uid() is null or not public.is_active_owner() then
    raise exception 'Active Owner access required'
      using errcode = '42501';
  end if;

  return query
  select
    p.id,
    (coalesce(p.paid_at, p.created_at) at time zone 'Asia/Kolkata')::date as entry_date,
    coalesce(p.paid_at, p.created_at) as paid_at,
    coalesce(p.branch_id, ob.branch_id, o.branch_id) as branch_id,
    round(p.amount * 100)::bigint as amount_paise,
    p.payment_method,
    coalesce(
      o.order_number,
      (
        select string_agg(co.order_number, ', ' order by co.created_at, co.order_number)
        from public.orders co
        where co.order_batch_id = ob.id
          and co.status <> 'cancelled'
          and co.order_number is not null
      ),
      ob.batch_number
    ) as order_number,
    c.customer_name
  from public.payments p
  left join public.orders o on o.id = p.order_id
  left join public.order_batches ob on ob.id = coalesce(p.order_batch_id, o.order_batch_id)
  left join public.customers c on c.id = coalesce(ob.customer_id, o.customer_id)
  where p.is_voided = false
    and p.amount > 0
    and (coalesce(p.paid_at, p.created_at) at time zone 'Asia/Kolkata')::date >= v_from
    and (ob.id is null or ob.status <> 'cancelled')
    and (o.id is null or o.status <> 'cancelled')
  order by coalesce(p.paid_at, p.created_at) desc;
end;
$function$;

revoke all on function public.owner_pnl_order_payments(date) from public, anon;
grant execute on function public.owner_pnl_order_payments(date) to authenticated, service_role;

commit;
