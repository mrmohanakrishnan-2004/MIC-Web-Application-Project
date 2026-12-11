-- Restrict the dashboard summary to active operations roles.
-- The return contract and dashboard calculations intentionally match the latest
-- operations_manager_dashboard_summary definition.

create or replace function public.operations_manager_dashboard_summary(
  p_branch_id uuid default null,
  p_date_scope text default 'all',
  p_service text default null,
  p_stage text default null,
  p_priority text default null,
  p_search text default null
)
returns table(
  received bigint,
  in_process bigint,
  waiting_washing bigint,
  waiting_ironing bigint,
  ready bigint,
  delayed bigint,
  requested_transfer bigint,
  total bigint,
  stages jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.is_active
      and e.role in ('owner', 'admin', 'operations_manager')
  ) then
    raise exception 'Operations dashboard access denied' using errcode = '42501';
  end if;

  return query
  with local_clock as (
    select (now() at time zone 'Asia/Kolkata')::date as local_day
  ),
  unscoped as materialized (
    select
      o.order_id, o.order_batch_id, o.order_number, o.customer_id,
      o.customer_name, o.branch_id, o.branch_code, o.branch_name,
      o.service_id, o.service_code, o.service_name, o.confirmed_at,
      o.handed_over_at, o.acknowledged_at, o.delivery_type, o.is_express,
      o.express_charge_total, o.transfer_status, o.transfer_reference_at,
      o.current_stage, o.current_stage_name, o.stage_started_at, o.stage_id,
      o.elapsed_minutes, o.is_transfer_overdue, o.total_garments,
      o.expected_duration_minutes, o.is_waiting_too_long,
      o.assigned_staff_id, o.assigned_staff_name, o.responsible_employee_name,
      o.expected_delivery_at, o.is_delayed, o.priority,
      lower(regexp_replace(coalesce(nullif(o.current_stage, ''), o.current_stage_name, ''), '[_-]+', ' ', 'g')) as normalized_stage,
      case
        when o.transfer_status in ('received_at_main_branch', 'received') then
          coalesce(o.transfer_reference_at, o.acknowledged_at, o.handed_over_at)
        else coalesce(o.stage_started_at, o.confirmed_at, o.transfer_reference_at,
                      o.acknowledged_at, o.handed_over_at, o.expected_delivery_at)
      end as sort_timestamp
    from public.operations_manager_orders_view o
    cross join local_clock lc
    where (p_service is null or p_service = '' or position(lower(p_service) in lower(coalesce(o.service_id::text, '') || ' ' || coalesce(o.service_code, '') || ' ' || coalesce(o.service_name, ''))) > 0)
      and (p_stage is null or p_stage = '' or lower(regexp_replace(coalesce(nullif(o.current_stage, ''), o.current_stage_name, ''), '[_-]+', ' ', 'g')) = lower(regexp_replace(p_stage, '[_-]+', ' ', 'g')))
      and (p_priority is null or p_priority = '' or o.priority = p_priority)
      and (p_search is null or p_search = '' or position(lower(p_search) in lower(coalesce(o.order_number, '') || ' ' || coalesce(o.customer_name, ''))) > 0)
      and (p_date_scope is distinct from 'today' or (
        (case when o.transfer_status in ('received_at_main_branch', 'received') then coalesce(o.transfer_reference_at, o.acknowledged_at, o.handed_over_at) else coalesce(o.stage_started_at, o.confirmed_at, o.transfer_reference_at, o.acknowledged_at, o.handed_over_at, o.expected_delivery_at) end) is not null
        and ((case when o.transfer_status in ('received_at_main_branch', 'received') then coalesce(o.transfer_reference_at, o.acknowledged_at, o.handed_over_at) else coalesce(o.stage_started_at, o.confirmed_at, o.transfer_reference_at, o.acknowledged_at, o.handed_over_at, o.expected_delivery_at) end at time zone 'Asia/Kolkata')::date = lc.local_day)
      ))
  ),
  summary_batch_ids as materialized (
    select distinct u.order_batch_id from unscoped u where p_branch_id is not null
  ),
  summary_batch_locations as materialized (
    select bi.order_batch_id, public.branch_transfer_current_location_branch_id(bi.order_batch_id) as current_location_branch_id
    from summary_batch_ids bi
  ),
  filtered as materialized (
    select u.* from unscoped u
    left join summary_batch_locations bl on bl.order_batch_id = u.order_batch_id
    where p_branch_id is null or bl.current_location_branch_id = p_branch_id
  ),
  classified as materialized (
    select f.*,
      (f.normalized_stage = 'received') as is_received_queue,
      (((f.normalized_stage like '%sorting%' or f.normalized_stage like '%tagging%' or f.normalized_stage like '%waiting for washing%' or f.normalized_stage like '%washing%' or f.normalized_stage like '%drying%' or f.normalized_stage like '%waiting for ironing%' or f.normalized_stage like '%ironing%' or f.normalized_stage like '%quality check%' or f.normalized_stage like '%packing%' or coalesce(f.transfer_status in ('in_transit', 'overdue_not_received'), false)) and f.normalized_stage <> 'received' and not (f.normalized_stage like '%ready%' or f.current_stage = 'ready'))) as is_in_process_queue,
      (f.normalized_stage = 'waiting for washing') as is_waiting_washing_queue,
      (f.normalized_stage = 'waiting for ironing') as is_waiting_ironing_queue,
      (f.normalized_stage like '%ready%' or f.current_stage = 'ready') as is_ready_queue,
      (f.transfer_status = 'requested') as is_requested_transfer_queue
    from filtered f
  ),
  stages as (
    select coalesce(c.stage_id::text, c.current_stage_name, c.current_stage, 'unknown') as stage_id,
      coalesce(c.current_stage_name, c.current_stage, 'Unknown') as stage_name,
      count(*)::bigint as active_order_count,
      coalesce(sum(c.total_garments), 0)::bigint as garment_count,
      count(*) filter (where c.is_delayed)::bigint as delayed_order_count,
      count(distinct c.assigned_staff_id) filter (where c.assigned_staff_id is not null)::bigint as assigned_staff_count
    from classified c group by 1, 2
  ),
  ordered_stages as (
    select row_number() over (order by s.stage_name) as display_order, s.* from stages s
  )
  select count(*) filter (where is_received_queue)::bigint,
    count(*) filter (where is_in_process_queue)::bigint,
    count(*) filter (where is_waiting_washing_queue)::bigint,
    count(*) filter (where is_waiting_ironing_queue)::bigint,
    count(*) filter (where is_ready_queue)::bigint,
    count(*) filter (where is_delayed)::bigint,
    count(*) filter (where is_requested_transfer_queue)::bigint,
    count(*)::bigint,
    coalesce((select jsonb_agg(jsonb_build_object(
      'stage_id', s.stage_id, 'stage_name', s.stage_name,
      'display_order', s.display_order, 'active_order_count', s.active_order_count,
      'garment_count', s.garment_count, 'delayed_order_count', s.delayed_order_count,
      'assigned_staff_count', s.assigned_staff_count) order by s.display_order
    ) from ordered_stages s), '[]'::jsonb)
  from classified;
end;
$function$;

revoke execute on function public.operations_manager_dashboard_summary(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.operations_manager_dashboard_summary(uuid, text, text, text, text, text) to authenticated;

-- Read-only catalog checks for manual Staging review:
-- select p.prosecdef, p.proconfig, p.proacl
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'operations_manager_dashboard_summary'
--   and p.oid = 'public.operations_manager_dashboard_summary(uuid,text,text,text,text,text)'::regprocedure;
