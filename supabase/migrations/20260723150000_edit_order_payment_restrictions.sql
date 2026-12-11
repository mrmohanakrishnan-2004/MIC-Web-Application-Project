-- =========================================================
-- MIC Laundry Management System
-- Edit Order rights with payment-based restrictions
--
-- Purpose:
-- - Keeps payment history immutable.
-- - Allows confirmed/received order edits before payment.
-- - Allows partial-payment edits only when the recalculated total remains
--   greater than or equal to the amount already paid.
-- - Blocks Shopkeeper financial edits after full payment while preserving
--   non-financial edits such as notes, stain count and delivery details.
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
  v_batch_payment_total numeric(12, 2);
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

  if v_batch.cancelled_at is not null
     or v_batch.status not in ('draft', 'confirmed')
     or (v_batch.status = 'confirmed' and v_batch.confirmed_at is null) then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  if v_batch.status = 'confirmed'
     and coalesce(v_batch.total_paid, 0) > 0
     and coalesce(v_batch.balance_amount, 0) = 0
     and v_employee.role = 'shopkeeper' then
    raise exception 'This order is fully paid. Only non-financial details can be changed.'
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

  if v_batch.status = 'confirmed' then
    perform o.id
    from public.orders o
    where o.order_batch_id = v_batch.id
      and o.cancelled_at is null
    for update;

    if exists (
      select 1
      from public.orders o
      where o.order_batch_id = v_batch.id
        and o.cancelled_at is null
        and (
          o.status <> 'confirmed'
          or o.current_stage <> 'received'
        )
    ) then
      raise exception 'order is not editable'
        using errcode = 'P0001';
    end if;
  end if;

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
        case when v_batch.status = 'confirmed' then 'confirmed' else 'draft' end,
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
        case when v_batch.status = 'confirmed' then coalesce(v_batch.confirmed_at, now()) else null end,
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
    if v_order.cancelled_at is not null
       or v_order.status not in ('draft', 'confirmed')
       or (v_order.status = 'confirmed' and v_order.current_stage <> 'received') then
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

  v_batch_payment_total := coalesce(v_batch.total_paid, 0)::numeric(12, 2);

  if v_batch_grand_total < v_batch_payment_total then
    raise exception 'The edited order total cannot be lower than the amount already paid.'
      using errcode = '22023';
  end if;

  update public.order_batches ob
  set
    total_pieces = v_batch_total_pieces,
    base_subtotal = v_batch_base_subtotal,
    express_charge_total = v_batch_express_charge_total,
    grand_total = v_batch_grand_total,
    balance_amount = greatest(v_batch_grand_total - v_batch_payment_total, 0),
    payment_status = case
      when v_batch_payment_total = 0 then 'unpaid'
      when v_batch_payment_total >= v_batch_grand_total then 'paid'
      else 'partially_paid'
    end,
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
  v_is_spot_remove boolean;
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
  v_batch_payment_total numeric(12, 2);
  v_old_order_item_count integer;
  v_financial_change_requested boolean;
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

  if v_batch.cancelled_at is not null
     or v_batch.status not in ('draft', 'confirmed')
     or (v_batch.status = 'confirmed' and v_batch.confirmed_at is null) then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  v_financial_change_requested :=
    p_quantity is not null
    or (p_service_id is not null and p_service_id is distinct from v_existing_item.service_id)
    or (p_garment_item_id is not null and p_garment_item_id is distinct from v_existing_item.garment_item_id)
    or p_custom_item_name is not null
    or p_is_express is not null
    or p_final_unit_price is not null
    or coalesce(p_remove_manual_override, false);

  if v_batch.status = 'confirmed'
     and coalesce(v_batch.total_paid, 0) > 0
     and coalesce(v_batch.balance_amount, 0) = 0
     and v_employee.role = 'shopkeeper'
     and v_financial_change_requested then
    raise exception 'This order is fully paid. Only non-financial details can be changed.'
      using errcode = 'P0001';
  end if;

  if v_old_order.cancelled_at is not null
     or v_old_order.status not in ('draft', 'confirmed')
     or (v_old_order.status = 'confirmed' and v_old_order.current_stage <> 'received') then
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

  -- Serialize service-order creation/move for this batch/service. The unique
  -- orders_batch_service_unique_idx remains the final database protection.
  v_lock_key := v_batch.id::text || ':' || v_target_service_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  if v_batch.status = 'confirmed' then
    perform o.id
    from public.orders o
    where o.order_batch_id = v_batch.id
      and o.cancelled_at is null
    for update;

    if exists (
      select 1
      from public.orders o
      where o.order_batch_id = v_batch.id
        and o.cancelled_at is null
        and (
          o.status <> 'confirmed'
          or o.current_stage <> 'received'
        )
    ) then
      raise exception 'order is not editable'
        using errcode = 'P0001';
    end if;
  end if;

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
      if v_target_order.cancelled_at is not null
         or v_target_order.status not in ('draft', 'confirmed')
         or (v_target_order.status = 'confirmed' and v_target_order.current_stage <> 'received') then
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
          case when v_batch.status = 'confirmed' then 'confirmed' else 'draft' end,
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
          case when v_batch.status = 'confirmed' then coalesce(v_batch.confirmed_at, now()) else null end,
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

    if v_is_spot_remove then
      if p_final_unit_price is not null then
        v_base_unit_price := round(p_final_unit_price::numeric, 2);
      else
        v_base_unit_price := coalesce(v_existing_item.base_unit_price, v_existing_item.unit_price);
      end if;

      if v_base_unit_price is null or v_base_unit_price < 0 then
        raise exception 'invalid manual price'
          using errcode = '22023';
      end if;

      v_price_source := 'manual_override';
      v_override_reason := coalesce(v_override_reason, v_existing_item.price_override_reason, 'Stain removal manual price');
    else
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

  if v_is_spot_remove and p_final_unit_price is not null then
    v_final_unit_price := round(p_final_unit_price::numeric, 2);
    v_price_source := 'manual_override';
  elsif coalesce(p_remove_manual_override, false) and not v_is_spot_remove then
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

  v_batch_payment_total := coalesce(v_batch.total_paid, 0)::numeric(12, 2);

  if v_batch_grand_total < v_batch_payment_total then
    raise exception 'The edited order total cannot be lower than the amount already paid.'
      using errcode = '22023';
  end if;

  update public.order_batches ob
  set
    total_pieces = v_batch_total_pieces,
    base_subtotal = v_batch_base_subtotal,
    express_charge_total = v_batch_express_charge_total,
    grand_total = v_batch_grand_total,
    balance_amount = greatest(v_batch_grand_total - v_batch_payment_total, 0),
    payment_status = case
      when v_batch_payment_total = 0 then 'unpaid'
      when v_batch_payment_total >= v_batch_grand_total then 'paid'
      else 'partially_paid'
    end,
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

create or replace function public.remove_order_item(
  p_order_item_id uuid
)
returns table (
  batch_id uuid,
  order_id uuid,
  remaining_pieces integer,
  order_total numeric,
  batch_total numeric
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
  v_item public.order_items;
  v_remaining_pieces integer;
  v_order_base_subtotal numeric(12, 2);
  v_order_express_charge_total numeric(12, 2);
  v_order_final_total numeric(12, 2);
  v_batch_total_pieces integer;
  v_batch_base_subtotal numeric(12, 2);
  v_batch_express_charge_total numeric(12, 2);
  v_batch_grand_total numeric(12, 2);
  v_batch_payment_total numeric(12, 2);
  v_order_was_deleted boolean := false;
  v_lock_key text;
begin
  if p_order_item_id is null then
    raise exception 'order item id required'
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
  into v_item
  from public.order_items oi
  where oi.id = p_order_item_id
  for update;

  if not found then
    raise exception 'order item not found'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_order
  from public.orders o
  where o.id = v_item.order_id
  for update;

  if not found then
    raise exception 'order not found'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id is null then
    raise exception 'order batch missing'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_order.order_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id
     or v_order.branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if v_employee.role = 'shopkeeper'
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied'
      using errcode = '42501';
  end if;

  if v_batch.cancelled_at is not null
     or v_batch.status not in ('draft', 'confirmed')
     or (v_batch.status = 'confirmed' and v_batch.confirmed_at is null) then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  if v_batch.status = 'confirmed'
     and coalesce(v_batch.total_paid, 0) > 0
     and coalesce(v_batch.balance_amount, 0) = 0
     and v_employee.role = 'shopkeeper' then
    raise exception 'This order is fully paid. Only non-financial details can be changed.'
      using errcode = 'P0001';
  end if;

  if v_order.cancelled_at is not null
     or v_order.status not in ('draft', 'confirmed')
     or (v_order.status = 'confirmed' and v_order.current_stage <> 'received') then
    raise exception 'order is not editable'
      using errcode = 'P0001';
  end if;

  -- Match the cart RPC locking shape: serialize writes that touch this
  -- batch/service operational order, while row locks protect the specific
  -- item/order/batch records.
  v_lock_key := v_batch.id::text || ':' || v_order.service_id::text;
  perform pg_advisory_xact_lock(hashtextextended(v_lock_key, 0));

  delete from public.order_items oi
  where oi.id = v_item.id;

  select
    coalesce(sum(oi.quantity), 0)::integer,
    coalesce(sum(oi.base_line_total), 0)::numeric(12, 2),
    coalesce(sum(oi.express_charge_total), 0)::numeric(12, 2),
    coalesce(sum(oi.final_line_total), 0)::numeric(12, 2)
  into
    v_remaining_pieces,
    v_order_base_subtotal,
    v_order_express_charge_total,
    v_order_final_total
  from public.order_items oi
  where oi.order_id = v_order.id;

  if v_remaining_pieces = 0 then
    delete from public.orders o
    where o.id = v_order.id
      and o.status in ('draft', 'confirmed')
      and o.cancelled_at is null;

    v_order_was_deleted := true;
    v_order_final_total := 0;
  else
    update public.orders o
    set
      total_dress_count = v_remaining_pieces,
      base_subtotal = v_order_base_subtotal,
      express_charge_total = v_order_express_charge_total,
      final_total = v_order_final_total,
      subtotal = v_order_base_subtotal,
      total_amount = v_order_final_total,
      balance_amount = greatest(v_order_final_total - o.paid_amount, 0),
      updated_at = now()
    where o.id = v_order.id;
  end if;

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

  v_batch_payment_total := coalesce(v_batch.total_paid, 0)::numeric(12, 2);

  if v_batch_grand_total < v_batch_payment_total then
    raise exception 'The edited order total cannot be lower than the amount already paid.'
      using errcode = '22023';
  end if;

  update public.order_batches ob
  set
    total_pieces = v_batch_total_pieces,
    base_subtotal = v_batch_base_subtotal,
    express_charge_total = v_batch_express_charge_total,
    grand_total = v_batch_grand_total,
    balance_amount = greatest(v_batch_grand_total - v_batch_payment_total, 0),
    payment_status = case
      when v_batch_payment_total = 0 then 'unpaid'
      when v_batch_payment_total >= v_batch_grand_total then 'paid'
      else 'partially_paid'
    end,
    updated_at = now()
  where ob.id = v_batch.id;

  return query
  select
    v_batch.id,
    case when v_order_was_deleted then null::uuid else v_order.id end,
    v_remaining_pieces,
    v_order_final_total,
    v_batch_grand_total;
end;
$$;

comment on function public.remove_order_item(uuid) is
  'Deletes one draft Shopkeeper cart item, deletes an empty draft operational order, and recalculates order/batch totals.';

revoke all on function public.remove_order_item(uuid) from public;
revoke all on function public.remove_order_item(uuid) from anon;

grant execute on function public.remove_order_item(uuid) to authenticated;

create or replace function public.update_order_batch_draft(
  p_batch_id uuid,
  p_source_type text,
  p_delivery_type text,
  p_expected_delivery_at timestamptz default null,
  p_expected_delivery_time time default null,
  p_is_express boolean default false,
  p_notes text default null
)
returns table (
  id uuid,
  batch_number text,
  customer_id uuid,
  branch_id uuid,
  created_by_employee_id uuid,
  order_date date,
  source_type text,
  delivery_type text,
  expected_delivery_at timestamptz,
  expected_delivery_time time,
  is_express boolean,
  total_pieces integer,
  base_subtotal numeric,
  express_charge_total numeric,
  grand_total numeric,
  notes text,
  status text,
  created_at timestamptz,
  updated_at timestamptz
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
  v_notes text;
  v_financial_change_requested boolean;
begin
  if p_batch_id is null then
    raise exception 'batch id required'
      using errcode = '22023';
  end if;

  if p_source_type is null or p_source_type not in ('walk_in', 'home_pickup') then
    raise exception 'invalid source type'
      using errcode = '22023';
  end if;

  if p_delivery_type is null or p_delivery_type not in ('customer_pickup', 'home_delivery') then
    raise exception 'invalid delivery type'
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

  -- Lock the batch before access/status checks so concurrent edits are
  -- serialized and the function remains atomic.
  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_batch_id
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = 'P0001';
  end if;

  -- Owner/admin remain branch-restricted in this first implementation.
  -- No branch_id is accepted from the frontend.
  if v_batch.branch_id <> v_employee.branch_id then
    raise exception 'batch branch access denied'
      using errcode = '42501';
  end if;

  -- Shopkeepers may update only their own draft batches. Owner/admin may
  -- update any draft batch inside their assigned branch.
  if v_employee.role = 'shopkeeper'
     and v_batch.created_by_employee_id is distinct from v_employee.id then
    raise exception 'batch creator access denied'
      using errcode = '42501';
  end if;

  -- Only draft batches are editable. Any other status, confirmed_at, or
  -- cancelled_at means the visit has moved beyond draft editing.
  if v_batch.cancelled_at is not null
     or v_batch.status not in ('draft', 'confirmed')
     or (v_batch.status = 'confirmed' and v_batch.confirmed_at is null) then
    raise exception 'batch is not editable'
      using errcode = 'P0001';
  end if;

  v_financial_change_requested := p_is_express is distinct from v_batch.is_express;

  if v_batch.status = 'confirmed'
     and coalesce(v_batch.total_paid, 0) > 0
     and coalesce(v_batch.balance_amount, 0) = 0
     and v_employee.role = 'shopkeeper'
     and v_financial_change_requested then
    raise exception 'This order is fully paid. Only non-financial details can be changed.'
      using errcode = 'P0001';
  end if;

  if v_batch.status = 'confirmed' then
    perform o.id
    from public.orders o
    where o.order_batch_id = v_batch.id
      and o.cancelled_at is null
    for update;

    if exists (
      select 1
      from public.orders o
      where o.order_batch_id = v_batch.id
        and o.cancelled_at is null
        and (
          o.status <> 'confirmed'
          or o.current_stage <> 'received'
        )
    ) then
      raise exception 'order is not editable'
        using errcode = 'P0001';
    end if;
  end if;

  v_notes := nullif(btrim(coalesce(p_notes, '')), '');

  -- Visit-level draft editing only. Totals, customer, branch, status,
  -- order items, and operational workflow records are intentionally not
  -- touched here.
  update public.order_batches ob
  set
    source_type = p_source_type,
    delivery_type = p_delivery_type,
    expected_delivery_at = p_expected_delivery_at,
    expected_delivery_time = p_expected_delivery_time,
    is_express = coalesce(p_is_express, false),
    notes = v_notes,
    balance_amount = greatest(coalesce(ob.grand_total, 0) - coalesce(ob.total_paid, 0), 0),
    payment_status = case
      when coalesce(ob.total_paid, 0) = 0 then 'unpaid'
      when coalesce(ob.total_paid, 0) >= coalesce(ob.grand_total, 0) then 'paid'
      else 'partially_paid'
    end,
    updated_at = now()
  where ob.id = v_batch.id
  returning ob.* into v_batch;

  return query
  select
    ob.id,
    ob.batch_number,
    ob.customer_id,
    ob.branch_id,
    ob.created_by_employee_id,
    ob.order_date,
    ob.source_type,
    ob.delivery_type,
    ob.expected_delivery_at,
    ob.expected_delivery_time,
    ob.is_express,
    ob.total_pieces,
    ob.base_subtotal,
    ob.express_charge_total,
    ob.grand_total,
    ob.notes,
    ob.status,
    ob.created_at,
    ob.updated_at
  from public.order_batches ob
  where ob.id = v_batch.id;
end;
$$;

revoke all on function public.update_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) from public;

revoke all on function public.update_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) from anon;

grant execute on function public.update_order_batch_draft(
  uuid,
  text,
  text,
  timestamptz,
  time,
  boolean,
  text
) to authenticated;



-- =========================================================
-- Authoritative loader for confirmed-order editing by batch UUID.
-- Route state may be used by React as an initial cache, but this function
-- is the backend-authorized source for refresh/direct URL editing.
-- =========================================================
create or replace function public.shopkeeper_order_batch_for_edit(
  p_batch_id uuid
)
returns table (
  order_batch_id uuid,
  placed_at timestamptz,
  order_date date,
  customer_name text,
  customer_mobile text,
  customer_address text,
  branch_id uuid,
  branch_name text,
  delivery_type text,
  expected_delivery_at timestamptz,
  expected_delivery_time time,
  notes text,
  batch_status text,
  payment_status text,
  total_paid numeric,
  balance_amount numeric,
  grand_total numeric,
  total_pieces integer,
  order_ids jsonb,
  services jsonb,
  service_orders jsonb,
  overall_stage text,
  total_count bigint,
  summary_total_batches bigint,
  summary_in_process bigint,
  summary_ready bigint,
  summary_pending_payment bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_batch public.order_batches;
begin
  if p_batch_id is null then
    raise exception 'batch id required'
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

  return query
  with order_rows as (
    select
      o.id,
      o.order_batch_id,
      o.order_number,
      o.service_id,
      o.service_code_snapshot,
      o.service_name_snapshot,
      o.current_stage,
      o.status,
      o.priority,
      o.expected_delivery_at,
      o.expected_delivery_time,
      o.created_at,
      coalesce(item_stats.piece_count, 0)::integer as item_piece_count,
      coalesce(item_stats.final_total, 0)::numeric(12, 2) as item_final_total,
      coalesce(item_stats.items, '[]'::jsonb) as items
    from public.orders o
    left join lateral (
      select
        coalesce(sum(oi.quantity), 0)::integer as piece_count,
        coalesce(sum(coalesce(oi.final_line_total, oi.line_total, 0)), 0)::numeric(12, 2) as final_total,
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'itemId', oi.id,
              'garmentItemId', oi.garment_item_id,
              'serviceId', oi.service_id,
              'customItemName', case when oi.is_custom_item then oi.item_name else null end,
              'garmentName', oi.item_name,
              'quantity', oi.quantity,
              'unitPrice', coalesce(oi.final_unit_price, oi.unit_price, 0),
              'amount', coalesce(oi.final_line_total, oi.line_total, 0),
              'stainCount', coalesce(oi.stain_count, 0),
              'notes', oi.custom_notes,
              'isCustomItem', coalesce(oi.is_custom_item, false),
              'priceSource', oi.price_source,
              'baseUnitPrice', coalesce(oi.base_unit_price, oi.unit_price, 0),
              'finalUnitPrice', coalesce(oi.final_unit_price, oi.unit_price, 0)
            )
            order by oi.created_at, oi.item_name
          ),
          '[]'::jsonb
        ) as items
      from public.order_items oi
      where oi.order_id = o.id
    ) item_stats on true
    where o.order_batch_id = v_batch.id
  ),
  batch_row as (
    select
      ob.id as order_batch_id,
      ob.created_at as placed_at,
      ob.order_date,
      coalesce(c.customer_name, 'Customer unavailable') as customer_name,
      coalesce(c.mobile, '') as customer_mobile,
      concat_ws(', ',
        nullif(c.address_line1, ''),
        nullif(c.address_line2, ''),
        nullif(c.area, ''),
        nullif(c.city, ''),
        nullif(c.state, ''),
        nullif(c.postal_code, '')
      ) as customer_address,
      ob.branch_id,
      coalesce(b.branch_name, 'Branch unavailable') as branch_name,
      ob.delivery_type,
      ob.expected_delivery_at,
      ob.expected_delivery_time,
      ob.notes,
      ob.status as batch_status,
      coalesce(ob.payment_status, 'unpaid') as payment_status,
      coalesce(ob.total_paid, 0)::numeric(12, 2) as total_paid,
      coalesce(ob.balance_amount, 0)::numeric(12, 2) as balance_amount,
      greatest(coalesce(ob.grand_total, 0), coalesce(sum(o.item_final_total), 0))::numeric(12, 2) as grand_total,
      coalesce(sum(o.item_piece_count), 0)::integer as total_pieces,
      coalesce(jsonb_agg(o.order_number order by o.created_at, o.order_number) filter (where o.id is not null), '[]'::jsonb) as order_ids,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'orderId', o.id,
            'orderNumber', o.order_number,
            'serviceId', o.service_id,
            'serviceCode', o.service_code_snapshot,
            'serviceName', coalesce(o.service_name_snapshot, s.service_name, 'Service'),
            'currentStage', o.current_stage,
            'status', o.status,
            'pieceCount', o.item_piece_count,
            'subtotal', o.item_final_total,
            'priority', o.priority,
            'expectedDeliveryAt', o.expected_delivery_at,
            'expectedDeliveryTime', o.expected_delivery_time
          )
          order by o.created_at, o.order_number
        ) filter (where o.id is not null),
        '[]'::jsonb
      ) as services,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'orderId', o.id,
            'orderNumber', o.order_number,
            'serviceId', o.service_id,
            'serviceCode', o.service_code_snapshot,
            'serviceName', coalesce(o.service_name_snapshot, s.service_name, 'Service'),
            'currentStage', o.current_stage,
            'status', o.status,
            'pieceCount', o.item_piece_count,
            'subtotal', o.item_final_total,
            'priority', o.priority,
            'expectedDeliveryAt', o.expected_delivery_at,
            'expectedDeliveryTime', o.expected_delivery_time,
            'items', o.items
          )
          order by o.created_at, o.order_number
        ) filter (where o.id is not null),
        '[]'::jsonb
      ) as service_orders,
      case
        when count(o.id) = 0 then initcap(ob.status)
        when bool_and(coalesce(o.status, '') in ('ready', 'delivered', 'completed')) then 'Ready'
        when bool_or(o.status = 'confirmed') then 'Confirmed'
        when bool_or(o.status = 'draft') then 'Draft'
        else initcap(min(coalesce(o.current_stage, o.status, ob.status)))
      end as overall_stage
    from public.order_batches ob
    left join public.customers c on c.id = ob.customer_id
    left join public.branches b on b.id = ob.branch_id
    left join order_rows o on o.order_batch_id = ob.id
    left join public.services s on s.id = o.service_id
    where ob.id = v_batch.id
    group by ob.id, c.customer_name, c.mobile, c.address_line1, c.address_line2,
      c.area, c.city, c.state, c.postal_code, b.branch_name
  )
  select
    br.order_batch_id,
    br.placed_at,
    br.order_date,
    br.customer_name,
    br.customer_mobile,
    br.customer_address,
    br.branch_id,
    br.branch_name,
    br.delivery_type,
    br.expected_delivery_at,
    br.expected_delivery_time,
    br.notes,
    br.batch_status,
    br.payment_status,
    br.total_paid,
    br.balance_amount,
    br.grand_total,
    br.total_pieces,
    br.order_ids,
    br.services,
    br.service_orders,
    br.overall_stage,
    1::bigint as total_count,
    1::bigint as summary_total_batches,
    case when br.overall_stage <> 'Ready' then 1::bigint else 0::bigint end as summary_in_process,
    case when br.overall_stage = 'Ready' then 1::bigint else 0::bigint end as summary_ready,
    case when br.payment_status in ('unpaid', 'partially_paid') and br.balance_amount > 0 then 1::bigint else 0::bigint end as summary_pending_payment
  from batch_row br;
end;
$$;

revoke all on function public.shopkeeper_order_batch_for_edit(uuid) from public;
revoke all on function public.shopkeeper_order_batch_for_edit(uuid) from anon;
grant execute on function public.shopkeeper_order_batch_for_edit(uuid) to authenticated;

-- =========================================================
-- Validation examples (run manually; SELECT-only unless wrapped in rollback)
-- =========================================================
-- select proname, pg_get_function_arguments(oid), prosecdef
-- from pg_proc
-- where proname in ('add_order_item', 'update_order_item', 'remove_order_item', 'update_order_batch_draft')
-- order by proname;
--
-- select id, status, total_paid, balance_amount, payment_status, grand_total
-- from public.order_batches
-- where status = 'confirmed'
-- order by updated_at desc
-- limit 20;
--
-- Transactional checks should be run in a non-production test batch only:
-- begin;
-- -- unpaid confirmed/received batch: add/update/remove should succeed.
-- -- partially paid batch: edits should succeed only when grand_total >= total_paid.
-- -- fully paid shopkeeper: financial add/update/remove should raise
-- -- 'This order is fully paid. Only non-financial details can be changed.'
-- rollback;

-- =========================================================
-- Rollback note
-- =========================================================
-- Restore the previous RPC definitions from:
-- - 20260722090000_update_add_order_item_for_missing_catalogue_manual_price.sql
-- - 20260721140000_update_order_item_rpc.sql
-- - 20260721150000_remove_order_item_rpc.sql
-- - 20260721110000_update_order_batch_draft_rpc.sql
