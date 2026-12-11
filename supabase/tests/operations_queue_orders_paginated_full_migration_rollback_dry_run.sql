begin;

-- Rollback-only dry run for:
--   20261010100000_operations_queue_orders_paginated.sql
-- This script applies the complete migration inside this transaction, validates
-- the deployed contract, and ends with ROLLBACK so the RPC/grants cannot persist.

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

with rpc as (
  select
    p.oid,
    p.prosecdef,
    p.proconfig,
    pg_get_function_result(p.oid) as result_contract,
    pg_get_functiondef(p.oid) as function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_queue_orders_paginated'
    and p.oid = 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)'::regprocedure
),
assertions(test_name, passed) as (
  values
    ('rpc_signature_exists', (
      select to_regprocedure('public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)') is not null
    )),
    ('return_columns_and_types_match_contract', (
      select result_contract = 'TABLE(order_id uuid, order_batch_id uuid, order_number text, customer_id uuid, customer_name text, customer_mobile text, branch_id uuid, branch_code text, branch_name text, current_location_branch_id uuid, service_id uuid, service_code text, service_name text, confirmed_at timestamp with time zone, handed_over_at timestamp with time zone, acknowledged_at timestamp with time zone, delivery_type text, is_express boolean, express_charge_total numeric, transfer_status text, transfer_reference_at timestamp with time zone, current_stage text, current_stage_name text, elapsed_minutes integer, is_transfer_overdue boolean, total_garments integer, stage_started_at timestamp with time zone, expected_duration_minutes integer, is_waiting_too_long boolean, assigned_staff_id uuid, assigned_staff_name text, responsible_employee_name text, expected_delivery_at timestamp with time zone, is_delayed boolean, priority text, notes text, total_count bigint)'
      from rpc
    )),
    ('security_definer_enabled', (
      select prosecdef = true from rpc
    )),
    ('search_path_is_pinned', (
      select proconfig @> array['search_path=public, pg_temp'] from rpc
    )),
    ('public_execute_revoked', (
      select not has_function_privilege('public', 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)', 'execute')
    )),
    ('anon_execute_revoked', (
      select not has_function_privilege('anon', 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)', 'execute')
    )),
    ('authenticated_execute_granted', (
      select has_function_privilege('authenticated', 'public.operations_queue_orders_paginated(text,uuid,text,uuid,text,text,text,integer,integer)', 'execute')
    )),
    ('today_filter_uses_stage_started_at_or_semantics', (
      select function_definition ilike '%(v.stage_started_at >= v_today_start_at and v.stage_started_at < v_today_end_at)%'
      from rpc
    )),
    ('today_filter_uses_confirmed_at_or_semantics', (
      select function_definition ilike '%or (v.confirmed_at >= v_today_start_at and v.confirmed_at < v_today_end_at)%'
      from rpc
    )),
    ('today_filter_uses_expected_delivery_at_or_semantics', (
      select function_definition ilike '%or (v.expected_delivery_at >= v_today_start_at and v.expected_delivery_at < v_today_end_at)%'
      from rpc
    )),
    ('today_filter_does_not_coalesce_three_date_fields', (
      select function_definition not ilike '%coalesce(v.stage_started_at, v.confirmed_at, v.expected_delivery_at)%'
      from rpc
    )),
    ('priority_ordering_precedes_limit_offset', (
      select
        position('order by' in function_definition) > 0
        and position('limit v_page_size' in function_definition) > position('order by' in function_definition)
        and position('offset (v_page - 1) * v_page_size' in function_definition) > position('limit v_page_size' in function_definition)
      from rpc
    )),
    ('delayed_express_priority_sort_exists', (
      select function_definition ilike '%case when c.is_delayed and c.is_express then 0 when c.is_express then 1 else 2 end%'
      from rpc
    )),
    ('stable_unique_order_id_tiebreaker_exists', (
      select function_definition ilike '%c.order_id desc%'
      from rpc
    )),
    ('total_count_window_exists', (
      select function_definition ilike '%count(*) over() as total_count%'
      from rpc
    ))
)
select
  test_name,
  passed
from assertions
order by test_name;

rollback;
