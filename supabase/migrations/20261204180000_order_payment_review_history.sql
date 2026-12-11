begin;

create index if not exists operations_payment_audit_order_idx on public.operations_payment_audit(order_id);
create index if not exists operations_payment_audit_payment_idx on public.operations_payment_audit(payment_id);

-- Derive the timeline from the original snapshots, including previously recorded reviews.
create or replace view public.payment_review_events with (security_invoker=true) as
select a.id, a.order_id, o.order_number, a.payment_id, a.recorded_at,
       coalesce(e.employee_name, e.employee_code, a.actor_id::text) as actor,
       changes.fields, a.payment_id is not null and a.after_value->>'verified_by' = a.actor_id::text
         and a.after_value->>'verified_at' is not null as verified
from public.operations_payment_audit a
join public.orders o on o.id=a.order_id
join public.employees e on e.id=a.actor_id
cross join lateral (
  select coalesce(jsonb_object_agg(label,jsonb_build_array(previous,current_value)), '{}'::jsonb) as fields
  from (values
    ('Payment type', a.before_value->>'payment_method', a.after_value->>'payment_method'),
    ('Paid date', coalesce(a.before_value->>'actual_payment_date', ((a.before_value->>'paid_at')::timestamptz at time zone 'Asia/Kolkata')::date::text),
                  coalesce(a.after_value->>'actual_payment_date', ((a.after_value->>'paid_at')::timestamptz at time zone 'Asia/Kolkata')::date::text)),
    ('Delivery date', a.before_value->>'actual_delivery_date', a.after_value->>'actual_delivery_date')
  ) f(label,previous,current_value) where previous is distinct from current_value
) changes;
revoke all on public.payment_review_events from public, anon, authenticated;

-- The existing summary functions enforce employee and branch access before returning a batch.
create or replace function public.order_details_payment_review(p_id uuid, p_service_order boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare summary jsonb; history jsonb;
begin
 if p_service_order then
   select to_jsonb(s) into strict summary from public.get_service_order_payment_summary(p_id) s;
 else
   select to_jsonb(s) into strict summary from public.get_order_batch_payment_summary(p_id) s;
 end if;
 select coalesce(jsonb_agg(to_jsonb(h) order by h.recorded_at desc,h.id),'[]') into history
 from public.payment_review_events h
 where h.order_id in (select o.id from public.orders o where o.order_batch_id=(summary->>'order_batch_id')::uuid
                      and (not p_service_order or o.id=p_id))
 or h.payment_id in (select (p->>'payment_id')::uuid from jsonb_array_elements(summary->'payments') p);
 return summary || jsonb_build_object('history',history);
end $$;
revoke all on function public.order_details_payment_review(uuid,boolean) from public,anon;
grant execute on function public.order_details_payment_review(uuid,boolean) to authenticated;

-- Attach history to the current page only, after the list's existing permission and search checks.
do $migration$
declare
 target regprocedure := 'public.operations_payment_management_list(text,text,uuid,integer)'::regprocedure;
 source text := pg_get_functiondef(target);
 needle text := 'select jsonb_agg(to_jsonb(x)) from (select * from matching';
begin
 if strpos(source,'public.payment_review_events')>0 then return; end if;
 if strpos(source,needle)=0 then raise exception 'Unexpected payment list definition'; end if;
 execute replace(source,needle,$patch$select jsonb_agg(to_jsonb(x) || jsonb_build_object('history',
   (select coalesce(jsonb_agg(to_jsonb(h) order by h.recorded_at desc,h.id),'[]') from public.payment_review_events h
    where h.payment_id=x.id or (h.payment_id is null and h.order_id=x.order_id))) order by x.created_at desc,x.id)
   from (select * from matching$patch$);
end $migration$;

commit;
