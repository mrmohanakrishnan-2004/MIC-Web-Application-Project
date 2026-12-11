-- Keep the two Operations Manager ready actions distinct.
-- Washing Ready moves a service from the washing queue to the ironing queue.
-- Ironing Ready uses the existing transition to Ready for Delivery.

create or replace function public.mark_service_order_ready(
  p_order_id uuid,
  p_ready_type text
)
returns table (
  order_id uuid,
  order_batch_id uuid,
  previous_stage text,
  current_stage text,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_order public.orders;
  v_current_location_branch_id uuid;
  v_waiting_ironing_stage public.operation_stages;
  v_open_history public.order_stage_history;
  v_previous_stage text;
  v_now timestamptz := now();
begin
  if p_order_id is null then
    raise exception 'order id required' using errcode = '22023';
  end if;

  if lower(coalesce(p_ready_type, '')) = 'ironing' then
    return query select * from public.mark_service_order_ready(p_order_id);
    return;
  end if;

  if lower(coalesce(p_ready_type, '')) <> 'washing' then
    raise exception 'ready type must be washing or ironing' using errcode = '22023';
  end if;

  v_auth_user_id := auth.uid();
  if v_auth_user_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  select e.* into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
  limit 1;

  if not found then
    raise exception 'employee profile not found' using errcode = 'P0001';
  end if;
  if not v_employee.is_active then
    raise exception 'inactive employee' using errcode = 'P0001';
  end if;
  if v_employee.role not in ('shopkeeper', 'operations_manager') then
    raise exception 'unauthorized role' using errcode = '42501';
  end if;

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'service order not found' using errcode = 'P0001';
  end if;
  if v_order.cancelled_at is not null or v_order.status = 'cancelled' then
    raise exception 'order cancelled' using errcode = 'P0001';
  end if;
  if v_order.delivered_at is not null
     or v_order.status in ('delivered', 'completed')
     or v_order.current_stage in ('delivered', 'completed') then
    raise exception 'order already delivered' using errcode = 'P0001';
  end if;
  if v_order.current_stage not in ('waiting_for_washing', 'washing') then
    raise exception 'order is not waiting for washing' using errcode = 'P0001';
  end if;
  if v_order.status not in ('active', 'confirmed') then
    raise exception 'invalid order status for Washing Ready' using errcode = 'P0001';
  end if;

  v_current_location_branch_id := public.branch_transfer_current_location_branch_id(v_order.order_batch_id);
  if v_current_location_branch_id is null then
    raise exception 'current branch/location unavailable' using errcode = 'P0001';
  end if;
  if v_employee.role = 'shopkeeper'
     and v_current_location_branch_id <> v_employee.branch_id
     and not public.shopkeeper_has_search_order_access(v_order.id, v_order.order_batch_id) then
    raise exception 'branch access denied' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.order_batches ob
    where ob.id = v_order.order_batch_id
      and ob.cancelled_at is null
      and ob.status in ('confirmed', 'partially_completed')
  ) then
    raise exception 'batch is not eligible for Washing Ready' using errcode = '42501';
  end if;

  select os.* into v_waiting_ironing_stage
  from public.operation_stages os
  where os.is_active = true and os.code = 'waiting_for_ironing'
  limit 1;
  if not found then
    raise exception 'Waiting for Ironing operation stage not configured' using errcode = 'P0001';
  end if;

  v_previous_stage := v_order.current_stage;
  select osh.* into v_open_history
  from public.order_stage_history osh
  where osh.order_id = v_order.id and osh.completed_at is null
  order by osh.started_at desc, osh.created_at desc
  limit 1
  for update;

  if found then
    update public.order_stage_history
    set stage_id = v_waiting_ironing_stage.id,
        garment_count = coalesce(v_open_history.garment_count, v_order.total_dress_count, 0),
        notes = 'Washing Ready: moved to waiting for ironing',
        created_by = coalesce(v_open_history.created_by, v_employee.id)
    where id = v_open_history.id;
  else
    insert into public.order_stage_history (
      order_id, stage_id, started_at, assigned_staff_id, garment_count, notes, created_by
    ) values (
      v_order.id, v_waiting_ironing_stage.id, v_now, null,
      coalesce(v_order.total_dress_count, 0),
      'Washing Ready: moved to waiting for ironing',
      v_employee.id
    );
  end if;

  update public.orders o
  set current_stage = 'waiting_for_ironing', updated_at = v_now
  where o.id = v_order.id;

  return query select v_order.id, v_order.order_batch_id, v_previous_stage,
    'waiting_for_ironing'::text, v_now;
end;
$function$;

revoke all on function public.mark_service_order_ready(uuid, text) from public, anon;
grant execute on function public.mark_service_order_ready(uuid, text) to authenticated;
