begin;

create or replace function public.resolve_confirmed_order_initial_stage(
  p_order_id uuid
)
returns table(
  stage_id uuid,
  stage_code text,
  stage_name text,
  is_main_branch_order boolean
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_main_branch_id uuid;
  v_order record;
  v_service_code text;
  v_initial_stage_code text;
  v_stage record;
begin
  if p_order_id is null then
    raise exception 'order id required'
      using errcode = '22023';
  end if;

  select b.id
  into v_main_branch_id
  from public.branches b
  where b.is_active = true
    and b.is_main_branch = true
  order by
    case when b.branch_code = 'TN' then 0 else 1 end,
    b.branch_name
  limit 1;

  if v_main_branch_id is null then
    raise exception 'main branch is not configured'
      using errcode = 'P0001';
  end if;

  select
    o.id,
    o.branch_id,
    o.status,
    o.current_stage,
    o.total_dress_count,
    o.created_by_employee_id,
    coalesce(
      s.service_code,
      item_service.service_code,
      o.service_code_snapshot
    ) as resolved_service_code
  into v_order
  from public.orders o
  left join public.services s
    on s.id = o.service_id
  left join lateral (
    select
      s2.service_code
    from public.order_items oi
    left join public.services s2
      on s2.id = oi.service_id
    where oi.order_id = o.id
      and oi.service_id is not null
    order by
      oi.created_at,
      oi.id
    limit 1
  ) item_service on true
  where o.id = p_order_id;

  if not found then
    raise exception 'order not found'
      using errcode = 'P0001';
  end if;

  v_service_code := upper(btrim(coalesce(v_order.resolved_service_code, '')));

  if v_service_code in ('IRON', 'SAREE_PREPLEAT') then
    v_initial_stage_code := 'waiting_for_ironing';
  elsif v_service_code in ('LAUNDRY_IRON', 'DRY_CLEAN') then
    v_initial_stage_code := 'waiting_for_washing';
  else
    v_initial_stage_code := 'received';
  end if;

  select
    os.id,
    os.code,
    os.name
  into v_stage
  from public.operation_stages os
  where os.code = v_initial_stage_code
    and os.is_active = true
  limit 1;

  if not found then
    raise exception 'No initial stage is configured'
      using errcode = 'P0001';
  end if;

  return query
  select
    v_stage.id,
    v_stage.code,
    v_stage.name,
    (v_order.branch_id = v_main_branch_id);
end;
$function$;

comment on function public.resolve_confirmed_order_initial_stage(uuid)
is 'Resolves the first operations workflow stage for a confirmed service order. Ironing and Saree Pre-Pleating route to waiting_for_ironing; Laundry + Ironing and Dry Cleaning route to waiting_for_washing; other services route to received.';

update public.orders o
set
  current_stage = 'waiting_for_ironing',
  updated_at = now()
where o.id in (
  select o2.id
  from public.orders o2
  left join public.services s
    on s.id = o2.service_id
  left join lateral (
    select
      s2.service_code
    from public.order_items oi
    left join public.services s2
      on s2.id = oi.service_id
    where oi.order_id = o2.id
      and oi.service_id is not null
    order by
      oi.created_at,
      oi.id
    limit 1
  ) item_service on true
  where upper(btrim(coalesce(
      s.service_code,
      item_service.service_code,
      o2.service_code_snapshot,
      ''
    ))) = 'SAREE_PREPLEAT'
    and o2.current_stage = 'received'
    and o2.status = 'confirmed'
    and o2.cancelled_at is null
);

commit;
