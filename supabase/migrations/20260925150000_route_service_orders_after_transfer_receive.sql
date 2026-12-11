create or replace function public.branch_transfer_receive(
  p_order_handover_id uuid,
  p_received_count integer default null::integer
)
returns public.order_handovers
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_employee public.employees;
  v_row public.order_handovers;
  v_expected integer;
  v_order record;
  v_resolved_stage record;
begin
  v_employee := public.branch_transfer_current_employee();

  if v_employee.id is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  select *
  into v_row
  from public.order_handovers
  where id = p_order_handover_id
  for update;

  if not found then
    raise exception 'transfer not found'
      using errcode = 'P0001';
  end if;

  if v_row.transfer_status <> 'in_transit' then
    raise exception 'transfer is not in transit'
      using errcode = 'P0001';
  end if;

  if v_employee.role = 'shopkeeper'
     and v_employee.branch_id <> v_row.to_branch_id then
    raise exception 'shopkeeper branch mismatch'
      using errcode = '42501';
  end if;

  if v_employee.role not in (
    'owner',
    'admin',
    'operations_manager',
    'shopkeeper'
  ) then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  v_expected := coalesce(
    v_row.expected_garment_count,
    (
      select coalesce(ob.total_pieces, 0)::integer
      from public.order_batches ob
      where ob.id = v_row.order_batch_id
    )
  );

  update public.order_handovers
  set
    transfer_status = 'received',
    acknowledged_at = now(),
    acknowledged_by = v_employee.id,
    received_by = v_employee.id,
    expected_garment_count =
      coalesce(expected_garment_count, v_expected),
    garment_count =
      coalesce(p_received_count, garment_count),
    mismatch_quantity =
      v_expected - coalesce(
        p_received_count,
        garment_count,
        v_expected
      ),
    has_missing_garment =
      coalesce(
        p_received_count,
        garment_count,
        v_expected
      ) < v_expected,
    updated_at = now()
  where id = v_row.id
  returning * into v_row;

  /*
   * Route each eligible service order independently after
   * the transfer has been received.
   *
   * Service routing remains authoritative in:
   * public.resolve_confirmed_order_initial_stage(order_id)
   */
  for v_order in
    select
      o.id,
      o.current_stage
    from public.orders o
    where o.order_batch_id = v_row.order_batch_id
  and o.cancelled_at is null
  and o.status = 'confirmed'
  and (
    o.current_stage is null
    or o.current_stage in (
      'received',
      'confirmed',
      'active'
    )
  )
    order by o.created_at, o.id
    for update
  loop
    select *
    into v_resolved_stage
    from public.resolve_confirmed_order_initial_stage(
      v_order.id
    );

    if v_resolved_stage.stage_code is not null
       and v_resolved_stage.stage_code
           is distinct from v_order.current_stage then

      update public.orders
      set current_stage = v_resolved_stage.stage_code
      where id = v_order.id;

    end if;
  end loop;

  return v_row;
end;
$function$;