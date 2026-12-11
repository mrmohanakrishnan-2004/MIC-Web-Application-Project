begin;

-- Rollback-only functional test for:
--   20261010100000_operations_queue_orders_paginated.sql
--
-- This script creates the current RPC inside this transaction, runs it against
-- existing Staging orders using a real active OM/owner/admin auth.uid() context,
-- reports PASS/FAIL assertions, and rolls back the RPC/grant changes.
-- It does not insert, update, delete, or modify business records.

create or replace function public.operations_queue_orders_paginated(
  p_queue_key text,
  p_branch_id uuid default null,
  p_date_scope text default 'all',
  p_service_id uuid default null,
  p_stage text default null,
  p_priority text default null,
  p_search text default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  order_id uuid,
  order_batch_id uuid,
  order_number text,
  customer_id uuid,
  customer_name text,
  customer_mobile text,
  branch_id uuid,
  branch_code text,
  branch_name text,
  current_location_branch_id uuid,
  service_id uuid,
  service_code text,
  service_name text,
  confirmed_at timestamptz,
  handed_over_at timestamptz,
  acknowledged_at timestamptz,
  delivery_type text,
  is_express boolean,
  express_charge_total numeric,
  transfer_status text,
  transfer_reference_at timestamptz,
  current_stage text,
  current_stage_name text,
  elapsed_minutes integer,
  is_transfer_overdue boolean,
  total_garments integer,
  stage_started_at timestamptz,
  expected_duration_minutes integer,
  is_waiting_too_long boolean,
  assigned_staff_id uuid,
  assigned_staff_name text,
  responsible_employee_name text,
  expected_delivery_at timestamptz,
  is_delayed boolean,
  priority text,
  notes text,
  total_count bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees%rowtype;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
  v_today_start_at timestamptz := ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata';
  v_today_end_at timestamptz := (((now() at time zone 'Asia/Kolkata')::date + 1))::timestamp at time zone 'Asia/Kolkata';
begin
  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'operations queue access denied' using errcode = '42501';
  end if;

  if p_queue_key is null
     or p_queue_key not in ('received', 'in-process', 'waiting-washing', 'waiting-ironing', 'ready', 'delayed') then
    raise exception 'invalid operations queue filter' using errcode = '22023';
  end if;

  if coalesce(p_date_scope, 'all') not in ('all', 'today') then
    raise exception 'invalid operations queue date scope' using errcode = '22023';
  end if;

  if p_priority is not null and p_priority not in ('normal', 'high', 'urgent') then
    raise exception 'invalid operations queue priority filter' using errcode = '22023';
  end if;

  return query
  with filtered as materialized (
    select
      v.*,
      coalesce(
        v.stage_started_at,
        v.transfer_reference_at,
        v.confirmed_at,
        v.expected_delivery_at
      ) as sort_timestamp
    from public.operations_manager_orders_view v
    where (p_branch_id is null or v.current_location_branch_id = p_branch_id)
      and (p_service_id is null or v.service_id = p_service_id)
      and (p_stage is null or v.current_stage = p_stage)
      and (p_priority is null or v.priority = p_priority)
      and (
        nullif(btrim(coalesce(p_search, '')), '') is null
        or v.order_number ilike '%' || btrim(p_search) || '%'
        or v.customer_name ilike '%' || btrim(p_search) || '%'
      )
      and (
        coalesce(p_date_scope, 'all') <> 'today'
        or (
          (v.stage_started_at >= v_today_start_at and v.stage_started_at < v_today_end_at)
          or (v.confirmed_at >= v_today_start_at and v.confirmed_at < v_today_end_at)
          or (v.expected_delivery_at >= v_today_start_at and v.expected_delivery_at < v_today_end_at)
        )
      )
      and (
        (p_queue_key = 'received' and v.current_stage = 'received')
        or (p_queue_key = 'waiting-washing' and v.current_stage = 'waiting_for_washing')
        or (p_queue_key = 'waiting-ironing' and v.current_stage = 'waiting_for_ironing')
        or (p_queue_key = 'ready' and v.current_stage = 'ready')
        or (p_queue_key = 'delayed' and v.is_delayed = true)
        or (
          p_queue_key = 'in-process'
          and (
            v.current_stage in ('sorting', 'tagging', 'waiting_for_washing', 'washing', 'drying', 'waiting_for_ironing', 'ironing', 'quality_check', 'packing')
            or v.transfer_status in ('in_transit', 'overdue_not_received')
          )
        )
      )
  ),
  counted as (
    select
      f.*,
      count(*) over() as total_count
    from filtered f
  )
  select
    c.order_id,
    c.order_batch_id,
    c.order_number,
    c.customer_id,
    c.customer_name,
    c.customer_mobile,
    c.branch_id,
    c.branch_code,
    c.branch_name,
    c.current_location_branch_id,
    c.service_id,
    c.service_code,
    c.service_name,
    c.confirmed_at,
    c.handed_over_at,
    c.acknowledged_at,
    c.delivery_type,
    c.is_express,
    c.express_charge_total,
    c.transfer_status,
    c.transfer_reference_at,
    c.current_stage,
    c.current_stage_name,
    c.elapsed_minutes,
    c.is_transfer_overdue,
    c.total_garments,
    c.stage_started_at,
    c.expected_duration_minutes,
    c.is_waiting_too_long,
    c.assigned_staff_id,
    c.assigned_staff_name,
    c.responsible_employee_name,
    c.expected_delivery_at,
    c.is_delayed,
    c.priority,
    c.notes,
    c.total_count
  from counted c
  order by
    case when c.is_delayed and c.is_express then 0 when c.is_express then 1 else 2 end,
    c.sort_timestamp desc nulls last,
    c.order_number desc,
    c.order_id desc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.operations_queue_orders_paginated(text, uuid, text, uuid, text, text, text, integer, integer) from public;
revoke all on function public.operations_queue_orders_paginated(text, uuid, text, uuid, text, text, text, integer, integer) from anon;
grant execute on function public.operations_queue_orders_paginated(text, uuid, text, uuid, text, text, text, integer, integer) to authenticated;

comment on function public.operations_queue_orders_paginated(text, uuid, text, uuid, text, text, text, integer, integer)
is 'Read-only paginated Operations Manager queue RPC. Filters and express/delayed priority sorting are applied before limit/offset.';

-- Simulates auth.uid() for SQL Editor execution by setting the JWT subject to
-- an existing active OM/owner/admin employee. This exercises the RPC's employee
-- role check, but it is not proof of real authenticated-client execution.
select set_config(
  'request.jwt.claim.sub',
  coalesce(
    (
      select e.auth_user_id::text
      from public.employees e
      where e.is_active = true
        and e.auth_user_id is not null
        and e.role in ('operations_manager', 'owner', 'admin')
      order by
        case e.role
          when 'operations_manager' then 0
          when 'owner' then 1
          when 'admin' then 2
          else 3
        end,
        e.id
      limit 1
    ),
    '00000000-0000-0000-0000-000000000000'
  ),
  true
) as simulated_sql_editor_auth_uid;

with params as (
  select
    ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata' as today_start_at,
    (((now() at time zone 'Asia/Kolkata')::date + 1))::timestamp at time zone 'Asia/Kolkata' as today_end_at
),
auth_context as (
  select
    current_setting('request.jwt.claim.sub', true) as simulated_auth_uid,
    exists (
      select 1
      from public.employees e
      where e.auth_user_id = nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
        and e.is_active = true
        and e.role in ('operations_manager', 'owner', 'admin')
    ) as has_authorized_employee
),
permission_checks as (
  select
    has_function_privilege('authenticated', 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)', 'execute') as authenticated_execute,
    has_function_privilege('public', 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)', 'execute') as public_execute,
    has_function_privilege('anon', 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)', 'execute') as anon_execute
),
base_rows as materialized (
  select
    v.*,
    coalesce(v.stage_started_at, v.transfer_reference_at, v.confirmed_at, v.expected_delivery_at) as sort_timestamp
  from public.operations_manager_orders_view v
  where v.current_stage in ('sorting', 'tagging', 'waiting_for_washing', 'washing', 'drying', 'waiting_for_ironing', 'ironing', 'quality_check', 'packing')
     or v.transfer_status in ('in_transit', 'overdue_not_received')
),
filter_samples as (
  select
    (select current_location_branch_id from base_rows where current_location_branch_id is not null group by current_location_branch_id order by count(*) desc limit 1) as branch_id,
    (select current_stage from base_rows where current_stage is not null group by current_stage order by count(*) desc limit 1) as stage,
    (select priority from base_rows where priority is not null group by priority order by count(*) desc limit 1) as priority,
    (select order_number from base_rows where nullif(btrim(order_number), '') is not null order by sort_timestamp desc nulls last, order_id desc limit 1) as search,
    exists (
      select 1
      from base_rows b
      cross join params p
      where (b.stage_started_at >= p.today_start_at and b.stage_started_at < p.today_end_at)
         or (b.confirmed_at >= p.today_start_at and b.confirmed_at < p.today_end_at)
         or (b.expected_delivery_at >= p.today_start_at and b.expected_delivery_at < p.today_end_at)
    ) as has_today_sample,
    (select count(*) from base_rows) as total_sample_count,
    exists (select 1 from base_rows where coalesce(is_express, false) = true or coalesce(is_delayed, false) = true) as has_priority_sort_sample
),
expected_all as (
  select count(*)::bigint as total_count from base_rows
),
expected_branch as (
  select count(*)::bigint as total_count
  from base_rows b
  cross join filter_samples s
  where s.branch_id is not null
    and b.current_location_branch_id = s.branch_id
),
expected_stage as (
  select count(*)::bigint as total_count
  from base_rows b
  cross join filter_samples s
  where s.stage is not null
    and b.current_stage = s.stage
),
expected_priority as (
  select count(*)::bigint as total_count
  from base_rows b
  cross join filter_samples s
  where s.priority is not null
    and b.priority = s.priority
),
expected_search as (
  select count(*)::bigint as total_count
  from base_rows b
  cross join filter_samples s
  where s.search is not null
    and (
      b.order_number ilike '%' || btrim(s.search) || '%'
      or b.customer_name ilike '%' || btrim(s.search) || '%'
    )
),
expected_today as (
  select count(*)::bigint as total_count
  from base_rows b
  cross join params p
  where (b.stage_started_at >= p.today_start_at and b.stage_started_at < p.today_end_at)
     or (b.confirmed_at >= p.today_start_at and b.confirmed_at < p.today_end_at)
     or (b.expected_delivery_at >= p.today_start_at and b.expected_delivery_at < p.today_end_at)
),
expected_ordered as (
  select
    b.order_id,
    row_number() over (
      order by
        case when b.is_delayed and b.is_express then 0 when b.is_express then 1 else 2 end,
        b.sort_timestamp desc nulls last,
        b.order_number desc,
        b.order_id desc
    ) as rn
  from base_rows b
),
rpc_page_one as materialized (
  select r.*
  from (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', null, 'all', null, null, null, null, 1, 25) r
),
rpc_page_two as materialized (
  select r.*
  from (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', null, 'all', null, null, null, null, 2, 25) r
),
rpc_ordered_first_two_pages as (
  select order_id, row_number() over () as rn
  from (
    select order_id from rpc_page_one
    union all
    select order_id from rpc_page_two
  ) pages
),
rpc_branch as (
  select r.*
  from filter_samples s
  cross join (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', s.branch_id, 'all', null, null, null, null, 1, 25) r
),
rpc_stage as (
  select r.*
  from filter_samples s
  cross join (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', null, 'all', null, s.stage, null, null, 1, 25) r
),
rpc_priority as (
  select r.*
  from filter_samples s
  cross join (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', null, 'all', null, null, s.priority, null, 1, 25) r
),
rpc_search as (
  select r.*
  from filter_samples s
  cross join (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', null, 'all', null, null, null, s.search, 1, 25) r
),
rpc_today as (
  select r.*
  from (select * from auth_context where has_authorized_employee) a
  cross join lateral public.operations_queue_orders_paginated('in-process', null, 'today', null, null, null, null, 1, 25) r
),
assertions(test_name, status, details) as (
  values
    ('authorized_auth_context_available', (
      select case when has_authorized_employee then 'PASS' else 'FAIL' end
      from auth_context
    ), (
      select 'simulated SQL Editor auth.uid(): ' || simulated_auth_uid || '; verifies employee-role check only'
      from auth_context
    )),
    ('authenticated_execute_permission_granted', (
      select case when authenticated_execute then 'PASS' else 'FAIL' end
      from permission_checks
    ), 'catalog grant check only'),
    ('public_execute_permission_revoked', (
      select case when not public_execute then 'PASS' else 'FAIL' end
      from permission_checks
    ), 'catalog grant check only'),
    ('anon_execute_permission_revoked', (
      select case when not anon_execute then 'PASS' else 'FAIL' end
      from permission_checks
    ), 'catalog grant check only'),
    ('page_1_and_page_2_have_no_duplicate_order_id', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select total_sample_count from filter_samples) <= 25 then 'SKIPPED'
        when (
          select count(*) = 0
          from rpc_page_one p1
          join rpc_page_two p2 on p2.order_id = p1.order_id
        ) then 'PASS'
        else 'FAIL'
      end
    ), (select 'matching rows: ' || total_sample_count::text from filter_samples)),
    ('first_two_pages_match_independent_express_first_ordering', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select total_sample_count from filter_samples) = 0 then 'SKIPPED'
        when not (select has_priority_sort_sample from filter_samples) then 'SKIPPED'
        when (
          select coalesce(bool_and(r.order_id = e.order_id), false)
          from rpc_ordered_first_two_pages r
          join expected_ordered e on e.rn = r.rn
        ) then 'PASS'
        else 'FAIL'
      end
    ), (select 'matching rows: ' || total_sample_count::text || '; express/delayed sample: ' || has_priority_sort_sample::text from filter_samples)),
    ('total_count_matches_independent_count', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select total_count from expected_all) = 0 then 'SKIPPED'
        when (
          select coalesce(max(total_count), 0) = (select total_count from expected_all)
          from rpc_page_one
        ) then 'PASS'
        else 'FAIL'
      end
    ), (select 'expected total: ' || total_count::text from expected_all)),
    ('branch_filter_total_count_matches_independent_count', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select branch_id from filter_samples) is null then 'SKIPPED'
        when coalesce((select max(total_count) from rpc_branch), 0) = (select total_count from expected_branch) then 'PASS'
        else 'FAIL'
      end
    ), (select coalesce(branch_id::text, 'no branch sample') from filter_samples)),
    ('stage_filter_total_count_matches_independent_count', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select stage from filter_samples) is null then 'SKIPPED'
        when coalesce((select max(total_count) from rpc_stage), 0) = (select total_count from expected_stage) then 'PASS'
        else 'FAIL'
      end
    ), (select coalesce(stage, 'no stage sample') from filter_samples)),
    ('priority_filter_total_count_matches_independent_count', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select priority from filter_samples) is null then 'SKIPPED'
        when coalesce((select max(total_count) from rpc_priority), 0) = (select total_count from expected_priority) then 'PASS'
        else 'FAIL'
      end
    ), (select coalesce(priority, 'no priority sample') from filter_samples)),
    ('search_filter_total_count_matches_independent_count', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when (select search from filter_samples) is null then 'SKIPPED'
        when coalesce((select max(total_count) from rpc_search), 0) = (select total_count from expected_search) then 'PASS'
        else 'FAIL'
      end
    ), (select coalesce(search, 'no search sample') from filter_samples)),
    ('today_filter_total_count_matches_independent_or_count', (
      select case
        when not (select has_authorized_employee from auth_context) then 'SKIPPED'
        when not (select has_today_sample from filter_samples) then 'SKIPPED'
        when coalesce((select max(total_count) from rpc_today), 0) = (select total_count from expected_today) then 'PASS'
        else 'FAIL'
      end
    ), (select case when has_today_sample then 'today sample found' else 'no today sample' end from filter_samples))
)
select
  test_name,
  status,
  details
from assertions
order by test_name;

rollback;
