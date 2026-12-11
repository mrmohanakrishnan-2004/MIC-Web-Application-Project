-- MIC Laundry Management System
-- Phase 2 OM confirmed-order structural edit waiting-stage correction.
--
-- Newly confirmed service orders may legitimately enter waiting_for_washing
-- or waiting_for_ironing before any staff processing has started. The Phase 2
-- structural edit RPC originally treated those waiting queues as processing.
-- This migration preserves the existing RPC and all existing safeguards, but
-- replaces that one guard so waiting queues are editable only while no real
-- processing activity exists.

do $$
declare
  v_function_oid oid;
  v_definition text;
  v_old_guard text;
  v_new_guard text;
begin
  select p.oid
  into v_function_oid
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_update_confirmed_order_batch_structural'
    and pg_get_function_identity_arguments(p.oid) = 'p_batch_id uuid, p_expected_snapshot jsonb, p_batch_details jsonb, p_items jsonb';

  if v_function_oid is null then
    raise exception 'operations_update_confirmed_order_batch_structural(uuid,jsonb,jsonb,jsonb) not found'
      using errcode = 'P0001';
  end if;

  v_definition := pg_get_functiondef(v_function_oid);

  v_old_guard := $old$
  -- Phase 2 structural edits are intentionally limited to unprocessed
  -- confirmed batches. Phase 1 remains the path for non-structural corrections
  -- on later processing stages.
  if exists (
    select 1
    from public.orders o
    where o.order_batch_id = v_batch.id
      and (
        o.cancelled_at is not null
        or o.delivered_at is not null
        or o.status in ('ready', 'delivered', 'cancelled')
        or o.current_stage <> 'received'
        or o.order_locked_at is not null
      )
  ) then
    raise exception 'structural edits are allowed only before processing starts' using errcode = 'P0001';
  end if;
$old$;

  v_new_guard := $new$
  -- Phase 2 structural edits are intentionally limited to unprocessed
  -- confirmed batches. Waiting queues are not processing by themselves; they
  -- remain editable only while there is no processing-stage history or staff
  -- activity. Phase 1 remains the path for non-structural corrections on later
  -- processing stages.
  if exists (
    select 1
    from public.orders o
    where o.order_batch_id = v_batch.id
      and (
        o.cancelled_at is not null
        or o.delivered_at is not null
        or o.status in ('ready', 'delivered', 'cancelled')
        or coalesce(o.current_stage, '') not in ('received', 'waiting_for_washing', 'waiting_for_ironing')
        or o.order_locked_at is not null
      )
  ) then
    raise exception 'structural edits are allowed only before processing starts' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.order_stage_history osh
    join public.operation_stages os on os.id = osh.stage_id
    where osh.order_id = any(v_existing_order_ids)
      and os.code in ('washing', 'drying', 'ironing', 'quality_check', 'packing', 'ready', 'delivered')
  ) then
    raise exception 'structural edits are allowed only before processing starts' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.staff_assignments sa
    join public.operation_stages os on os.id = sa.stage_id
    where sa.order_id = any(v_existing_order_ids)
      and os.code in ('washing', 'drying', 'ironing', 'quality_check', 'packing', 'ready', 'delivered')
      and coalesce(sa.assignment_status, 'active') <> 'cancelled'
  ) then
    raise exception 'structural edits are allowed only before processing starts' using errcode = 'P0001';
  end if;
$new$;

  if position(v_old_guard in v_definition) = 0 then
    if position(v_new_guard in v_definition) > 0 then
      return;
    end if;

    raise exception 'expected Phase 2 structural processing guard not found; inspect function before applying'
      using errcode = 'P0001';
  end if;

  execute replace(v_definition, v_old_guard, v_new_guard);
end;
$$;

comment on function public.operations_update_confirmed_order_batch_structural(uuid, jsonb, jsonb, jsonb)
  is 'Operations Manager Phase 2 confirmed-order structural edits for untagged, unprocessed confirmed batches. Allows received/waiting queues before real processing starts; preserves payment rows, service order ids/order numbers where possible, and rejects unsafe tagged/transferred/processed edits.';
