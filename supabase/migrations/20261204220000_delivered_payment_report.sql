create or replace function public.operations_delivered_payment_reviews(
 p_start_date date, p_end_date date, p_branch_id uuid default null, p_payment_method text default null,
 p_order_type text default null, p_search text default null, p_page integer default 1, p_page_size integer default 25
) returns setof jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from employees where auth_user_id=auth.uid() and is_active and role='operations_manager') then
   raise exception 'Operations Manager access required' using errcode='42501';
 end if;
 if p_start_date is null or p_end_date is null or p_end_date<p_start_date then raise exception 'Invalid delivery date range'; end if;
 return query
 with deliveries as (
   select o.id,o.order_batch_id,o.order_number,b.branch_name,c.customer_name,
     coalesce(o.actual_delivery_date,(o.delivered_at at time zone 'Asia/Kolkata')::date,
              ob.actual_delivery_date,(ob.delivered_at at time zone 'Asia/Kolkata')::date) delivery_date
   from orders o join order_batches ob on ob.id=o.order_batch_id
   join branches b on b.id=o.branch_id join customers c on c.id=o.customer_id
   where o.cancelled_at is null and o.status<>'cancelled'
     and (o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null)
     and (p_branch_id is null or o.branch_id=p_branch_id)
     and (p_order_type is null or p_order_type=case when coalesce(o.delivery_type,ob.delivery_type)='home_delivery' then 'home_delivery' else 'shop_order' end)
     and (p_search is null or concat_ws(' ',o.order_number,ob.batch_number,c.customer_name) ilike '%'||trim(p_search)||'%')
 ), page_rows as (
   select d.id order_id,d.order_number,d.branch_name,d.customer_name,d.delivery_date,p.id payment_id,
     p.order_id is null and p.id is not null batch_payment,coalesce(p.id,d.id) id,
     p.payment_method,p.amount,coalesce(p.actual_payment_date,(p.paid_at at time zone 'Asia/Kolkata')::date) actual_payment_date,
     p.verified_at,v.employee_name verifier_name,count(*) over() total_count
   from deliveries d left join payments p on p.order_batch_id=d.order_batch_id and not p.is_voided and
     (p.order_id=d.id or (p.order_id is null and d.id=(select o.id from orders o where o.order_batch_id=d.order_batch_id
       and o.status<>'cancelled' order by o.created_at,o.id limit 1)))
   left join employees v on v.id=p.verified_by
   where d.delivery_date between p_start_date and p_end_date and (p_payment_method is null or p.payment_method=p_payment_method)
   order by d.delivery_date desc,d.id,p.id limit least(greatest(p_page_size,1),1000)
   offset ((greatest(p_page,1)-1)::bigint*least(greatest(p_page_size,1),1000))
 )
 select to_jsonb(r)||jsonb_build_object('history',coalesce((select jsonb_agg(to_jsonb(h) order by h.recorded_at desc,h.id)
   from payment_review_events h where h.payment_id=r.payment_id or (h.payment_id is null and h.order_id=r.order_id)), '[]'))
 from page_rows r order by r.delivery_date desc,r.order_id,r.payment_id;
end $$;
revoke all on function public.operations_delivered_payment_reviews(date,date,uuid,text,text,text,integer,integer) from public,anon;
grant execute on function public.operations_delivered_payment_reviews(date,date,uuid,text,text,text,integer,integer) to authenticated;
