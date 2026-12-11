-- REVIEW ONLY / STAGING ONLY. Do not execute without approval.
-- Read-only capability response for Global Search Mark Ready and tag visibility.

begin;

create or replace function public.shopkeeper_global_action_capabilities(
  p_order_batch_id uuid,
  p_order_id uuid default null
)
returns table(can_mark_ready boolean, can_print_bag_tags boolean, can_print_garment_tags boolean)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_employee public.employees;
  v_batch public.order_batches;
  v_order public.orders;
  v_location_branch_id uuid;
  v_grant boolean := false;
  v_in_transit boolean := false;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  select e.* into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid() and e.is_active = true
  limit 1;

  if not found or v_employee.role <> 'shopkeeper' then
    return query select false, false, false;
    return;
  end if;

  if not exists (
    select 1 from public.branches b
    where b.id = v_employee.branch_id
      and b.is_active = true
      and b.id in (
        'ebbc4ab9-4cb9-4765-987e-b92e62cbbd39'::uuid,
        '1c8f9b02-9a56-4f65-8158-20b78e052eee'::uuid,
        '49c292e1-7096-4d47-bc77-fabcd435c83e'::uuid
      )
      and upper(btrim(coalesce(b.branch_code, ''))) in ('CM1', 'CM2', 'TN')
  ) then
    return query select false, false, false;
    return;
  end if;

  select ob.* into v_batch
  from public.order_batches ob
  where ob.id = p_order_batch_id
  for share;
  if not found then
    return query select false, false, false;
    return;
  end if;

  v_location_branch_id := public.branch_transfer_current_location_branch_id(v_batch.id);
  v_grant := public.shopkeeper_has_search_order_access(p_order_id, v_batch.id);

  select exists (
    select 1 from public.order_handovers oh
    where oh.order_batch_id = v_batch.id
      and oh.transfer_status in ('requested', 'awaiting_dispatch', 'in_transit')
  ) into v_in_transit;

  if p_order_id is not null then
    select o.* into v_order
    from public.orders o
    where o.id = p_order_id and o.order_batch_id = v_batch.id
    for share;
  end if;

  return query
  select
    coalesce(v_order.id is not null
      and (v_location_branch_id = v_employee.branch_id or v_grant)
      and not v_in_transit
      and v_batch.cancelled_at is null
      and v_batch.status = 'confirmed'
      and v_order.cancelled_at is null
      and v_order.delivered_at is null
      and v_order.status not in ('cancelled', 'delivered', 'completed')
      and coalesce(v_order.current_stage, v_order.status) in
        ('received', 'waiting_for_washing', 'washing', 'drying', 'waiting_for_ironing', 'ironing'), false),
    coalesce((v_location_branch_id = v_employee.branch_id or v_grant)
      and not v_in_transit
      and v_batch.cancelled_at is null
      and v_batch.status in ('confirmed', 'partially_completed'), false),
    coalesce((v_location_branch_id = v_employee.branch_id or v_grant)
      and not v_in_transit
      and v_batch.cancelled_at is null
      and v_batch.status in ('confirmed', 'partially_completed'), false);
end;
$function$;

revoke all on function public.shopkeeper_global_action_capabilities(uuid, uuid) from public, anon;
grant execute on function public.shopkeeper_global_action_capabilities(uuid, uuid) to authenticated;

commit;
