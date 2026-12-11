begin;
create function public.owner_finance_comparison(p_end date,p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare start_day date; end_day date; sales bigint; collections bigint;
begin
 perform public.owner_finance_actor();
 if p_end is null then raise exception 'Comparison date required'; end if;
 if p_branch is not null and not exists(select 1 from branches where id=p_branch and is_active) then raise exception 'Unknown comparison branch'; end if;
 start_day:=(date_trunc('month',p_end)-interval '1 month')::date;
 end_day:=least(start_day+extract(day from p_end)::int-1,date_trunc('month',p_end)::date-1);
 select coalesce(sum(round(coalesce(nullif(o.final_total,0),nullif(o.total_amount,0),0)*100)),0)::bigint into sales
 from orders o join order_batches ob on ob.id=o.order_batch_id
 where o.cancelled_at is null and o.status<>'cancelled' and (p_branch is null or o.branch_id=p_branch)
   and (o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null)
   and coalesce(o.actual_delivery_date,(o.delivered_at at time zone 'Asia/Kolkata')::date,ob.actual_delivery_date,(ob.delivered_at at time zone 'Asia/Kolkata')::date) between start_day and end_day;
 select coalesce(sum(round(amount*100)),0)::bigint into collections from payments
 where not is_voided and (p_branch is null or branch_id=p_branch)
   and coalesce(actual_payment_date,(paid_at at time zone 'Asia/Kolkata')::date) between start_day and end_day;
 return jsonb_build_object('start',start_day,'end',end_day,'sales',sales,'collections',collections);
end $$;
revoke all on function public.owner_finance_comparison(date,uuid) from public,anon;
grant execute on function public.owner_finance_comparison(date,uuid) to authenticated;
commit;
