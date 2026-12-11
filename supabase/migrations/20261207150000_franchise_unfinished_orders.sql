create or replace function public.operations_franchise_orders(p_page integer default 0,p_size integer default 25)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  page_size integer := least(greatest(coalesce(p_size,25),0),100);
  result jsonb;
begin
  if not exists (select 1 from employees where auth_user_id=auth.uid() and is_active and role='operations_manager') then
    raise exception 'Operations Manager access required' using errcode='42501';
  end if;

  with franchise as materialized (
    select o.id,o.created_at
    from orders o join order_batches b on b.id=o.order_batch_id
    join branches br on br.id=b.branch_id
    where br.branch_code='KB'
      and b.cancelled_at is null and b.status not in ('completed','delivered','cancelled')
      and o.delivered_at is null and o.cancelled_at is null
      and o.status not in ('ready','ready_for_delivery','completed','delivered','cancelled')
      and coalesce(o.current_stage,'') not in ('ready','ready_for_delivery','completed','delivered','cancelled')
  ), page as (
    select id,created_at from franchise order by created_at desc,id
    limit page_size offset greatest(coalesce(p_page,0),0)::bigint * page_size
  ), details as (
    select o.id as order_id,o.order_batch_id,o.order_number,c.customer_name,br.branch_name,
           coalesce(s.service_name,o.service_name_snapshot) as service_name,
           coalesce(o.current_stage,o.status) as stage,o.created_at
    from page p join orders o on o.id=p.id join order_batches b on b.id=o.order_batch_id
    join branches br on br.id=b.branch_id left join customers c on c.id=o.customer_id
    left join services s on s.id=o.service_id
  )
  select jsonb_build_object('count',(select count(*) from franchise),'rows',
    coalesce(jsonb_agg(to_jsonb(d) order by d.created_at desc,d.order_id),'[]'::jsonb))
  into result from details d;
  return result;
end $$;
revoke all on function public.operations_franchise_orders(integer,integer) from public,anon;
grant execute on function public.operations_franchise_orders(integer,integer) to authenticated;
