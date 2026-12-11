-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- RPC: public.update_order_item(...)
--
-- Purpose:
-- Updates one existing draft Shopkeeper cart item.
--
-- Supported edits:
-- - quantity
-- - garment/custom item identity
-- - service move
-- - notes
-- - stain count
-- - operational-order express flag
-- - final selling price manual override
--
-- Important:
-- - Preserves the approved order_batches -> orders -> order_items model.
-- - Reuses next_branch_service_order_number() when a service move needs
--   a new operational order.
-- - Recalculates totals from order_items; never increments totals blindly.
-- - Merges after update when every business attribute matches.
-- =========================================================

create or replace function public.update_order_item(
  p_order_item_id uuid,
  p_quantity integer default null,
  p_service_id uuid default null,
  p_garment_item_id uuid default null,
  p_custom_item_name text default null,
  p_notes text default null,
  p_stain_count integer default null,
  p_is_express boolean default null,
  p_final_unit_price numeric default null,
  p_remove_manual_override boolean default false,
  p_price_override_reason text default null
)
returns table (
  batch_id uuid,
  order_id uuid,
  order_number text,
  order_item_id uuid,
  item_quantity integer,
  order_total_pieces integer,
  order_base_subtotal numeric,
  order_express_charge_total numeric,
  order_final_total numeric,
  batch_total_pieces integer,
  batch_base_subtotal numeric,
  batch_express_charge_total numeric,
  batch_grand_total numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_branch public.branches;
  v_batch public.order_batches;
  v_old_order public.orders;
  v_target_order public.orders;
  v_service public.services;
  v_garment public.garment_items;
  v_existing_item public.order_items;
  v_item public.order_items;
  v_merge_item public.order_items;
  v_target_service_id uuid;
  v_target_garment_item_id uuid;
  v_custom_name text;
  v_notes text;
  v_override_reason text;
  v_is_custom boolean;
  v_quantity integer;
  v_stain_count integer;
  v_is_express boolean;
  v_catalogue_price numeric(12, 2);
  v_base_unit_price numeric(12, 2);
  v_express_charge_rate numeric(8, 4);
  v_express_charge_unit numeric(12, 2);
  v_system_unit_price numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_base_line_total numeric(12, 2);
  v_express_charge_total numeric(12, 2);
  v_final_line_total numeric(12, 2);
  v_price_source text;
  v_has_manual_override boolean;
  v_order_number text;
  v_service_sequence bigint;
  v_initial_stage_code text;
  v_order_total_pieces integer;
  v_order_base_subtotal numeric(12, 2);
  v_order_express_charge_total numeric(12, 2);
  v_order_final_total numeric(12, 2);
  v_batch_total_pieces integer;
  v_batch_base_subtotal numeric(12, 2);
  v_batch_express_charge_total numeric(12, 2);
  v_batch_grand_total numeric(12, 2);
  v_old_order_item_count integer;
  v_lock_key text;
begin
  if p_order_item_id is null then
    raise exception 'order item id required'
      using errcode = '22023';
  end if;

  if p_quantity is not null and p_quantity <= 0 then
    raise exception 'invalid quantity'
      using errcode = '22023';
  end if;

  if p_stain_count is not null and p_stain_count < 0 then
    raise exception 'invalid stain count'
      using errcode = '22023';
  end if;

  if p_final_unit_price is not null and p_final_unit_price < 0 then
    raise exception 'invalid final price'
      using errcode = '22023';
  end if;

  if coalesce(p_remove_manual_override, false)
     and p_final_unit_price is not null then
    raise exception 'cannot remove and set manual price in one update'
      using errcode = '22023';
  end if;

  v_auth_user_id := auth.uid();

  if v_auth_user_id is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
  limit 1;

  if not found then
    raise exception 'employee profile not found'
      using errcode = 'P0001';
  end if;

  if not v_employee.is_active then
    raise exception 'inactive employee'
      using errcode = 'P0001';
  end if;

  if v_employee.role not in ('shopkeeper', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  select b.*
  into v_branch
  from public.branches b
  where b.id = v_employee.branch_id
  limit 1;

  if not found then
    raise exception 'employee branch not found'
      using errcode = 'P0001';
  end if;

  if not v_branch.is_active then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;

  select oi.*
  into v_existing_item
  from public.order_items oi
  where oi.id = p_order_item_id
  for update;

  if not found then
    raise exception 'order item not found'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_old_order
  from public.orders o
  where o.id = v_existing_item.order_id
  for update;

  if not found then
    raise exception 'order not found'
      using errcode = 'P0001';
  end if;

  if v_old_order.order_batch_id is null then
    raise exception 'order batch missing'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_old_order.order_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id
     or v_old_order.branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if v_employee.role = 'shopkeeper'
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied'
      using errcode = '42501';
  end if;

  if v_batch.status <> 'draft'
     or v_batch.confirmed_at is not null
     or v_batch.cancelled_at is not null then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  if v_old_order.status <> 'draft'
     or v_old_order.confirmed_at is not null
     or v_old_order.cancelled_at is not null then
    raise exception 'order is not editable'
      using errcode = 'P0001';
  end if;

  v_target_service_id := coalesce(p_service_id, v_existing_item.service_id);
  v_target_garment_item_id := coalesce(p_garment_item_id, v_existing_item.garment_item_id);
  v_custom_name := nullif(btrim(coalesce(p_custom_item_name, v_existing_item.item_name, '')), '');
  v_notes := nullif(btrim(coalesce(p_notes, v_existing_item.custom_notes, '')), '');
  v_quantity := coalesce(p_quantity, v_existing_item.quantity);
  v_stain_count := coalesce(p_stain_count, v_existing_item.stain_count, 0);
  v_is_express := coalesce(p_is_express, v_old_order.is_express);
  v_is_custom := v_target_garment_item_id is null;
  v_override_reason := nullif(btrim(coalesce(p_price_override_reason, '')), '');

  if v_quantity <= 0 then
    raise exception 'invalid quantity'
      using errcode = '22023';
  end if;

  if v_stain_count < 0 then
    raise exception 'invalid stain count'
      using errcode = '22023';
  end if;

  select s.*
  into v_service
  from public.services s
  where s.id = v_target_service_id
    and s.is_active = true
  limit 1;

  if not found then
    raise exception 'active service not found'
      using errcode = 'P0001';
  end if;

  select os.code
  into v_initial_stage_code
  from public.operation_stages os
  where os.is_active = true
  order by os.display_order nulls last
  limit 1;

  if not found then
    raise exception 'initial operation stage not configured'
      using errcode = 'P0001';
  end if;

  -- Serialize service-order creation/move for this batch/service. The unique
  -- orders_batch_service_unique_idx remains the final database protection.
  v_lock_key := v_batch.id::text || ':' || v_target_service_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  if v_target_service_id = v_old_order.service_id then
    v_target_order := v_old_order;
  else
    select o.*
    into v_target_order
    from public.orders o
    where o.order_batch_id = v_batch.id
      and o.service_id = v_target_service_id
    for update;

    if found then
      if v_target_order.status <> 'draft'
         or v_target_order.confirmed_at is not null
         or v_target_order.cancelled_at is not null then
        raise exception 'target order is not editable'
          using errcode = 'P0001';
      end if;
    else
      v_order_number := public.next_branch_service_order_number(v_batch.branch_id, v_target_service_id);
      v_service_sequence := nullif(substring(v_order_number from '([0-9]+)$'), '')::bigint;

      begin
        insert into public.orders (
          order_number,
          branch_id,
          customer_id,
          created_by_employee_id,
          total_dress_count,
          subtotal,
          discount_amount,
          total_amount,
          paid_amount,
          balance_amount,
          current_stage,
          status,
          delivery_type,
          expected_delivery_at,
          expected_delivery_time,
          source_type,
          stain_count,
          notes,
          order_batch_id,
          service_id,
          service_code_snapshot,
          service_name_snapshot,
          service_order_sequence,
          is_express,
          base_subtotal,
          express_charge_total,
          final_total,
          confirmed_at,
          cancelled_at
        )
        values (
          v_order_number,
          v_batch.branch_id,
          v_batch.customer_id,
          v_employee.id,
          0,
          0,
          0,
          0,
          0,
          0,
          v_initial_stage_code,
          'draft',
          v_batch.delivery_type,
          v_batch.expected_delivery_at,
          v_batch.expected_delivery_time,
          v_batch.source_type,
          0,
          v_batch.notes,
          v_batch.id,
          v_service.id,
          v_service.service_code,
          v_service.service_name,
          v_service_sequence,
          v_is_express,
          0,
          0,
          0,
          null,
          null
        )
        returning * into v_target_order;
      exception
        when unique_violation then
          select o.*
          into v_target_order
          from public.orders o
          where o.order_batch_id = v_batch.id
            and o.service_id = v_target_service_id
          for update;

          if not found then
            raise;
          end if;
      end;
    end if;
  end if;

  if v_target_order.is_express is distinct from v_is_express then
    update public.orders o
    set
      is_express = v_is_express,
      updated_at = now()
    where o.id = v_target_order.id
    returning * into v_target_order;
  end if;

  if v_is_custom then
    if v_custom_name is null then
      raise exception 'custom item name required'
        using errcode = '22023';
    end if;

    if p_final_unit_price is not null then
      v_base_unit_price := round(p_final_unit_price::numeric, 2);
    elsif v_existing_item.is_custom_item then
      v_base_unit_price := coalesce(v_existing_item.base_unit_price, v_existing_item.unit_price);
    else
      raise exception 'custom item price required'
        using errcode = '22023';
    end if;

    if v_base_unit_price is null or v_base_unit_price < 0 then
      raise exception 'invalid custom item price'
        using errcode = '22023';
    end if;

    v_price_source := 'custom';
    v_target_garment_item_id := null;
  else
    select gi.*
    into v_garment
    from public.garment_items gi
    where gi.id = v_target_garment_item_id
      and gi.is_active = true
    limit 1;

    if not found then
      raise exception 'active garment not found'
        using errcode = 'P0001';
    end if;

    select sp.price
    into v_catalogue_price
    from public.service_prices sp
    where sp.branch_id = v_target_order.branch_id
      and sp.garment_item_id = v_target_garment_item_id
      and sp.service_id = v_target_order.service_id
      and sp.is_active = true
    limit 1;

    if not found then
      raise exception 'active branch price not configured'
        using errcode = 'P0001';
    end if;

    -- Catalogue garment base price is always controlled by service_prices.
    v_base_unit_price := round(v_catalogue_price::numeric, 2);
    v_price_source := 'catalogue';
  end if;

  -- Single express-pricing configuration point for this RPC.
  -- Replace this assignment with a pricing/settings table lookup when a
  -- configurable express-rate source is introduced.
  v_express_charge_rate := 0.50;

  if v_target_order.is_express then
    v_express_charge_unit := round(v_base_unit_price * v_express_charge_rate, 2);
  else
    v_express_charge_rate := null;
    v_express_charge_unit := 0;
  end if;

  v_system_unit_price := round(v_base_unit_price + v_express_charge_unit, 2);

  if coalesce(p_remove_manual_override, false) then
    v_final_unit_price := v_system_unit_price;
    if not v_is_custom then
      v_price_source := 'catalogue';
    end if;
  elsif p_final_unit_price is not null
        and round(p_final_unit_price::numeric, 2) <> v_system_unit_price then
    if p_final_unit_price < 0 then
      raise exception 'invalid final price'
        using errcode = '22023';
    end if;

    if v_override_reason is null then
      raise exception 'price override reason required'
        using errcode = '22023';
    end if;

    v_final_unit_price := round(p_final_unit_price::numeric, 2);
    v_price_source := 'manual_override';
  elsif v_existing_item.price_source = 'manual_override'
        and p_final_unit_price is null
        and not coalesce(p_remove_manual_override, false) then
    -- Preserve an existing manual selling price unless the caller explicitly
    -- changes or removes it. This keeps manual prices stable when toggling
    -- express or changing non-price fields.
    v_final_unit_price := v_existing_item.final_unit_price;
    v_price_source := 'manual_override';
    v_override_reason := coalesce(v_override_reason, v_existing_item.price_override_reason);
  else
    v_final_unit_price := v_system_unit_price;
  end if;

  if v_final_unit_price is null or v_final_unit_price < 0 then
    raise exception 'invalid final price'
      using errcode = '22023';
  end if;

  v_has_manual_override := v_price_source = 'manual_override';

  v_base_line_total := round(v_base_unit_price * v_quantity, 2);
  v_express_charge_total := round(v_express_charge_unit * v_quantity, 2);
  v_final_line_total := round(v_final_unit_price * v_quantity, 2);

  update public.order_items oi
  set
    order_id = v_target_order.id,
    garment_item_id = case when v_is_custom then null else v_target_garment_item_id end,
    service_id = v_target_order.service_id,
    item_name = case when v_is_custom then v_custom_name else v_garment.item_name end,
    service_name = v_service.service_name,
    quantity = v_quantity,
    unit_price = v_final_unit_price,
    line_total = v_final_line_total,
    is_custom_item = v_is_custom,
    custom_notes = v_notes,
    base_unit_price = v_base_unit_price,
    express_charge_unit = v_express_charge_unit,
    express_charge_rate = v_express_charge_rate,
    system_calculated_unit_price = v_system_unit_price,
    final_unit_price = v_final_unit_price,
    base_line_total = v_base_line_total,
    express_charge_total = v_express_charge_total,
    final_line_total = v_final_line_total,
    stain_count = v_stain_count,
    price_source = v_price_source,
    price_override_reason = case when v_has_manual_override then v_override_reason else null end,
    price_edited_by = case when v_has_manual_override then v_employee.id else null end,
    price_edited_at = case when v_has_manual_override then now() else null end
  where oi.id = v_existing_item.id
  returning * into v_item;

  -- Merge only when every ambiguity-sensitive attribute matches.
  select oi.*
  into v_merge_item
  from public.order_items oi
  where oi.id <> v_item.id
    and oi.order_id = v_target_order.id
    and oi.service_id = v_target_order.service_id
    and (
      (not v_item.is_custom_item and oi.garment_item_id = v_item.garment_item_id)
      or (
        v_item.is_custom_item
        and oi.garment_item_id is null
        and lower(btrim(oi.item_name)) = lower(btrim(v_item.item_name))
      )
    )
    and oi.is_custom_item = v_item.is_custom_item
    and oi.base_unit_price = v_item.base_unit_price
    and oi.express_charge_unit = v_item.express_charge_unit
    and oi.express_charge_rate is not distinct from v_item.express_charge_rate
    and oi.system_calculated_unit_price = v_item.system_calculated_unit_price
    and oi.final_unit_price = v_item.final_unit_price
    and oi.price_source = v_item.price_source
    and oi.stain_count = v_item.stain_count
    and nullif(btrim(coalesce(oi.custom_notes, '')), '') is not distinct from nullif(btrim(coalesce(v_item.custom_notes, '')), '')
  order by oi.created_at asc
  limit 1
  for update;

  if found then
    update public.order_items oi
    set
      quantity = oi.quantity + v_item.quantity,
      base_line_total = round(oi.base_unit_price * (oi.quantity + v_item.quantity), 2),
      express_charge_total = round(oi.express_charge_unit * (oi.quantity + v_item.quantity), 2),
      final_line_total = round(oi.final_unit_price * (oi.quantity + v_item.quantity), 2),
      line_total = round(oi.final_unit_price * (oi.quantity + v_item.quantity), 2)
    where oi.id = v_merge_item.id
    returning * into v_item;

    delete from public.order_items oi
    where oi.id = v_existing_item.id;
  end if;

  -- Recalculate the old operational order when the item moved services.
  if v_old_order.id <> v_target_order.id then
    select count(*)
    into v_old_order_item_count
    from public.order_items oi
    where oi.order_id = v_old_order.id;

    if v_old_order_item_count = 0 then
      delete from public.orders o
      where o.id = v_old_order.id
        and o.status = 'draft'
        and o.confirmed_at is null
        and o.cancelled_at is null;
    else
      select
        coalesce(sum(oi.quantity), 0)::integer,
        coalesce(sum(oi.base_line_total), 0)::numeric(12, 2),
        coalesce(sum(oi.express_charge_total), 0)::numeric(12, 2),
        coalesce(sum(oi.final_line_total), 0)::numeric(12, 2)
      into
        v_order_total_pieces,
        v_order_base_subtotal,
        v_order_express_charge_total,
        v_order_final_total
      from public.order_items oi
      where oi.order_id = v_old_order.id;

      update public.orders o
      set
        total_dress_count = v_order_total_pieces,
        base_subtotal = v_order_base_subtotal,
        express_charge_total = v_order_express_charge_total,
        final_total = v_order_final_total,
        subtotal = v_order_base_subtotal,
        total_amount = v_order_final_total,
        balance_amount = greatest(v_order_final_total - o.paid_amount, 0),
        updated_at = now()
      where o.id = v_old_order.id;
    end if;
  end if;

  select
    coalesce(sum(oi.quantity), 0)::integer,
    coalesce(sum(oi.base_line_total), 0)::numeric(12, 2),
    coalesce(sum(oi.express_charge_total), 0)::numeric(12, 2),
    coalesce(sum(oi.final_line_total), 0)::numeric(12, 2)
  into
    v_order_total_pieces,
    v_order_base_subtotal,
    v_order_express_charge_total,
    v_order_final_total
  from public.order_items oi
  where oi.order_id = v_target_order.id;

  update public.orders o
  set
    total_dress_count = v_order_total_pieces,
    base_subtotal = v_order_base_subtotal,
    express_charge_total = v_order_express_charge_total,
    final_total = v_order_final_total,
    subtotal = v_order_base_subtotal,
    total_amount = v_order_final_total,
    balance_amount = greatest(v_order_final_total - o.paid_amount, 0),
    updated_at = now()
  where o.id = v_target_order.id
  returning * into v_target_order;

  select
    coalesce(sum(o.total_dress_count), 0)::integer,
    coalesce(sum(o.base_subtotal), 0)::numeric(12, 2),
    coalesce(sum(o.express_charge_total), 0)::numeric(12, 2),
    coalesce(sum(o.final_total), 0)::numeric(12, 2)
  into
    v_batch_total_pieces,
    v_batch_base_subtotal,
    v_batch_express_charge_total,
    v_batch_grand_total
  from public.orders o
  where o.order_batch_id = v_batch.id;

  update public.order_batches ob
  set
    total_pieces = v_batch_total_pieces,
    base_subtotal = v_batch_base_subtotal,
    express_charge_total = v_batch_express_charge_total,
    grand_total = v_batch_grand_total,
    updated_at = now()
  where ob.id = v_batch.id;

  return query
  select
    v_batch.id,
    v_target_order.id,
    v_target_order.order_number,
    v_item.id,
    v_item.quantity,
    v_order_total_pieces,
    v_order_base_subtotal,
    v_order_express_charge_total,
    v_order_final_total,
    v_batch_total_pieces,
    v_batch_base_subtotal,
    v_batch_express_charge_total,
    v_batch_grand_total;
end;
$$;

comment on function public.update_order_item(
  uuid,
  integer,
  uuid,
  uuid,
  text,
  text,
  integer,
  boolean,
  numeric,
  boolean,
  text
) is
  'Updates an existing draft Shopkeeper cart item, optionally moving it between service orders, repricing, merging duplicates, and recalculating totals.';

revoke all on function public.update_order_item(
  uuid,
  integer,
  uuid,
  uuid,
  text,
  text,
  integer,
  boolean,
  numeric,
  boolean,
  text
) from public;

revoke all on function public.update_order_item(
  uuid,
  integer,
  uuid,
  uuid,
  text,
  text,
  integer,
  boolean,
  numeric,
  boolean,
  text
) from anon;

grant execute on function public.update_order_item(
  uuid,
  integer,
  uuid,
  uuid,
  text,
  text,
  integer,
  boolean,
  numeric,
  boolean,
  text
) to authenticated;

-- =========================================================
-- Read-only validation examples
-- =========================================================

-- Function exists:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   pg_get_function_arguments(p.oid) as arguments,
--   pg_get_function_result(p.oid) as result_type
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'update_order_item';

-- Execute privileges:
-- select
--   grantee,
--   privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public'
--   and routine_name = 'update_order_item'
-- order by grantee, privilege_type;

-- SECURITY DEFINER check:
-- select
--   n.nspname as schema_name,
--   p.proname as function_name,
--   p.prosecdef as is_security_definer
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname = 'update_order_item';

-- Inspect one updated cart item:
-- select
--   ob.id as batch_id,
--   o.id as order_id,
--   o.order_number,
--   o.service_name_snapshot,
--   o.is_express,
--   oi.id as order_item_id,
--   oi.item_name,
--   oi.quantity,
--   oi.price_source,
--   oi.base_unit_price,
--   oi.express_charge_rate,
--   oi.express_charge_unit,
--   oi.system_calculated_unit_price,
--   oi.final_unit_price,
--   oi.final_line_total
-- from public.order_batches ob
-- join public.orders o on o.order_batch_id = ob.id
-- join public.order_items oi on oi.order_id = o.id
-- where oi.id = '<ORDER_ITEM_ID>'::uuid;

-- =========================================================
-- Transactional test examples
-- Replace placeholder UUIDs before running. Keep inside rollback.
-- =========================================================

-- begin;
--
-- -- 1. Quantity change:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   3
-- );
--
-- -- 2. Move item to another service:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   null,
--   '<NEW_SERVICE_ID>'::uuid
-- );
--
-- -- 3. Change catalogue garment:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   null,
--   null,
--   '<NEW_GARMENT_ITEM_ID>'::uuid
-- );
--
-- -- 4. Enable express on the operational service order:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   null,
--   null,
--   null,
--   null,
--   null,
--   null,
--   true
-- );
--
-- -- 5. Set manual final selling price:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   null,
--   null,
--   null,
--   null,
--   null,
--   null,
--   null,
--   20,
--   false,
--   'Customer negotiated counter price'
-- );
--
-- -- 6. Remove manual price:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   null,
--   null,
--   null,
--   null,
--   null,
--   null,
--   null,
--   null,
--   true
-- );
--
-- -- 7. Invalid quantity:
-- select * from public.update_order_item(
--   '<ORDER_ITEM_ID>'::uuid,
--   0
-- );
--
-- rollback;

-- =========================================================
-- Rollback
-- =========================================================

-- revoke all on function public.update_order_item(
--   uuid,
--   integer,
--   uuid,
--   uuid,
--   text,
--   text,
--   integer,
--   boolean,
--   numeric,
--   boolean,
--   text
-- ) from public;
--
-- revoke all on function public.update_order_item(
--   uuid,
--   integer,
--   uuid,
--   uuid,
--   text,
--   text,
--   integer,
--   boolean,
--   numeric,
--   boolean,
--   text
-- ) from anon;
--
-- revoke all on function public.update_order_item(
--   uuid,
--   integer,
--   uuid,
--   uuid,
--   text,
--   text,
--   integer,
--   boolean,
--   numeric,
--   boolean,
--   text
-- ) from authenticated;
--
-- drop function if exists public.update_order_item(
--   uuid,
--   integer,
--   uuid,
--   uuid,
--   text,
--   text,
--   integer,
--   boolean,
--   numeric,
--   boolean,
--   text
-- );
