begin;
alter table public.payments add column if not exists actual_payment_date date;
alter table public.payments add column if not exists verified_at timestamptz;
alter table public.payments add column if not exists verified_by uuid references public.employees(id);
create table if not exists public.operations_payment_audit (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id),
 payment_id uuid references public.payments(id), actor_id uuid not null references public.employees(id),
 recorded_at timestamptz not null default now(), reason text not null, before_value jsonb, after_value jsonb
);
alter table public.operations_payment_audit enable row level security;
revoke all on public.operations_payment_audit from anon, authenticated;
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
   if o.delivered_at is null then raise exception 'Only delivered orders can have delivery dates corrected'; end if;
   update public.orders set actual_delivery_date=p_delivery_date,updated_at=now() where id=o.id;
   insert into public.operations_payment_audit(order_id,actor_id,reason,before_value,after_value) values(o.id,e.id,p_reason,jsonb_build_object('actual_delivery_date',o.actual_delivery_date),jsonb_build_object('actual_delivery_date',p_delivery_date));
  end if;
 end if;
 return jsonb_build_object('order',(select to_jsonb(x) from (select id,actual_delivery_date,delivered_at from public.orders where id=o.id)x),
 'payments',coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_at) from (select id,amount,payment_method,paid_at,created_at,actual_payment_date,verified_at,verified_by,updated_at,order_id from public.payments where order_batch_id=o.order_batch_id and (order_id=o.id or order_id is null) and not is_voided)x),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(x) order by recorded_at desc) from public.operations_payment_audit x where order_id=o.id),'[]'::jsonb));
end $$;
revoke all on function public.operations_manage_payment(uuid,uuid,text,date,date,boolean,text,boolean) from public,anon;
grant execute on function public.operations_manage_payment(uuid,uuid,text,date,date,boolean,text,boolean) to authenticated;
commit;
