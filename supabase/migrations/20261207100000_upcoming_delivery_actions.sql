create or replace function public.operations_upcoming_deliveries(
  p_branch uuid default null, p_service uuid default null, p_stage text default null,
  p_priority text default null, p_search text default null, p_page integer default 0, p_size integer default 25
) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  page_size integer := least(greatest(coalesce(p_size,25),0),100);
  result jsonb;
begin
  if not exists (select 1 from employees where auth_user_id=auth.uid() and is_active and role='operations_manager') then
    raise exception 'Operations Manager access required' using errcode='42501';
  end if;
  with due as materialized (
    select v.order_id,v.order_batch_id,v.order_number,v.customer_name,v.branch_name,v.service_name,v.current_stage_name,
           v.current_stage,v.customer_mobile,o.status as order_status,
           coalesce(o.expected_delivery_at,b.expected_delivery_at) as expected_at
    from operations_manager_orders_view v
    join orders o on o.id=v.order_id
    join order_batches b on b.id=o.order_batch_id
    where o.delivered_at is null and o.cancelled_at is null
      and coalesce(o.current_stage,'') not in ('delivered','completed','cancelled')
      and coalesce(o.expected_delivery_at,b.expected_delivery_at) >= (today::timestamp at time zone 'Asia/Kolkata')
      and coalesce(o.expected_delivery_at,b.expected_delivery_at) < ((today+3)::timestamp at time zone 'Asia/Kolkata')
      and (p_branch is null or v.current_location_branch_id=p_branch)
      and (p_service is null or v.service_id=p_service)
      and (p_stage is null or lower(replace(p_stage,'_',' ')) in
        (lower(replace(v.current_stage,'_',' ')),lower(replace(v.current_stage_name,'_',' '))))
      and (p_priority is null or v.priority=p_priority)
      and (p_search is null or position(lower(trim(p_search)) in lower(concat_ws(' ',v.order_number,v.customer_name)))>0)
  )
  select jsonb_build_object('from_date',today,'through_date',today+2,'count',(select count(*) from due),
    'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.expected_at,r.order_number,r.order_id) from
      (select * from due order by expected_at,order_number,order_id limit page_size
       offset (greatest(coalesce(p_page,0),0)::bigint*page_size)) r),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.operations_upcoming_deliveries(uuid,uuid,text,text,text,integer,integer) from public,anon;
grant execute on function public.operations_upcoming_deliveries(uuid,uuid,text,text,text,integer,integer) to authenticated;
