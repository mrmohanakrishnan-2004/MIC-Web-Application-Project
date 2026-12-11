-- =========================================================
-- MIC Laundry Management System
-- Forward migration: allow manual-priced catalogue items when a branch/service
-- price row is missing.
--
-- Preserves public.add_order_item signature, return type, authorization,
-- branch checks, security definer setting, search_path, grants, normal
-- catalogue pricing behavior, merge rules, and total recalculation.
-- =========================================================
create or replace function public.add_order_item(
  p_batch_id uuid,
  p_service_id uuid,
  p_garment_item_id uuid default null,
  p_custom_item_name text default null,
  p_quantity integer default 1,
  p_base_unit_price numeric default null,
  p_stain_count integer default 0,
  p_notes text default null,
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
  v_order public.orders;
  v_service public.services;
  v_garment public.garment_items;
  v_order_number text;
  v_service_sequence bigint;
  v_initial_stage_code text;
  v_custom_name text;
  v_notes text;
  v_override_reason text;
  v_is_custom boolean;
  v_is_spot_remove boolean;
  v_express_charge_rate numeric(8, 4);
  v_catalogue_price numeric(12, 2);
  v_base_unit_price numeric(12, 2);
  v_express_charge_unit numeric(12, 2);
  v_system_unit_price numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_base_line_total numeric(12, 2);
  v_express_charge_total numeric(12, 2);
  v_final_line_total numeric(12, 2);
  v_price_source text;
  v_has_manual_override boolean;
  v_missing_catalogue_manual boolean := false;
  v_existing_item public.order_items;
  v_item public.order_items;
  v_order_total_pieces integer;
  v_order_base_subtotal numeric(12, 2);
  v_order_express_charge_total numeric(12, 2);
  v_order_final_total numeric(12, 2);
  v_batch_total_pieces integer;
  v_batch_base_subtotal numeric(12, 2);
  v_batch_express_charge_total numeric(12, 2);
  v_batch_grand_total numeric(12, 2);
  v_lock_key text;
begin
  if p_batch_id is null then
    raise exception 'batch id required'
      using errcode = '22023';
  end if;

  if p_service_id is null then
    raise exception 'service id required'
      using errcode = '22023';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'invalid quantity'
      using errcode = '22023';
  end if;

  if p_stain_count is null or p_stain_count < 0 then
    raise exception 'invalid stain count'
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

  -- Lock and validate the draft batch before touching any child order/item.
  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id then
    raise exception 'batch branch access denied'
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

  select s.*
  into v_service
  from public.services s
  where s.id = p_service_id
    and s.is_active = true
  limit 1;

  if not found then
    raise exception 'active service not found'
      using errcode = 'P0001';
  end if;

  v_is_spot_remove :=
    regexp_replace(lower(btrim(coalesce(v_service.service_code, ''))), '[^a-z0-9]+', '', 'g') = 'spotremove'
    and regexp_replace(lower(btrim(coalesce(v_service.service_name, ''))), '[^a-z0-9]+', '', 'g') = 'spotremoval';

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

  -- Serialize first-click creation for this exact batch/service. The unique
  -- orders_batch_service_unique_idx remains the final database protection.
  -- This lock avoids two concurrent sessions creating and consuming two
  -- service order numbers for the same batch/service pair.
  v_lock_key := p_batch_id::text || ':' || p_service_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  select o.*
  into v_order
  from public.orders o
  where o.order_batch_id = p_batch_id
    and o.service_id = p_service_id
  for update;

  if not found then
    v_order_number := public.next_branch_service_order_number(v_batch.branch_id, p_service_id);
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
        v_batch.is_express,
        0,
        0,
        0,
        null,
        null
      )
      returning * into v_order;
    exception
      when unique_violation then
        select o.*
        into v_order
        from public.orders o
        where o.order_batch_id = p_batch_id
          and o.service_id = p_service_id
        for update;

        if not found then
          raise;
        end if;
    end;
  else
    if v_order.status <> 'draft'
       or v_order.confirmed_at is not null
       or v_order.cancelled_at is not null then
      raise exception 'order is not editable'
        using errcode = 'P0001';
    end if;
  end if;

  v_custom_name := nullif(btrim(coalesce(p_custom_item_name, '')), '');
  v_notes := nullif(btrim(coalesce(p_notes, '')), '');
  v_override_reason := nullif(btrim(coalesce(p_price_override_reason, '')), '');
  v_is_custom := p_garment_item_id is null;

  if v_is_custom then
    if v_custom_name is null then
      raise exception 'custom item name required'
        using errcode = '22023';
    end if;

    if p_base_unit_price is null or p_base_unit_price < 0 then
      raise exception 'invalid custom item price'
        using errcode = '22023';
    end if;

    v_base_unit_price := round(p_base_unit_price::numeric, 2);
    v_price_source := 'custom';
  else
    if v_custom_name is not null then
      raise exception 'custom item name must be empty for catalogue item'
        using errcode = '22023';
    end if;

    select gi.*
    into v_garment
    from public.garment_items gi
    where gi.id = p_garment_item_id
      and gi.is_active = true
    limit 1;

    if not found then
      raise exception 'active garment not found'
        using errcode = 'P0001';
    end if;

    if v_is_spot_remove then
      if p_base_unit_price is null then
        raise exception 'manual price required for spot removal'
          using errcode = '22023';
      end if;

      if p_base_unit_price < 0 then
        raise exception 'invalid manual price'
          using errcode = '22023';
      end if;

      if v_override_reason is null then
        raise exception 'price override reason required'
          using errcode = '22023';
      end if;

      -- Spot Removal / Stain Removal is condition-based manual pricing.
      -- Do not require or mutate public.service_prices for this service.
      v_base_unit_price := round(p_base_unit_price::numeric, 2);
      v_price_source := 'manual_override';
    else
      select sp.price
      into v_catalogue_price
      from public.service_prices sp
      where sp.branch_id = v_order.branch_id
        and sp.garment_item_id = p_garment_item_id
        and sp.service_id = v_order.service_id
        and sp.is_active = true
      limit 1;

      if not found then
        if p_base_unit_price is null then
          raise exception 'active branch price not configured'
            using errcode = 'P0001';
        end if;

        if p_base_unit_price < 0 then
          raise exception 'invalid manual price'
            using errcode = '22023';
        end if;

        if v_override_reason is null then
          raise exception 'price override reason required'
            using errcode = '22023';
        end if;

        -- Missing branch/service/garment catalogue prices may be handled as a
        -- one-order manual override. This does not insert, update, or infer a
        -- public.service_prices row, and future orders remain unaffected.
        v_base_unit_price := round(p_base_unit_price::numeric, 2);
        v_price_source := 'manual_override';
        v_missing_catalogue_manual := true;
      else
        -- Catalogue garment base price is always controlled by service_prices.
        -- A supplied p_base_unit_price is treated as an optional final charged
        -- price override, not as a replacement catalogue/base price.
        v_base_unit_price := round(v_catalogue_price::numeric, 2);
        v_price_source := 'catalogue';
      end if;
    end if;
  end if;

  if p_base_unit_price is not null and p_base_unit_price < 0 then
    raise exception 'invalid manual price'
      using errcode = '22023';
  end if;

  -- Single express-pricing configuration point for this RPC.
  -- Replace this assignment with a pricing/settings table lookup when a
  -- configurable express-rate source is introduced.
  v_express_charge_rate := 0.50;

  if v_order.is_express then
    v_express_charge_unit := round(v_base_unit_price * v_express_charge_rate, 2);
  else
    v_express_charge_unit := 0;
  end if;

  v_system_unit_price := round(v_base_unit_price + v_express_charge_unit, 2);
  v_has_manual_override := not v_is_spot_remove
    and not v_missing_catalogue_manual
    and p_base_unit_price is not null
    and round(p_base_unit_price::numeric, 2) <> v_system_unit_price;

  if v_has_manual_override then
    if v_is_custom then
      raise exception 'custom item price override is not supported'
        using errcode = '22023';
    end if;

    if v_override_reason is null then
      raise exception 'price override reason required'
        using errcode = '22023';
    end if;

    v_final_unit_price := round(p_base_unit_price::numeric, 2);
    v_price_source := 'manual_override';
  else
    v_final_unit_price := v_system_unit_price;
  end if;

  v_base_line_total := round(v_base_unit_price * p_quantity, 2);
  v_express_charge_total := round(v_express_charge_unit * p_quantity, 2);
  v_final_line_total := round(v_final_unit_price * p_quantity, 2);

  -- Merge only when every ambiguity-sensitive attribute matches.
  select oi.*
  into v_existing_item
  from public.order_items oi
  where oi.order_id = v_order.id
    and oi.service_id = v_order.service_id
    and (
      (not v_is_custom and oi.garment_item_id = p_garment_item_id)
      or (v_is_custom and oi.garment_item_id is null and lower(btrim(oi.item_name)) = lower(v_custom_name))
    )
    and oi.is_custom_item = v_is_custom
    and oi.base_unit_price = v_base_unit_price
    and oi.express_charge_unit = v_express_charge_unit
    and oi.express_charge_rate is not distinct from case when v_order.is_express then v_express_charge_rate else null end
    and oi.system_calculated_unit_price = v_system_unit_price
    and oi.final_unit_price = v_final_unit_price
    and oi.price_source = v_price_source
    and oi.stain_count = p_stain_count
    and nullif(btrim(coalesce(oi.custom_notes, '')), '') is not distinct from v_notes
  order by oi.created_at desc
  limit 1
  for update;

  if found then
    update public.order_items oi
    set
      quantity = oi.quantity + p_quantity,
      base_line_total = round(oi.base_unit_price * (oi.quantity + p_quantity), 2),
      express_charge_total = round(oi.express_charge_unit * (oi.quantity + p_quantity), 2),
      final_line_total = round(oi.final_unit_price * (oi.quantity + p_quantity), 2),
      line_total = round(oi.final_unit_price * (oi.quantity + p_quantity), 2)
    where oi.id = v_existing_item.id
    returning * into v_item;
  else
    insert into public.order_items (
      order_id,
      garment_item_id,
      service_id,
      item_name,
      service_name,
      quantity,
      unit_price,
      line_total,
      is_custom_item,
      custom_notes,
      base_unit_price,
      express_charge_unit,
      express_charge_rate,
      system_calculated_unit_price,
      final_unit_price,
      base_line_total,
      express_charge_total,
      final_line_total,
      stain_count,
      price_source,
      price_override_reason,
      price_edited_by,
      price_edited_at
    )
    values (
      v_order.id,
      case when v_is_custom then null else p_garment_item_id end,
      v_order.service_id,
      case when v_is_custom then v_custom_name else v_garment.item_name end,
      v_service.service_name,
      p_quantity,
      v_final_unit_price,
      v_final_line_total,
      v_is_custom,
      v_notes,
      v_base_unit_price,
      v_express_charge_unit,
      case when v_order.is_express then v_express_charge_rate else null end,
      v_system_unit_price,
      v_final_unit_price,
      v_base_line_total,
      v_express_charge_total,
      v_final_line_total,
      p_stain_count,
      v_price_source,
      case when v_price_source = 'manual_override' then v_override_reason else null end,
      case when v_price_source = 'manual_override' then v_employee.id else null end,
      case when v_price_source = 'manual_override' then now() else null end
    )
    returning * into v_item;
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
  where oi.order_id = v_order.id;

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
  where o.id = v_order.id
  returning * into v_order;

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
    v_order.id,
    v_order.order_number,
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

comment on function public.add_order_item(
  uuid,
  uuid,
  uuid,
  text,
  integer,
  numeric,
  integer,
  text,
  text
) is
  'Adds or increments one item in a draft order batch, creating the draft operational service order when needed.';

revoke all on function public.add_order_item(
  uuid,
  uuid,
  uuid,
  text,
  integer,
  numeric,
  integer,
  text,
  text
) from public;

revoke all on function public.add_order_item(
  uuid,
  uuid,
  uuid,
  text,
  integer,
  numeric,
  integer,
  text,
  text
) from anon;

grant execute on function public.add_order_item(
  uuid,
  uuid,
  uuid,
  text,
  integer,
  numeric,
  integer,
  text,
  text
) to authenticated;

-- =========================================================
-- =========================================================
-- Transactional validation tests (manual execution, rollback-only)
-- Replace placeholders with real draft batch/service/garment ids.
-- =========================================================

-- begin;
--
-- -- 1. SPOT_REMOVE + real garment + manual price succeeds without service_prices.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<SPOT_REMOVE_SERVICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, 100, 1, 'Visible stain on collar', 'Stain removal manual price');
--
-- -- 2. SPOT_REMOVE + null manual price fails.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<SPOT_REMOVE_SERVICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, null, 1, 'Visible stain on collar', 'Stain removal manual price');
--
-- -- 3. SPOT_REMOVE + negative manual price fails.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<SPOT_REMOVE_SERVICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, -1, 1, 'Visible stain on collar', 'Stain removal manual price');
--
-- -- 4. SPOT_REMOVE stores stain_count and note.
-- select oi.stain_count, oi.custom_notes, oi.price_source, oi.base_unit_price, oi.final_unit_price
-- from public.order_items oi
-- join public.orders o on o.id = oi.order_id
-- where o.order_batch_id = '<DRAFT_BATCH_ID>'::uuid
--   and o.service_id = '<SPOT_REMOVE_SERVICE_ID>'::uuid;
--
-- -- 5. Repeated same garment/same price increments correctly.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<SPOT_REMOVE_SERVICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, 100, 1, 'Visible stain on collar', 'Stain removal manual price');
--
-- -- 6. Same garment/different manual price does not merge incorrectly.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<SPOT_REMOVE_SERVICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, 125, 1, 'Visible stain on collar', 'Stain removal manual price');
--
-- -- 7. Normal catalogue service without service_prices still fails.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<NORMAL_SERVICE_WITHOUT_PRICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, null, 0, null, null);
--
-- -- 8. Normal catalogue service with service_prices still succeeds.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<NORMAL_SERVICE_WITH_PRICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, null, 0, null, null);
--
-- -- 9. Existing manual override behavior for catalogue services remains unchanged.
-- select * from public.add_order_item('<DRAFT_BATCH_ID>'::uuid, '<NORMAL_SERVICE_WITH_PRICE_ID>'::uuid, '<GARMENT_ITEM_ID>'::uuid, null, 1, 99, 0, null, 'Manager approved counter price');
--
-- -- 10. No service_prices row is created or modified by Spot Removal.
-- select count(*) as spot_remove_service_prices
-- from public.service_prices
-- where service_id = '<SPOT_REMOVE_SERVICE_ID>'::uuid;
--
-- rollback;
