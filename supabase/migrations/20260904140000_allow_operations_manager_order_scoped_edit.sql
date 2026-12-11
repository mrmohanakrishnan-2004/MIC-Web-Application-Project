-- Existing-order edit RPCs already have Operations Manager authorization in
-- Staging. This migration only adds order-scoped catalogue pricing.
begin;

create or replace function public.operations_existing_order_service_prices(p_batch_id uuid)
returns table (
  branch_id uuid,
  garment_item_id uuid,
  service_id uuid,
  price numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_batch public.order_batches;
  v_branch_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
    and e.role in ('shopkeeper', 'operations_manager', 'owner', 'admin')
  limit 1;

  if not found then
    raise exception 'Employee profile is not authorized';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_batch_id
  for share;

  if not found then
    raise exception 'batch not found';
  end if;

  v_branch_id := coalesce(
    public.branch_transfer_current_location_branch_id(v_batch.id),
    v_batch.branch_id
  );

  if v_branch_id is null then
    raise exception 'order branch unavailable';
  end if;

  -- Shopkeepers retain the live existing-order current-location and creator
  -- restrictions. Operations Managers are multi-branch and are scoped by the
  -- actual batch id/current location, never by a client branch parameter.
  if v_employee.role = 'shopkeeper'
     and public.branch_transfer_current_location_branch_id(v_batch.id)
         is distinct from v_employee.branch_id then
    raise exception 'batch branch access denied';
  end if;

  if v_employee.role = 'shopkeeper'
     and v_batch.branch_id = v_employee.branch_id
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied';
  end if;

  return query
  select
    sp.branch_id,
    sp.garment_item_id,
    sp.service_id,
    sp.price
  from public.service_prices sp
  where sp.is_active = true
    and sp.branch_id = v_branch_id;
end;
$$;

revoke all on function public.operations_existing_order_service_prices(uuid) from public;
revoke all on function public.operations_existing_order_service_prices(uuid) from anon;
grant execute on function public.operations_existing_order_service_prices(uuid) to authenticated;

commit;
