-- Use the report's authorized, filtered page as the source of daily verification transactions.
create or replace function public.operations_payment_report_reviews(
 p_start_date date, p_end_date date, p_branch_id uuid default null, p_payment_method text default null,
 p_order_type text default null, p_search text default null, p_page integer default 1, p_page_size integer default 25
) returns setof jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from public.employees where auth_user_id=auth.uid() and is_active and role='operations_manager') then
   raise exception 'Operations Manager access required' using errcode='42501';
 end if;
 return query
 select to_jsonb(r) || jsonb_build_object(
   'id',p.id,'order_id',o.id,'order_number',coalesce(o.order_number,r.order_number),
   'actual_payment_date',coalesce(p.actual_payment_date,(p.paid_at at time zone 'Asia/Kolkata')::date),
   'delivery_date',o.actual_delivery_date,'verified_at',p.verified_at,'verifier_name',v.employee_name,
   'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.recorded_at desc,h.id)
     from public.payment_review_events h where h.payment_id=p.id or (h.payment_id is null and h.order_id=o.id)), '[]'::jsonb))
 from public.operations_payment_report_rows(p_start_date,p_end_date,p_branch_id,p_payment_method,p_order_type,p_search,p_page,p_page_size) r
 join public.payments p on p.id=r.payment_id
 left join lateral (select x.id,x.order_number,x.actual_delivery_date from public.orders x
   where x.order_batch_id=r.order_batch_id and (x.id=p.order_id or (p.order_id is null and x.status<>'cancelled'))
   order by x.created_at,x.id limit 1) o on true
 left join public.employees v on v.id=p.verified_by
 order by r.payment_date desc,r.payment_id desc;
end $$;
revoke all on function public.operations_payment_report_reviews(date,date,uuid,text,text,text,integer,integer) from public,anon;
grant execute on function public.operations_payment_report_reviews(date,date,uuid,text,text,text,integer,integer) to authenticated;
