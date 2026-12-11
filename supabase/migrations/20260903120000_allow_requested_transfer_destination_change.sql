-- Allow the source branch to correct a pending transfer destination before acceptance.
create or replace function public.branch_transfer_change_destination(
  p_order_handover_id uuid,
  p_to_branch_id uuid
)
returns public.order_handovers
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_row public.order_handovers;
begin
  v_employee := public.branch_transfer_current_employee();
  if v_employee.id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  if v_employee.role not in ('owner', 'admin', 'operations_manager', 'shopkeeper') then
    raise exception 'unauthorized role' using errcode = '42501';
  end if;

  select * into v_row
  from public.order_handovers
  where id = p_order_handover_id
  for update;

  if not found then
    raise exception 'transfer not found' using errcode = 'P0001';
  end if;

  if v_row.transfer_status <> 'requested' then
    raise exception 'Transfer has already been accepted and destination cannot be changed.' using errcode = 'P0001';
  end if;

  if v_employee.role = 'shopkeeper' and v_employee.branch_id <> v_row.from_branch_id then
    raise exception 'Shopkeeper cannot change a transfer from a different source branch' using errcode = '42501';
  end if;

  if p_to_branch_id is null or p_to_branch_id = v_row.from_branch_id then
    raise exception 'destination branch must differ from source branch' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.branches b
    where b.id = p_to_branch_id
      and b.is_active = true
  ) then
    raise exception 'destination branch not active' using errcode = 'P0001';
  end if;

  update public.order_handovers
  set to_branch_id = p_to_branch_id,
      updated_at = now()
  where id = v_row.id
    and transfer_status = 'requested'
  returning * into v_row;

  if not found then
    raise exception 'Transfer has already been accepted and destination cannot be changed.' using errcode = 'P0001';
  end if;

  return v_row;
end;
$$;

grant execute on function public.branch_transfer_change_destination(uuid, uuid) to authenticated;
revoke all on function public.branch_transfer_change_destination(uuid, uuid) from public;
