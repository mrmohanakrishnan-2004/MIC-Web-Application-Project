begin;
-- Aggregate historical receipts once instead of scanning a materialized payment
-- ledger separately for each order. Preserve the Owner gate and cutoff rules.
create or replace function public.owner_finance_read(p_start date,p_end date) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 perform public.owner_finance_actor();
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>366 then raise exception 'Select a date range of at most 367 days'; end if;
 if (select count(*) from orders o join order_batches ob on ob.id=o.order_batch_id where o.cancelled_at is null and o.status not in ('draft','cancelled') and coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date)<=p_end)>20000 then
   raise exception 'The ledger exceeds the interactive report limit; a server export is required';
 end if;
 with order_base as (
   select o.id,o.order_number,o.order_batch_id,o.branch_id,b.branch_name,
    coalesce(nullif(o.final_total,0),nullif(o.total_amount,0),0) as billed,
    case when o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null then
      coalesce(o.actual_delivery_date,(o.delivered_at at time zone 'Asia/Kolkata')::date,ob.actual_delivery_date,(ob.delivered_at at time zone 'Asia/Kolkata')::date) end as fulfilled_date,
    coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date) as order_date,
    coalesce(o.total_dress_count,0) as pieces,
    (o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null) as is_fulfilled
   from orders o join order_batches ob on ob.id=o.order_batch_id join branches b on b.id=o.branch_id
   where o.cancelled_at is null and o.status not in ('draft','cancelled') and coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date)<=p_end
 ), payment_base as materialized (
   select p.id,p.order_batch_id,p.order_id,p.branch_id,p.amount,p.payment_method,
     coalesce(p.actual_payment_date,(p.paid_at at time zone 'Asia/Kolkata')::date) as business_date
   from payments p where not p.is_voided
     and coalesce(p.actual_payment_date,(p.paid_at at time zone 'Asia/Kolkata')::date)<=p_end
 ), batch_payments as (
   select order_batch_id,sum(round(amount*100))::bigint paid_paise,
     coalesce(sum(round(amount*100)) filter(where order_id is null),0)::bigint unallocated_paise
   from payment_base group by order_batch_id
 ), direct_payments as (
   select order_id,sum(round(amount*100))::bigint paid_paise from payment_base where order_id is not null group by order_id
 ), order_ledger as (
   select o.id,o.order_number,o.order_batch_id,o.branch_id,o.branch_name,round(o.billed*100)::bigint billed_paise,
    o.fulfilled_date,o.order_date,o.pieces,o.is_fulfilled,coalesce(bp.paid_paise,0) batch_paid_paise,
    round(sum(o.billed) over(partition by o.order_batch_id)*100)::bigint batch_billed_paise,
    row_number() over(partition by o.order_batch_id order by o.id) batch_position,
    coalesce(dp.paid_paise,0) direct_paid_paise,coalesce(bp.unallocated_paise,0) unallocated_paid_paise
   from order_base o left join batch_payments bp on bp.order_batch_id=o.order_batch_id
    left join direct_payments dp on dp.order_id=o.id
 )
 select jsonb_build_object(
  'branches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',branch_name) order by branch_name) from branches where is_active),'[]'::jsonb),
  'employees',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',employee_name,'role',role,'branch_id',branch_id,'active',is_active,'created_date',(created_at at time zone 'Asia/Kolkata')::date) order by employee_name) from employees),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(to_jsonb(o) order by o.order_date,o.id) from order_ledger o),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'batch_id',p.order_batch_id,'order_id',p.order_id,'branch_id',p.branch_id,'date',p.business_date,'amount_paise',round(p.amount*100)::bigint,'method',p.payment_method) order by p.business_date,p.id)
    from payment_base p where p.business_date>=p_start),'[]'::jsonb),
  'expenses',coalesce((select jsonb_agg(to_jsonb(e)-'request_payload' order by e.period_start,e.created_at) from owner_finance_expenses e where e.period_start<=p_end and e.period_end>=p_start),'[]'::jsonb),
  'pieces',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('paid_paise',coalesce((select sum(amount_paise) from owner_finance_payouts where piece_id=r.id),0)) order by r.work_date,r.id) from owner_finance_pieces r where r.work_date between p_start and p_end),'[]'::jsonb),
  'coverage',coalesce((select jsonb_agg(to_jsonb(c)) from owner_finance_coverage c where month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date),'[]'::jsonb),
  'periods',coalesce((select jsonb_agg(jsonb_build_object('month',p.month,'closed',p.closed,'changed_at',p.changed_at)) from owner_finance_periods p where month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date),'[]'::jsonb),
  'accounting_note','Sales use fulfilled service-order final totals after discounts. GST and revenue credit notes are not itemized in the existing schema; no tax or credit amount is invented. Collections use non-voided payments by corrected payment date in India time. Outstanding is computed once per batch; branch attribution follows billed proportions and is labeled allocated. Period closes lock these finance registers and retain an audit snapshot. Order/payment corrections elsewhere can still change this live report; reopen and review the month after source corrections.'
 ) into result;
 return result;
end $$;
commit;
