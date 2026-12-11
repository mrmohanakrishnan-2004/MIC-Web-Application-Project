create or replace function public.operations_payment_management_list(p_search text default '', p_status text default 'all', p_branch uuid default null, p_page integer default 0)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if not exists(select 1 from employees where auth_user_id=auth.uid() and is_active and role='operations_manager') then raise exception 'Operations Manager access required' using errcode='42501'; end if;
 if p_status not in ('all','pending','verified') then raise exception 'Invalid status'; end if;
 with filtered as materialized (
 select p.id,p.amount,p.payment_method,p.verified_at,p.actual_payment_date,p.created_at,p.updated_at,
 coalesce(o.id,first_order.id) as order_id,coalesce(o.order_number,first_order.order_number,ob.batch_number) as order_number,
 ob.batch_number,c.customer_name,b.branch_name,b.id as branch_id,
 coalesce(o.actual_delivery_date,first_order.actual_delivery_date) as delivery_date
 from payments p join order_batches ob on ob.id=p.order_batch_id
 join customers c on c.id=ob.customer_id join branches b on b.id=ob.branch_id
 left join orders o on o.id=p.order_id
 left join lateral(select id,order_number,actual_delivery_date from orders where order_batch_id=ob.id and status<>'cancelled' order by created_at,id limit 1) first_order on p.order_id is null
 where not p.is_voided and (p_branch is null or b.id=p_branch)
 and (nullif(trim(p_search),'') is null or concat_ws(' ',o.order_number,first_order.order_number,ob.batch_number,c.customer_name,b.branch_name,b.branch_code) ilike '%'||trim(p_search)||'%')
 ), summary as (select count(*) as total,count(*) filter(where verified_at is not null) as verified,count(*) filter(where verified_at is null) as pending,coalesce(sum(amount) filter(where verified_at is not null),0) as verified_amount from filtered),
 matching as (select * from filtered where p_status='all' or (p_status='pending' and verified_at is null) or (p_status='verified' and verified_at is not null))
 select jsonb_build_object('summary',(select to_jsonb(s) from summary s),'count',(select count(*) from matching),'rows',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from matching order by created_at desc,id limit 25 offset greatest(p_page,0)*25)x),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.operations_payment_management_list(text,text,uuid,integer) from public,anon;
grant execute on function public.operations_payment_management_list(text,text,uuid,integer) to authenticated;
