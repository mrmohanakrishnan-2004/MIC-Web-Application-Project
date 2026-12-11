begin;

create temporary table _om_dashboard_previews_execute_grants as
select
  acl.grantee,
  acl.grantor,
  acl.is_grantable
from pg_proc p
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
where p.oid = 'public.operations_manager_dashboard_previews(uuid,text,text,text,text,text)'::regprocedure
  and acl.privilege_type = 'EXECUTE';

drop function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text);
CREATE FUNCTION public.operations_manager_dashboard_previews(p_branch_id uuid DEFAULT NULL::uuid, p_date_scope text DEFAULT 'all'::text, p_service text DEFAULT NULL::text, p_stage text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_search text DEFAULT NULL::text)
 RETURNS TABLE(order_id uuid, order_batch_id uuid, order_number text, customer_id uuid, customer_name text, customer_mobile text, branch_id uuid, branch_code text, branch_name text, current_location_branch_id uuid, service_id uuid, service_code text, service_name text, confirmed_at timestamp with time zone, handed_over_at timestamp with time zone, acknowledged_at timestamp with time zone, delivery_type text, is_express boolean, express_charge_total numeric, transfer_status text, transfer_reference_at timestamp with time zone, current_stage text, current_stage_name text, elapsed_minutes integer, is_transfer_overdue boolean, total_garments integer, stage_started_at timestamp with time zone, expected_duration_minutes integer, is_waiting_too_long boolean, assigned_staff_id uuid, assigned_staff_name text, responsible_employee_name text, expected_delivery_at timestamp with time zone, is_delayed boolean, priority text, notes text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with local_clock as (
  select (now() at time zone 'Asia/Kolkata')::date as local_day
),
base_orders as materialized (
  select
    o.id as order_id,
    o.order_batch_id,
    o.order_number,
    o.customer_id,
    c.customer_name,
    c.mobile as customer_mobile,
    ob.notes as notes,
    coalesce(ob.branch_id, o.branch_id) as branch_id,
    b.branch_code,
    b.branch_name,
    coalesce(o.service_id, item_service.service_id) as service_id,
    coalesce(s.service_code, item_service.service_code, o.service_code_snapshot) as service_code,
    coalesce(s.service_name, item_service.service_name, o.service_name_snapshot) as service_name,
    coalesce(o.confirmed_at, ob.confirmed_at) as confirmed_at,
    o.created_at,
    ob.delivery_type,
    o.express_charge_total,
    coalesce(o.total_dress_count, 0)::integer as total_garments,
    o.expected_delivery_at,
    o.priority as source_priority,
    o.current_stage as current_stage_code,
    o.status as order_status,
    ob.status as batch_status,
    coalesce(o.confirmed_at, ob.confirmed_at) as batch_confirmed_at
  from public.orders o
  left join public.order_batches ob
    on ob.id = o.order_batch_id
  join public.customers c
    on c.id = o.customer_id
  join public.branches b
    on b.id = coalesce(ob.branch_id, o.branch_id)
  left join public.services s
    on s.id = o.service_id
  left join lateral (
    select
      oi.service_id,
      s2.service_code,
      s2.service_name
    from public.order_items oi
    left join public.services s2
      on s2.id = oi.service_id
    where oi.order_id = o.id
      and oi.service_id is not null
    order by oi.created_at, oi.id
    limit 1
  ) item_service on true
  where coalesce(ob.status, o.status) <> 'cancelled'
    and o.cancelled_at is null
    and o.status in ('confirmed', 'active', 'ready')
    and (
      p_service is null
      or p_service = ''
      or position(
        lower(p_service) in lower(
          coalesce(o.service_id::text, '') || ' ' ||
          coalesce(s.service_code, item_service.service_code, o.service_code_snapshot, '') || ' ' ||
          coalesce(s.service_name, item_service.service_name, o.service_name_snapshot, '')
        )
      ) > 0
    )
    and (p_priority is null or p_priority = '' or o.priority = p_priority)
    and (
      p_search is null
      or p_search = ''
      or position(lower(p_search) in lower(coalesce(o.order_number, '') || ' ' || coalesce(c.customer_name, ''))) > 0
    )
),
stage_orders as materialized (
  select
    bo.*,
    stage.stage_id as raw_stage_id,
    stage.stage_name,
    stage.stage_started_at as raw_stage_started_at,
    stage.expected_duration_minutes as raw_expected_duration_minutes,
    stage.minutes_in_current_stage,
    stage.is_waiting_too_long as raw_is_waiting_too_long,
    assigned.staff_id as assigned_staff_id,
    assigned.employee_name as assigned_staff_name,
    contact.id as responsible_employee_id,
    contact.employee_name as responsible_employee_name
  from base_orders bo
  left join lateral (
    select
      osh.stage_id,
      os.name as stage_name,
      osh.started_at as stage_started_at,
      os.expected_duration_minutes,
      greatest(0, extract(epoch from now() - osh.started_at) / 60)::int as minutes_in_current_stage,
      (
        now() > osh.started_at + os.expected_duration_minutes * interval '1 minute'
      ) as is_waiting_too_long
    from public.order_stage_history osh
    join public.operation_stages os
      on os.id = osh.stage_id
    where osh.order_id = bo.order_id
      and osh.completed_at is null
    order by osh.started_at desc
    limit 1
  ) stage on true
  left join lateral (
    select
      sa.staff_id,
      e.employee_name
    from public.staff_assignments sa
    join public.employees e
      on e.id = sa.staff_id
    where sa.order_id = bo.order_id
      and stage.stage_id is not null
      and sa.stage_id = stage.stage_id
      and sa.assignment_status = 'active'
    order by sa.assigned_at desc, sa.id desc
    limit 1
  ) assigned on true
  left join lateral (
    select
      e.id,
      e.employee_name
    from public.employees e
    where e.branch_id = bo.branch_id
      and e.is_active = true
      and e.role in ('admin', 'shopkeeper', 'operations_manager')
    order by
      case e.role
        when 'admin' then 1
        when 'shopkeeper' then 2
        when 'operations_manager' then 3
        else 4
      end,
      e.employee_name
    limit 1
  ) contact on true
),
transfer_orders as materialized (
  select
    so.*,
    lt.id as latest_transfer_id,
    lt.order_batch_id as latest_transfer_order_batch_id,
    lt.from_branch_id as latest_transfer_from_branch_id,
    lt.to_branch_id as latest_transfer_to_branch_id,
    lt.transfer_status as latest_transfer_status,
    lt.requested_at as latest_transfer_requested_at,
    lt.approved_at as latest_transfer_approved_at,
    lt.handed_over_at as latest_transfer_handed_over_at,
    lt.acknowledged_at as latest_transfer_acknowledged_at,
    lt.cancelled_at as latest_transfer_cancelled_at
  from stage_orders so
  left join lateral (
    select
      oh.id,
      oh.order_batch_id,
      oh.from_branch_id,
      oh.to_branch_id,
      oh.transfer_status,
      oh.requested_at,
      oh.approved_at,
      oh.handed_over_at,
      oh.acknowledged_at,
      oh.cancelled_at
    from public.order_handovers oh
    where oh.order_batch_id = so.order_batch_id
      and oh.from_branch_id is not null
      and oh.to_branch_id is not null
      and oh.transfer_status is not null
    order by
      oh.requested_at desc nulls last,
      oh.created_at desc,
      oh.id desc
    limit 1
  ) lt on true
),
classified as materialized (
  select
    t.*,
    lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) as normalized_stage,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then t.latest_transfer_status
      else null
    end as transfer_status,
    case
      when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
      when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
      when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
      else null
    end as transfer_reference_at,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then
        greatest(0, extract(epoch from now() - coalesce(
          case
            when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            else null
          end,
          t.confirmed_at
        )) / 60)::int
      else coalesce(
        t.minutes_in_current_stage,
        greatest(0, extract(epoch from now() - coalesce(
          t.raw_stage_started_at,
          t.confirmed_at,
          t.batch_confirmed_at,
          t.latest_transfer_requested_at,
          t.latest_transfer_approved_at,
          t.latest_transfer_handed_over_at,
          t.latest_transfer_acknowledged_at,
          t.expected_delivery_at,
          t.created_at
        )) / 60)::int
      )
    end as elapsed_minutes,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit')
        and coalesce(
          case
            when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            else null
          end,
          t.confirmed_at
        ) < now() - interval '24 hours' then true
      else false
    end as is_transfer_overdue,
    case
      when t.latest_transfer_status = 'requested'
        and coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at) < now() - interval '24 hours' then 'Overdue — Requested Transfer'
      when t.latest_transfer_status = 'awaiting_dispatch'
        and coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at) < now() - interval '24 hours' then 'Overdue — Awaiting Dispatch'
      when t.latest_transfer_status = 'in_transit'
        and coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at) < now() - interval '24 hours' then 'Overdue — In Transit'
      else null
    end as overdue_reason,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit')
        and coalesce(
          case
            when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            else null
          end,
          t.confirmed_at
        ) < now() - interval '24 hours' then true
      else (
        t.expected_delivery_at is not null
        and t.expected_delivery_at < now()
        and t.order_status not in ('delivered', 'cancelled')
      )
    end as is_delayed,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then 'urgent'
      else coalesce(t.source_priority, 'normal')
    end as priority,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then null
      else t.raw_stage_id
    end as stage_id,
    case
      when t.latest_transfer_status = 'requested' then 'Requested Transfer'
      when t.latest_transfer_status = 'awaiting_dispatch' then 'Awaiting Dispatch from Branch'
      when t.latest_transfer_status = 'in_transit' then 'In Transit to Destination'
      else coalesce(t.stage_name, initcap(coalesce(t.current_stage_code, t.order_status, t.batch_status)))
    end as current_stage_name,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then coalesce(
        case
          when t.latest_transfer_status = 'requested' then t.latest_transfer_requested_at
          when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at)
          when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at)
          else null
        end,
        t.confirmed_at,
        t.batch_confirmed_at,
        t.created_at
      )
      else t.raw_stage_started_at
    end as stage_started_at,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then 0
      else coalesce(t.raw_expected_duration_minutes, 0)
    end as expected_duration_minutes,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then
        (
          coalesce(
            case
              when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
              when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
              when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
              else null
            end,
            t.confirmed_at
          ) < now() - interval '24 hours'
        )
      else coalesce(t.raw_is_waiting_too_long, false)
    end as is_waiting_too_long,
    case
      when coalesce(t.express_charge_total, 0) > 0 then true
      else false
    end as is_express,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then
        coalesce(
          case
            when t.latest_transfer_status = 'requested' then t.latest_transfer_requested_at
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at)
            else null
          end,
          t.confirmed_at,
          t.batch_confirmed_at,
          t.created_at
        )
      else coalesce(
        t.raw_stage_started_at,
        t.confirmed_at,
        t.batch_confirmed_at,
        t.latest_transfer_requested_at,
        t.latest_transfer_approved_at,
        t.latest_transfer_handed_over_at,
        t.latest_transfer_acknowledged_at,
        t.expected_delivery_at,
        t.created_at
      )
    end as sort_timestamp,
    case
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) = 'received' then 'received'
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) = 'waiting for washing' then 'waiting-washing'
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) = 'waiting for ironing' then 'waiting-ironing'
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ready%'
        or t.current_stage_code = 'ready' then 'ready'
      when (
        lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%sorting%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%tagging%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%waiting for washing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%washing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%drying%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%waiting for ironing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ironing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%quality check%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%packing%'
        or t.latest_transfer_status in ('in_transit', 'overdue_not_received')
      ) and not (
        lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) = 'received'
      )
      and not (
        lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ready%'
        or t.current_stage_code = 'ready'
      ) then 'in-process'
      else null
    end as queue_key
  from transfer_orders t
),
cheap_scoped as materialized (
  select
    c.*
  from classified c
  cross join local_clock lc
  where (p_stage is null
    or p_stage = ''
    or lower(regexp_replace(coalesce(nullif(c.current_stage_code, ''), c.stage_name, ''), '[_-]+', ' ', 'g'))
      = lower(regexp_replace(p_stage, '[_-]+', ' ', 'g')))
    and (
      p_date_scope is distinct from 'today'
      or (
        c.sort_timestamp is not null
        and (c.sort_timestamp at time zone 'Asia/Kolkata')::date = lc.local_day
      )
    )
),
candidate_batch_ids as materialized (
  select distinct cs.order_batch_id
  from cheap_scoped cs
  where p_branch_id is not null
),
candidate_batch_locations as materialized (
  select
    bi.order_batch_id,
    public.branch_transfer_current_location_branch_id(bi.order_batch_id) as current_location_branch_id
  from candidate_batch_ids bi
),
located_candidates as materialized (
  select
    cs.*,
    bl.current_location_branch_id
  from cheap_scoped cs
  left join candidate_batch_locations bl
    on bl.order_batch_id = cs.order_batch_id
),
scoped as materialized (
  select
    lc.*
  from located_candidates lc
  where p_branch_id is null
    or lc.current_location_branch_id = p_branch_id
),
queue_limits as (
  select *
  from (
    values
      ('received'::text, 1::integer, 8::integer),
      ('in-process'::text, 2::integer, 8::integer),
      ('waiting-washing'::text, 3::integer, 5::integer),
      ('waiting-ironing'::text, 4::integer, 5::integer),
      ('ready'::text, 5::integer, 5::integer)
  ) as q(queue_key, queue_priority, max_rows)
),
ranked as (
  select
    c.*,
    ql.queue_priority,
    ql.max_rows,
    row_number() over (
      partition by ql.queue_key
      order by
        case when c.is_express then 0 else 1 end,
        c.sort_timestamp asc nulls last,
        c.order_number asc
    ) as queue_rank
  from scoped c
  join queue_limits ql
    on ql.queue_key = c.queue_key
),
limited as (
  select *
  from ranked
  where queue_rank <= max_rows
),
limited_batch_ids as materialized (
  select distinct l.order_batch_id
  from limited l
  where p_branch_id is null
),
limited_batch_locations as materialized (
  select
    bi.order_batch_id,
    public.branch_transfer_current_location_branch_id(bi.order_batch_id) as current_location_branch_id
  from limited_batch_ids bi
),
located_limited as materialized (
  select
    l.*,
    case
      when p_branch_id is null
        then bl.current_location_branch_id
      else l.current_location_branch_id
    end as resolved_current_location_branch_id
  from limited l
  left join limited_batch_locations bl
    on bl.order_batch_id = l.order_batch_id
)
select
  order_id,
  order_batch_id,
  order_number,
  customer_id,
  customer_name,
  customer_mobile,
  branch_id,
  branch_code,
  branch_name,
  resolved_current_location_branch_id as current_location_branch_id,
  service_id,
  service_code,
  service_name,
  confirmed_at,
  latest_transfer_handed_over_at as handed_over_at,
  latest_transfer_acknowledged_at as acknowledged_at,
  delivery_type,
  is_express,
  express_charge_total,
  transfer_status,
  transfer_reference_at,
  current_stage_code as current_stage,
  current_stage_name,
  elapsed_minutes,
  is_transfer_overdue,
  total_garments,
  stage_started_at,
  expected_duration_minutes,
  is_waiting_too_long,
  assigned_staff_id,
  assigned_staff_name,
  responsible_employee_name,
  expected_delivery_at,
  is_delayed,
  priority,
  notes
from located_limited
order by
  queue_priority,
  case when is_express then 0 else 1 end,
  sort_timestamp asc nulls last,
  order_number asc;
$function$;

do $$
declare
  v_grant record;
begin
  for v_grant in
    select grantee, is_grantable
    from _om_dashboard_previews_execute_grants
    where grantee <> 0
  loop
    execute format(
      'grant execute on function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text) to %s%s',
      quote_ident((select rolname from pg_roles where oid = v_grant.grantee)),
      case when v_grant.is_grantable then ' with grant option' else '' end
    );
  end loop;

  if exists (
    select 1
    from _om_dashboard_previews_execute_grants
    where grantee = 0
  ) then
    execute 'grant execute on function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text) to public';
  else
    execute 'revoke execute on function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text) from public';
  end if;
end
$$;

drop table _om_dashboard_previews_execute_grants;


CREATE OR REPLACE FUNCTION public.operations_manager_dashboard_summary(p_branch_id uuid DEFAULT NULL::uuid, p_date_scope text DEFAULT 'all'::text, p_service text DEFAULT NULL::text, p_stage text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_search text DEFAULT NULL::text)
 RETURNS TABLE(received bigint, in_process bigint, waiting_washing bigint, waiting_ironing bigint, ready bigint, delayed bigint, requested_transfer bigint, total bigint, stages jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with local_clock as (
  select (now() at time zone 'Asia/Kolkata')::date as local_day
),
unscoped as materialized (
  select
    o.order_id,
    o.order_batch_id,
    o.order_number,
    o.customer_id,
    o.customer_name,
    o.branch_id,
    o.branch_code,
    o.branch_name,
    o.service_id,
    o.service_code,
    o.service_name,
    o.confirmed_at,
    o.handed_over_at,
    o.acknowledged_at,
    o.delivery_type,
    o.is_express,
    o.express_charge_total,
    o.transfer_status,
    o.transfer_reference_at,
    o.current_stage,
    o.current_stage_name,
    o.stage_started_at,
    o.stage_id,
    o.elapsed_minutes,
    o.is_transfer_overdue,
    o.total_garments,
    o.expected_duration_minutes,
    o.is_waiting_too_long,
    o.assigned_staff_id,
    o.assigned_staff_name,
    o.responsible_employee_name,
    o.expected_delivery_at,
    o.is_delayed,
    o.priority,
    lower(regexp_replace(coalesce(nullif(o.current_stage, ''), o.current_stage_name, ''), '[_-]+', ' ', 'g')) as normalized_stage,
    case
      when o.transfer_status in ('received_at_main_branch', 'received') then
        coalesce(o.transfer_reference_at, o.acknowledged_at, o.handed_over_at)
      else
        coalesce(
          o.stage_started_at,
          o.confirmed_at,
          o.transfer_reference_at,
          o.acknowledged_at,
          o.handed_over_at,
          o.expected_delivery_at
        )
    end as sort_timestamp
  from public.operations_manager_orders_view o
  cross join local_clock lc
  where (
      p_service is null
      or p_service = ''
      or position(
        lower(p_service) in lower(
          coalesce(o.service_id::text, '') || ' ' || coalesce(o.service_code, '') || ' ' || coalesce(o.service_name, '')
        )
      ) > 0
    )
    and (
      p_stage is null
      or p_stage = ''
      or lower(regexp_replace(coalesce(nullif(o.current_stage, ''), o.current_stage_name, ''), '[_-]+', ' ', 'g'))
        = lower(regexp_replace(p_stage, '[_-]+', ' ', 'g'))
    )
    and (p_priority is null or p_priority = '' or o.priority = p_priority)
    and (
      p_search is null
      or p_search = ''
      or position(lower(p_search) in lower(coalesce(o.order_number, '') || ' ' || coalesce(o.customer_name, ''))) > 0
    )
    and (
      p_date_scope is distinct from 'today'
      or (
        (
          case
            when o.transfer_status in ('received_at_main_branch', 'received') then
              coalesce(o.transfer_reference_at, o.acknowledged_at, o.handed_over_at)
            else
              coalesce(
                o.stage_started_at,
                o.confirmed_at,
                o.transfer_reference_at,
                o.acknowledged_at,
                o.handed_over_at,
                o.expected_delivery_at
              )
          end
        ) is not null
        and (
          case
            when o.transfer_status in ('received_at_main_branch', 'received') then
              coalesce(o.transfer_reference_at, o.acknowledged_at, o.handed_over_at)
            else
              coalesce(
                o.stage_started_at,
                o.confirmed_at,
                o.transfer_reference_at,
                o.acknowledged_at,
                o.handed_over_at,
                o.expected_delivery_at
              )
          end at time zone 'Asia/Kolkata'
        )::date = lc.local_day
      )
    )
),
summary_batch_ids as materialized (
  select distinct u.order_batch_id
  from unscoped u
  where p_branch_id is not null
),
summary_batch_locations as materialized (
  select
    bi.order_batch_id,
    public.branch_transfer_current_location_branch_id(bi.order_batch_id) as current_location_branch_id
  from summary_batch_ids bi
),
filtered as materialized (
  select
    u.*
  from unscoped u
  left join summary_batch_locations bl
    on bl.order_batch_id = u.order_batch_id
  where p_branch_id is null
    or bl.current_location_branch_id = p_branch_id
),
classified as materialized (
  select
    f.*,
    (
      f.normalized_stage = 'received'
    ) as is_received_queue,
    (
      (
        f.normalized_stage like '%sorting%'
        or f.normalized_stage like '%tagging%'
        or f.normalized_stage like '%waiting for washing%'
        or f.normalized_stage like '%washing%'
        or f.normalized_stage like '%drying%'
        or f.normalized_stage like '%waiting for ironing%'
        or f.normalized_stage like '%ironing%'
        or f.normalized_stage like '%quality check%'
        or f.normalized_stage like '%packing%'
        or coalesce(f.transfer_status in ('in_transit', 'overdue_not_received'), false)
      )
      and not (
        f.normalized_stage = 'received'
      )
      and not (f.normalized_stage like '%ready%' or f.current_stage = 'ready')
    ) as is_in_process_queue,
    (f.normalized_stage = 'waiting for washing') as is_waiting_washing_queue,
    (f.normalized_stage = 'waiting for ironing') as is_waiting_ironing_queue,
    (f.normalized_stage like '%ready%' or f.current_stage = 'ready') as is_ready_queue,
    (f.transfer_status = 'requested') as is_requested_transfer_queue
  from filtered f
),
stages as (
  select
    coalesce(c.stage_id::text, c.current_stage_name, c.current_stage, 'unknown') as stage_id,
    coalesce(c.current_stage_name, c.current_stage, 'Unknown') as stage_name,
    count(*)::bigint as active_order_count,
    coalesce(sum(c.total_garments), 0)::bigint as garment_count,
    count(*) filter (where c.is_delayed)::bigint as delayed_order_count,
    count(distinct c.assigned_staff_id) filter (where c.assigned_staff_id is not null)::bigint as assigned_staff_count
  from classified c
  group by 1, 2
),
ordered_stages as (
  select
    row_number() over (order by s.stage_name) as display_order,
    s.*
  from stages s
)
select
  count(*) filter (where is_received_queue)::bigint as received,
  count(*) filter (where is_in_process_queue)::bigint as in_process,
  count(*) filter (where is_waiting_washing_queue)::bigint as waiting_washing,
  count(*) filter (where is_waiting_ironing_queue)::bigint as waiting_ironing,
  count(*) filter (where is_ready_queue)::bigint as ready,
  count(*) filter (where is_delayed)::bigint as delayed,
  count(*) filter (where is_requested_transfer_queue)::bigint as requested_transfer,
  count(*)::bigint as total,
  coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'stage_id', s.stage_id,
          'stage_name', s.stage_name,
          'display_order', s.display_order,
          'active_order_count', s.active_order_count,
          'garment_count', s.garment_count,
          'delayed_order_count', s.delayed_order_count,
          'assigned_staff_count', s.assigned_staff_count
        )
        order by s.display_order
      )
      from ordered_stages s
    ),
    '[]'::jsonb
  ) as stages
from classified;
$function$;


commit;
