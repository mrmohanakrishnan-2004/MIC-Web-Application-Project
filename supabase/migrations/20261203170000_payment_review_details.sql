begin;
create or replace function public.operations_manage_payment(p_order_id uuid, p_payment_id uuid default null,
 p_method text default null, p_payment_date date default null, p_delivery_date date default null,
 p_verify boolean default false, p_reason text default null, p_save boolean default false)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare e public.employees; o public.orders; p public.payments; old_value jsonb; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
 select * into e from public.employees where auth_user_id=auth.uid() and is_active=true limit 1;
 if e.id is null or e.role <> 'operations_manager' then raise exception 'Operations Manager access required' using errcode='42501'; end if;
 select * into o from public.orders where id=p_order_id for update;
 if not found then raise exception 'Order not found'; end if;
 if p_save then
  if nullif(trim(p_reason),'') is null then raise exception 'Correction reason required'; end if;
  if p_payment_date>today or p_delivery_date>today then raise exception 'Future dates are not allowed'; end if;
  if p_payment_id is not null then
   select * into p from public.payments where id=p_payment_id and order_batch_id=o.order_batch_id and (order_id=o.id or order_id is null) and not is_voided for update;
   if not found then raise exception 'Active payment does not belong to this order'; end if;
   if p_method is null or p_method not in ('cash','upi','card','bank_transfer','other') or p_payment_date is null then raise exception 'Payment method and date required'; end if;
   old_value:=to_jsonb(p);
   update public.payments set payment_method=p_method, actual_payment_date=p_payment_date,
    verified_at=case when p_verify then now() when payment_method is distinct from p_method or coalesce(actual_payment_date,(paid_at at time zone 'Asia/Kolkata')::date) is distinct from p_payment_date then null else verified_at end,
    verified_by=case when p_verify then e.id when payment_method is distinct from p_method or coalesce(actual_payment_date,(paid_at at time zone 'Asia/Kolkata')::date) is distinct from p_payment_date then null else verified_by end,
    updated_at=now() where id=p.id returning * into p;
   insert into public.operations_payment_audit(order_id,payment_id,actor_id,reason,before_value,after_value) values(o.id,p.id,e.id,p_reason,old_value,to_jsonb(p));
  end if;
  if p_delivery_date is not null and p_delivery_date is distinct from o.actual_delivery_date then
   update public.orders set actual_delivery_date=p_delivery_date,updated_at=now() where id=o.id;
   insert into public.operations_payment_audit(order_id,actor_id,reason,before_value,after_value) values(o.id,e.id,p_reason,jsonb_build_object('actual_delivery_date',o.actual_delivery_date),jsonb_build_object('actual_delivery_date',p_delivery_date));
  end if;
 end if;
 return jsonb_build_object('order',(select to_jsonb(x) from (select id,actual_delivery_date,delivered_at from public.orders where id=o.id)x),
 'payments',coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_at) from (select id,amount,payment_method,paid_at,created_at,actual_payment_date,verified_at,verified_by,(select employee_name from public.employees where id=payments.verified_by) as verifier_name,updated_at,order_id from public.payments where order_batch_id=o.order_batch_id and (order_id=o.id or order_id is null) and not is_voided)x),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(x) order by recorded_at desc) from public.operations_payment_audit x where order_id=o.id),'[]'::jsonb));
end $$;

create or replace function public.operations_payment_management_list(p_search text default '', p_status text default 'all', p_branch uuid default null, p_page integer default 0)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if not exists(select 1 from employees where auth_user_id=auth.uid() and is_active and role='operations_manager') then raise exception 'Operations Manager access required' using errcode='42501'; end if;
 if p_status not in ('all','pending','verified') then raise exception 'Invalid status'; end if;
 with filtered as materialized (
 select p.id,p.amount,p.payment_method,p.verified_at,(select employee_name from employees where id=p.verified_by) as verifier_name,coalesce(p.actual_payment_date,(p.paid_at at time zone 'Asia/Kolkata')::date) as actual_payment_date,p.created_at,p.updated_at,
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

commit;
