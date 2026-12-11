-- =========================================================
-- MIC Laundry Management System
-- Operations Manager confirmed-order edit save RPC.
--
-- Phase 1 non-structural correction (Staging only):
-- - Additive RPC; does not modify existing Shopkeeper RPCs/RLS.
-- - Preserves service order ids, order numbers, workflow stage/status,
--   delivery status, payments, and historical records.
-- - Rejects structural garment edits and unsafe payment allocation
--   or service-order numbering.
-- =========================================================
begin;
create or replace function public.operations_update_confirmed_order_batch(
  p_batch_id uuid,
  p_expected_snapshot jsonb,
  p_batch_details jsonb,
  p_items jsonb
)
returns table (
  order_batch_id uuid,
  updated_at timestamptz,
  total_pieces integer,
  base_subtotal numeric,
  express_charge_total numeric,
  grand_total numeric,
  total_paid numeric,
  balance_amount numeric,
  payment_status text,
  updated_order_ids uuid[]
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees%rowtype;
  v_batch public.order_batches%rowtype;
  v_batch_updated_at timestamptz;
  v_batch_delivery_type text;
  v_batch_expected_delivery_at timestamptz;
  v_batch_expected_delivery_time time;
  v_batch_notes text;
  v_batch_is_express boolean;
  v_payload_len integer;
  v_existing_item_ids uuid[];
  v_seen_item_ids uuid[] := array[]::uuid[];
  v_order_ids uuid[];
  v_updated_order_ids uuid[];
  v_unallocated_batch_paid numeric(12, 2);
  v_has_invalid_service_payment boolean;
  v_snapshot_mismatch boolean;
  v_price_metadata_changed boolean;
  v_batch_total_paid numeric(12, 2);
  v_batch_total_pieces integer;
  v_batch_base_subtotal numeric(12, 2);
  v_batch_express_charge_total numeric(12, 2);
  v_batch_grand_total numeric(12, 2);
  v_batch_balance numeric(12, 2);
  v_batch_payment_status text;
  v_payload jsonb;
  v_item_id uuid;
  v_order_id uuid;
  v_service_id uuid;
  v_garment_item_id uuid;
  v_is_custom boolean;
  v_item_name text;
  v_custom_name text;
  v_notes text;
  v_quantity integer;
  v_stain_count integer;
  v_price_source text;
  v_base_unit_price numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_express_charge_unit numeric(12, 2);
  v_express_charge_rate numeric(6, 4);
  v_system_unit_price numeric(12, 2);
  v_catalogue_price numeric(12, 2);
  v_base_line_total numeric(12, 2);
  v_express_line_total numeric(12, 2);
  v_final_line_total numeric(12, 2);
  v_price_override_reason text;
  v_order public.orders%rowtype;
  v_existing_item public.order_items%rowtype;
  v_service_name text;
  v_garment_name text;
begin
  if p_batch_id is null then
    raise exception 'batch id required'
      using errcode = '22023';
  end if;
  if p_expected_snapshot is null
     or jsonb_typeof(p_expected_snapshot) <> 'object' then
    raise exception 'expected snapshot required'
      using errcode = '22023';
  end if;
  if p_batch_details is null
     or jsonb_typeof(p_batch_details) <> 'object' then
    raise exception 'batch details required'
      using errcode = '22023';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array' then
    raise exception 'complete garment item list required'
      using errcode = '22023';
  end if;
  v_payload_len := jsonb_array_length(p_items);
  if v_payload_len <= 0 then
    raise exception 'confirmed order must contain at least one garment item'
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
  if v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;
  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from public.branches b
    where b.id = v_employee.branch_id
      and b.is_active = true
  ) then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;
  -- Use the same batch-level lock key family as payment and confirmation RPCs.
  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));
  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_batch_id
  for update;
  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from public.branches b
    where b.id = v_batch.branch_id
      and b.is_active = true
  ) then
    raise exception 'batch branch inactive'
      using errcode = 'P0001';
  end if;
  -- MIC Operations Managers are intentionally all-active-branch scoped here.
  -- Owner/admin share that all-active-branch visibility. This function does
  -- not grant Shopkeeper access and does not change branch RLS policies.
  if v_batch.cancelled_at is not null
     or v_batch.status <> 'confirmed'
     or v_batch.confirmed_at is null then
    raise exception 'only confirmed, active batches can be edited'
      using errcode = 'P0001';
  end if;
  v_batch_updated_at :=
    nullif(
      coalesce(
        p_expected_snapshot->>'batchUpdatedAt',
        p_expected_snapshot->>'batch_updated_at',
        p_expected_snapshot->>'updatedAt',
        p_expected_snapshot->>'updated_at'
      ),
      ''
    )::timestamptz;
  if v_batch_updated_at is null then
    raise exception 'expected batch updated_at snapshot required'
      using errcode = '22023';
  end if;
  if v_batch.updated_at is distinct from v_batch_updated_at then
    raise exception 'order batch has changed; refresh before saving'
      using errcode = '40001';
  end if;
  select
    coalesce(array_agg(o.id order by o.created_at, o.id), array[]::uuid[])
  into v_order_ids
  from public.orders o
  where o.order_batch_id = v_batch.id
    and coalesce(o.status, '') <> 'cancelled'
    and coalesce(o.current_stage, '') <> 'cancelled';
  if cardinality(v_order_ids) = 0 then
    raise exception 'order batch has no editable service orders'
      using errcode = 'P0001';
  end if;
  -- Phase 1: processing and ready orders may receive non-structural corrections.
  -- Never edit delivered, cancelled, or explicitly locked service orders.
  if exists (
    select 1
    from public.orders o
    where o.order_batch_id = v_batch.id
      and (
        o.cancelled_at is not null
        or o.delivered_at is not null
        or o.status in ('delivered', 'cancelled')
        or o.current_stage in ('delivered', 'cancelled')
        or o.current_stage is null
        or o.order_locked_at is not null
      )
  ) then
    raise exception 'batch contains delivered, cancelled, or locked service orders'
      using errcode = 'P0001';
  end if;
  -- Garment/bag tags and handovers are retained without modification.
  -- The immutable-item validation below prevents changing their identities.

  select coalesce(array_agg(oi.id order by oi.created_at, oi.id), array[]::uuid[])
  into v_existing_item_ids
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.order_batch_id = v_batch.id
    and o.id = any(v_order_ids);
  if jsonb_typeof(p_expected_snapshot->'orders') <> 'array'
     or jsonb_typeof(p_expected_snapshot->'items') <> 'array' then
    raise exception 'expected snapshot must include complete orders and items arrays'
      using errcode = '22023';
  end if;
  with expected_orders as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'orderId', nullif(coalesce(s.value->>'orderId', s.value->>'order_id'), '')::uuid,
          'serviceId', nullif(coalesce(s.value->>'serviceId', s.value->>'service_id'), '')::uuid,
          'currentStage', coalesce(s.value->>'currentStage', s.value->>'current_stage'),
          'status', s.value->>'status',
          'orderEditVersion', nullif(coalesce(s.value->>'orderEditVersion', s.value->>'order_edit_version'), '')::integer,
          'totalDressCount', nullif(coalesce(s.value->>'totalDressCount', s.value->>'total_dress_count'), '')::integer,
          'baseSubtotal', round(nullif(coalesce(s.value->>'baseSubtotal', s.value->>'base_subtotal'), '')::numeric, 2),
          'expressChargeTotal', round(nullif(coalesce(s.value->>'expressChargeTotal', s.value->>'express_charge_total'), '')::numeric, 2),
          'finalTotal', round(nullif(coalesce(s.value->>'finalTotal', s.value->>'final_total'), '')::numeric, 2),
          'paidAmount', round(nullif(coalesce(s.value->>'paidAmount', s.value->>'paid_amount'), '')::numeric, 2),
          'balanceAmount', round(nullif(coalesce(s.value->>'balanceAmount', s.value->>'balance_amount'), '')::numeric, 2)
        )
        order by nullif(coalesce(s.value->>'orderId', s.value->>'order_id'), '')::uuid
      ),
      '[]'::jsonb
    ) as snapshot
    from jsonb_array_elements(p_expected_snapshot->'orders') as s(value)
  ),
  current_orders as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'orderId', o.id,
          'serviceId', o.service_id,
          'currentStage', o.current_stage,
          'status', o.status,
          'orderEditVersion', o.order_edit_version,
          'totalDressCount', o.total_dress_count,
          'baseSubtotal', round(coalesce(o.base_subtotal, 0)::numeric, 2),
          'expressChargeTotal', round(coalesce(o.express_charge_total, 0)::numeric, 2),
          'finalTotal', round(coalesce(o.final_total, 0)::numeric, 2),
          'paidAmount', round(coalesce(o.paid_amount, 0)::numeric, 2),
          'balanceAmount', round(coalesce(o.balance_amount, 0)::numeric, 2)
        )
        order by o.id
      ),
      '[]'::jsonb
    ) as snapshot
    from public.orders o
    where o.id = any(v_order_ids)
  )
  select expected_orders.snapshot is distinct from current_orders.snapshot
  into v_snapshot_mismatch
  from expected_orders, current_orders;
  if coalesce(v_snapshot_mismatch, true) then
    raise exception 'service order snapshot is stale or incomplete; refresh before saving'
      using errcode = '40001';
  end if;
  with expected_items as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'itemId', nullif(coalesce(s.value->>'itemId', s.value->>'item_id'), '')::uuid,
          'orderId', nullif(coalesce(s.value->>'orderId', s.value->>'order_id'), '')::uuid,
          'serviceId', nullif(coalesce(s.value->>'serviceId', s.value->>'service_id'), '')::uuid,
          'garmentItemId', nullif(coalesce(s.value->>'garmentItemId', s.value->>'garment_item_id'), '')::uuid,
          'itemName', coalesce(s.value->>'itemName', s.value->>'item_name', s.value->>'garmentName'),
          'quantity', nullif(s.value->>'quantity', '')::integer,
          'unitPrice', round(nullif(coalesce(s.value->>'unitPrice', s.value->>'unit_price'), '')::numeric, 2),
          'lineTotal', round(nullif(coalesce(s.value->>'lineTotal', s.value->>'line_total', s.value->>'amount'), '')::numeric, 2),
          'isCustomItem', coalesce((s.value->>'isCustomItem')::boolean, (s.value->>'is_custom_item')::boolean, false),
          'customNotes', coalesce(s.value->>'customNotes', s.value->>'custom_notes', s.value->>'notes'),
          'baseUnitPrice', round(nullif(coalesce(s.value->>'baseUnitPrice', s.value->>'base_unit_price'), '')::numeric, 2),
          'expressChargeUnit', round(nullif(coalesce(s.value->>'expressChargeUnit', s.value->>'express_charge_unit'), '')::numeric, 2),
          'expressChargeRate', round(nullif(coalesce(s.value->>'expressChargeRate', s.value->>'express_charge_rate'), '')::numeric, 4),
          'systemCalculatedUnitPrice', round(nullif(coalesce(s.value->>'systemCalculatedUnitPrice', s.value->>'system_calculated_unit_price'), '')::numeric, 2),
          'finalUnitPrice', round(nullif(coalesce(s.value->>'finalUnitPrice', s.value->>'final_unit_price'), '')::numeric, 2),
          'baseLineTotal', round(nullif(coalesce(s.value->>'baseLineTotal', s.value->>'base_line_total'), '')::numeric, 2),
          'expressChargeTotal', round(nullif(coalesce(s.value->>'expressChargeTotal', s.value->>'express_charge_total'), '')::numeric, 2),
          'finalLineTotal', round(nullif(coalesce(s.value->>'finalLineTotal', s.value->>'final_line_total'), '')::numeric, 2),
          'stainCount', nullif(coalesce(s.value->>'stainCount', s.value->>'stain_count'), '')::integer,
          'priceSource', coalesce(s.value->>'priceSource', s.value->>'price_source'),
          'priceOverrideReason', coalesce(s.value->>'priceOverrideReason', s.value->>'price_override_reason')
        )
        order by nullif(coalesce(s.value->>'itemId', s.value->>'item_id'), '')::uuid
      ),
      '[]'::jsonb
    ) as snapshot
    from jsonb_array_elements(p_expected_snapshot->'items') as s(value)
  ),
  current_items as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'itemId', oi.id,
          'orderId', oi.order_id,
          'serviceId', oi.service_id,
          'garmentItemId', oi.garment_item_id,
          'itemName', oi.item_name,
          'quantity', oi.quantity,
          'unitPrice', round(coalesce(oi.unit_price, 0)::numeric, 2),
          'lineTotal', round(coalesce(oi.line_total, 0)::numeric, 2),
          'isCustomItem', coalesce(oi.is_custom_item, false),
          'customNotes', oi.custom_notes,
          'baseUnitPrice', round(coalesce(oi.base_unit_price, oi.unit_price, 0)::numeric, 2),
          'expressChargeUnit', round(coalesce(oi.express_charge_unit, 0)::numeric, 2),
          'expressChargeRate', round(oi.express_charge_rate::numeric, 4),
          'systemCalculatedUnitPrice', round(coalesce(oi.system_calculated_unit_price, oi.final_unit_price, oi.unit_price, 0)::numeric, 2),
          'finalUnitPrice', round(coalesce(oi.final_unit_price, oi.unit_price, 0)::numeric, 2),
          'baseLineTotal', round(coalesce(oi.base_line_total, oi.line_total, 0)::numeric, 2),
          'expressChargeTotal', round(coalesce(oi.express_charge_total, 0)::numeric, 2),
          'finalLineTotal', round(coalesce(oi.final_line_total, oi.line_total, 0)::numeric, 2),
          'stainCount', coalesce(oi.stain_count, 0),
          'priceSource', oi.price_source,
          'priceOverrideReason', oi.price_override_reason
        )
        order by oi.id
      ),
      '[]'::jsonb
    ) as snapshot
    from public.order_items oi
    where oi.id = any(v_existing_item_ids)
  )
  select expected_items.snapshot is distinct from current_items.snapshot
  into v_snapshot_mismatch
  from expected_items, current_items;
  if coalesce(v_snapshot_mismatch, true) then
    raise exception 'order item snapshot is stale or incomplete; refresh before saving'
      using errcode = '40001';
  end if;
  if (
    select count(*)
    from (
      select nullif(payload->>'itemId', '')::uuid as item_id
      from jsonb_array_elements(p_items) as items(payload)
      where nullif(payload->>'itemId', '') is not null
    ) ids
  ) <> (
    select count(distinct item_id)
    from (
      select nullif(payload->>'itemId', '')::uuid as item_id
      from jsonb_array_elements(p_items) as items(payload)
      where nullif(payload->>'itemId', '') is not null
    ) ids
  ) then
    raise exception 'duplicate order item ids in payload'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from unnest(v_order_ids) as existing_order(order_id)
    left join (
      select
        nullif(coalesce(payload->>'orderId', payload->>'order_id'), '')::uuid as order_id,
        count(*) as item_count
      from jsonb_array_elements(p_items) as items(payload)
      group by nullif(coalesce(payload->>'orderId', payload->>'order_id'), '')::uuid
    ) requested on requested.order_id = existing_order.order_id
    where coalesce(requested.item_count, 0) = 0
  ) then
    raise exception 'each existing service order must retain at least one garment item'
      using errcode = '22023';
  end if;
  -- Phase 1 is strictly non-structural for ALL confirmed batches.
  -- Validate the complete item set before any UPDATE, including untagged orders.
  -- This prevents historical item deletion and accidental tag orphaning.
  if v_payload_len <> cardinality(v_existing_item_ids)
     or exists (
       select 1
       from jsonb_array_elements(p_items) as x(payload)
       where nullif(x.payload->>'itemId', '') is null
          or not (nullif(x.payload->>'itemId', '')::uuid = any(v_existing_item_ids))
     ) then
    raise exception 'Phase 1 only permits edits to existing garments; additions and removals are not supported'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as x(payload)
    join public.order_items oi
      on oi.id = nullif(x.payload->>'itemId', '')::uuid
    where oi.order_id is distinct from nullif(coalesce(x.payload->>'orderId', x.payload->>'order_id'), '')::uuid
       or oi.service_id is distinct from nullif(coalesce(x.payload->>'serviceId', x.payload->>'service_id'), '')::uuid
       or oi.garment_item_id is distinct from nullif(coalesce(x.payload->>'garmentItemId', x.payload->>'garment_item_id'), '')::uuid
       or coalesce(oi.is_custom_item, false) is distinct from coalesce(
            (x.payload->>'isCustomItem')::boolean,
            (x.payload->>'is_custom_item')::boolean,
            nullif(coalesce(x.payload->>'garmentItemId', x.payload->>'garment_item_id'), '') is null
          )
       or oi.quantity is distinct from nullif(x.payload->>'quantity', '')::integer
       or coalesce(oi.stain_count, 0) is distinct from coalesce(
            nullif(coalesce(x.payload->>'stainCount', x.payload->>'stain_count'), '')::integer, 0
          )
       or (coalesce(oi.is_custom_item, false) and
           oi.item_name is distinct from nullif(btrim(coalesce(
             x.payload->>'customItemName', x.payload->>'custom_item_name',
             x.payload->>'garmentName', x.payload->>'item_name', ''
           )), ''))
  ) then
    raise exception 'Phase 1 cannot change garment identity, service, quantity, name, or stain count'
      using errcode = '22023';
  end if;

  v_batch_delivery_type := coalesce(nullif(p_batch_details->>'deliveryType', ''), nullif(p_batch_details->>'delivery_type', ''), v_batch.delivery_type);
  if v_batch_delivery_type is distinct from v_batch.delivery_type then
  raise exception 'Phase 1 cannot change delivery type; existing handovers and delivery routing must be preserved'
    using errcode = '22023';
end if;
  v_batch_expected_delivery_at := coalesce(nullif(coalesce(p_batch_details->>'expectedDeliveryAt', p_batch_details->>'expected_delivery_at'), '')::timestamptz, v_batch.expected_delivery_at);
  v_batch_expected_delivery_time := coalesce(nullif(coalesce(p_batch_details->>'expectedDeliveryTime', p_batch_details->>'expected_delivery_time'), '')::time, v_batch.expected_delivery_time);
  v_batch_notes := coalesce(p_batch_details->>'notes', v_batch.notes);
  v_batch_is_express := coalesce((p_batch_details->>'isExpress')::boolean, (p_batch_details->>'is_express')::boolean, v_batch.is_express);
  if v_batch_is_express is distinct from v_batch.is_express then
    raise exception 'Phase 1 cannot change express/normal order classification'
      using errcode = '22023';
  end if;

  if v_batch_delivery_type not in ('customer_pickup', 'home_delivery') then
    raise exception 'invalid delivery type'
      using errcode = '22023';
  end if;
  -- Pre-validate ownership, service-order scope, prices, and payment safety
  -- before applying the complete-item replacement.
  for v_payload in
    select payload
    from jsonb_array_elements(p_items) as items(payload)
  loop
    v_item_id := nullif(v_payload->>'itemId', '')::uuid;
    v_order_id := nullif(coalesce(v_payload->>'orderId', v_payload->>'order_id'), '')::uuid;
    v_service_id := nullif(coalesce(v_payload->>'serviceId', v_payload->>'service_id'), '')::uuid;
    v_garment_item_id := nullif(coalesce(v_payload->>'garmentItemId', v_payload->>'garment_item_id'), '')::uuid;
    v_is_custom := coalesce((v_payload->>'isCustomItem')::boolean, (v_payload->>'is_custom_item')::boolean, v_garment_item_id is null);
    v_quantity := nullif(v_payload->>'quantity', '')::integer;
    v_stain_count := coalesce(nullif(coalesce(v_payload->>'stainCount', v_payload->>'stain_count'), '')::integer, 0);
    v_price_source := lower(nullif(coalesce(v_payload->>'priceSource', v_payload->>'price_source'), ''));
    v_base_unit_price := round(nullif(coalesce(v_payload->>'baseUnitPrice', v_payload->>'base_unit_price'), '')::numeric, 2);
    v_final_unit_price := round(nullif(coalesce(v_payload->>'finalUnitPrice', v_payload->>'final_unit_price', v_payload->>'unitPrice', v_payload->>'unit_price'), '')::numeric, 2);
    if v_order_id is null or v_service_id is null then
      raise exception 'each item requires orderId and serviceId'
        using errcode = '22023';
    end if;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'invalid item quantity'
        using errcode = '22023';
    end if;
    if v_stain_count < 0 then
      raise exception 'invalid stain count'
        using errcode = '22023';
    end if;
    if v_price_source not in ('catalogue', 'manual_override', 'custom') then
      raise exception 'invalid item price source'
        using errcode = '22023';
    end if;
    if v_base_unit_price is null or v_base_unit_price < 0
       or v_final_unit_price is null or v_final_unit_price < 0 then
      raise exception 'invalid item price'
        using errcode = '22023';
    end if;
    select o.*
    into v_order
    from public.orders o
    where o.id = v_order_id
      and o.order_batch_id = v_batch.id
    for update;
    if not found then
      raise exception 'payload references a service order outside the batch'
        using errcode = '42501';
    end if;
    if v_order.service_id is distinct from v_service_id then
      raise exception 'changing service order identity is not supported by this RPC'
        using errcode = 'P0001';
    end if;
    if v_item_id is not null then
      select oi.*
      into v_existing_item
      from public.order_items oi
      where oi.id = v_item_id
        and oi.order_id = v_order_id
      for update;
      if not found then
        raise exception 'payload references an item outside the selected service order'
          using errcode = '42501';
      end if;
    end if;
    if v_is_custom then
      if v_garment_item_id is not null then
        raise exception 'custom items cannot reference a garment catalogue id'
          using errcode = '22023';
      end if;
      if nullif(btrim(coalesce(v_payload->>'customItemName', v_payload->>'custom_item_name', v_payload->>'garmentName', v_payload->>'item_name', '')), '') is null then
        raise exception 'custom item name required'
          using errcode = '22023';
      end if;
      if v_price_source <> 'custom' then
        raise exception 'custom items must use custom price source'
          using errcode = '22023';
      end if;
    else
      if v_garment_item_id is null then
        raise exception 'catalogue garment id required'
          using errcode = '22023';
      end if;
      if not exists (
        select 1
        from public.garment_items gi
        where gi.id = v_garment_item_id
          and gi.is_active = true
      ) then
        raise exception 'active garment item not found'
          using errcode = 'P0001';
      end if;
      if v_price_source = 'custom' then
        raise exception 'catalogue garments cannot use custom price source'
          using errcode = '22023';
      end if;
      if v_item_id is not null
         and v_existing_item.garment_item_id is not distinct from v_garment_item_id
         and coalesce(v_existing_item.price_source, 'catalogue') = v_price_source then
        if v_base_unit_price is distinct from round(coalesce(v_existing_item.base_unit_price, v_existing_item.unit_price, 0)::numeric, 2)
           or v_final_unit_price is distinct from round(coalesce(v_existing_item.final_unit_price, v_existing_item.unit_price, 0)::numeric, 2) then
          if v_price_source <> 'manual_override' then
            raise exception 'price edits require manual_override price source'
              using errcode = '22023';
          end if;
        end if;
      else
        select round(sp.price::numeric, 2)
        into v_catalogue_price
        from public.service_prices sp
        where sp.branch_id = v_order.branch_id
          and sp.garment_item_id = v_garment_item_id
          and sp.service_id = v_order.service_id
          and sp.is_active = true
        limit 1;
        if not found then
          raise exception 'active branch price not configured'
            using errcode = 'P0001';
        end if;
        if v_base_unit_price is distinct from v_catalogue_price then
          raise exception 'catalogue base price does not match active branch price'
            using errcode = '22023';
        end if;
      end if;
      if v_price_source = 'manual_override'
         and nullif(btrim(coalesce(
           v_payload->>'priceOverrideReason',
           v_payload->>'price_override_reason',
           case when v_item_id is not null then v_existing_item.price_override_reason else null end,
           ''
         )), '') is null then
        raise exception 'price override reason required'
          using errcode = '22023';
      end if;
    end if;
    v_express_charge_unit := case
      when v_batch_is_express
        then round(v_base_unit_price * 0.50, 2)
      else 0
    end;
    v_system_unit_price := round(v_base_unit_price + v_express_charge_unit, 2);
    if v_price_source = 'catalogue'
       and v_final_unit_price is distinct from v_system_unit_price then
      raise exception 'catalogue final price does not match express pricing convention'
        using errcode = '22023';
    end if;
  end loop;
  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_unallocated_batch_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.order_id is null
    and p.is_voided = false
    and p.amount > 0;
  -- Batch-level unallocated payments are intentionally preserved as
  -- batch-level money only. They are included in v_batch_total_paid below,
  -- but never allocated into any service order paid_amount/balance_amount.
  with payload as (
    select
      nullif(coalesce(item->>'orderId', item->>'order_id'), '')::uuid as order_id,
      nullif(item->>'quantity', '')::integer as quantity,
      round(nullif(coalesce(item->>'baseUnitPrice', item->>'base_unit_price'), '')::numeric, 2) as base_unit_price,
      round(nullif(coalesce(item->>'finalUnitPrice', item->>'final_unit_price', item->>'unitPrice', item->>'unit_price'), '')::numeric, 2) as final_unit_price
    from jsonb_array_elements(p_items) as source(item)
  ),
  requested_order_totals as (
    select
      p.order_id,
      coalesce(sum(p.quantity), 0)::integer as total_pieces,
      coalesce(sum(round(p.base_unit_price * p.quantity, 2)), 0)::numeric(12, 2) as base_subtotal,
      coalesce(sum(round((case when v_batch_is_express then round(p.base_unit_price * 0.50, 2) else 0 end) * p.quantity, 2)), 0)::numeric(12, 2) as express_charge_total,
      coalesce(sum(round(p.final_unit_price * p.quantity, 2)), 0)::numeric(12, 2) as final_total
    from payload p
    group by p.order_id
  ),
  service_payments as (
    select
      o.id as order_id,
      greatest(
        coalesce(o.paid_amount, 0),
        coalesce(sum(p.amount) filter (where p.order_id = o.id and p.is_voided = false), 0)
      )::numeric(12, 2) as paid_amount
    from public.orders o
    left join public.payments p on p.order_batch_id = v_batch.id
    where o.order_batch_id = v_batch.id
      and coalesce(o.status, '') <> 'cancelled'
      and coalesce(o.current_stage, '') <> 'cancelled'
    group by o.id
  )
  select exists (
    select 1
    from requested_order_totals rot
    join service_payments sp on sp.order_id = rot.order_id
    where rot.final_total < sp.paid_amount
  )
  into v_has_invalid_service_payment;
  if v_has_invalid_service_payment then
    raise exception 'edited service order total cannot be lower than allocated service payments'
      using errcode = '22023';
  end if;
  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_batch_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;
  with payload as (
    select
      nullif(item->>'quantity', '')::integer as quantity,
      round(nullif(coalesce(item->>'finalUnitPrice', item->>'final_unit_price', item->>'unitPrice', item->>'unit_price'), '')::numeric, 2) as final_unit_price
    from jsonb_array_elements(p_items) as source(item)
  )
  select coalesce(sum(round(final_unit_price * quantity, 2)), 0)::numeric(12, 2)
  into v_batch_grand_total
  from payload;
  if v_batch_grand_total < v_batch_total_paid then
    raise exception 'edited batch total cannot be lower than total nonvoided payments'
      using errcode = '22023';
  end if;
  update public.order_batches ob
  set
    delivery_type = v_batch_delivery_type,
    expected_delivery_at = v_batch_expected_delivery_at,
    expected_delivery_time = v_batch_expected_delivery_time,
    is_express = v_batch_is_express,
    notes = v_batch_notes,
    updated_at = now()
  where ob.id = v_batch.id
  returning * into v_batch;
  for v_payload in
    select payload
    from jsonb_array_elements(p_items) as items(payload)
  loop
    v_item_id := nullif(v_payload->>'itemId', '')::uuid;
    v_order_id := nullif(coalesce(v_payload->>'orderId', v_payload->>'order_id'), '')::uuid;
    v_service_id := nullif(coalesce(v_payload->>'serviceId', v_payload->>'service_id'), '')::uuid;
    v_garment_item_id := nullif(coalesce(v_payload->>'garmentItemId', v_payload->>'garment_item_id'), '')::uuid;
    v_is_custom := coalesce((v_payload->>'isCustomItem')::boolean, (v_payload->>'is_custom_item')::boolean, v_garment_item_id is null);
    v_item_name := nullif(btrim(coalesce(v_payload->>'garmentName', v_payload->>'item_name', v_payload->>'customItemName', v_payload->>'custom_item_name', '')), '');
    v_custom_name := nullif(btrim(coalesce(v_payload->>'customItemName', v_payload->>'custom_item_name', v_item_name, '')), '');
    v_notes := nullif(btrim(coalesce(v_payload->>'notes', v_payload->>'custom_notes', '')), '');
    v_quantity := nullif(v_payload->>'quantity', '')::integer;
    v_stain_count := coalesce(nullif(coalesce(v_payload->>'stainCount', v_payload->>'stain_count'), '')::integer, 0);
    v_price_source := lower(nullif(coalesce(v_payload->>'priceSource', v_payload->>'price_source'), ''));
    v_base_unit_price := round(nullif(coalesce(v_payload->>'baseUnitPrice', v_payload->>'base_unit_price'), '')::numeric, 2);
    v_final_unit_price := round(nullif(coalesce(v_payload->>'finalUnitPrice', v_payload->>'final_unit_price', v_payload->>'unitPrice', v_payload->>'unit_price'), '')::numeric, 2);
    v_price_override_reason := nullif(btrim(coalesce(v_payload->>'priceOverrideReason', v_payload->>'price_override_reason', '')), '');
    select o.*
    into v_order
    from public.orders o
    where o.id = v_order_id
      and o.order_batch_id = v_batch.id
    for update;
    select coalesce(
      v_order.service_name_snapshot,
      (
        select s.service_name
        from public.services s
        where s.id = v_service_id
        limit 1
      ),
      v_payload->>'serviceName',
      v_payload->>'service_name',
      'Service'
    )
    into v_service_name;
    if v_is_custom then
      v_garment_name := v_custom_name;
    else
      select coalesce(gi.item_name, v_item_name)
      into v_garment_name
      from public.garment_items gi
      where gi.id = v_garment_item_id;
    end if;
    v_express_charge_unit := case
      when v_batch.is_express then round(v_base_unit_price * 0.50, 2)
      else 0
    end;
    v_express_charge_rate := case
      when v_batch.is_express then 0.50
      else null
    end;
    v_system_unit_price := round(v_base_unit_price + v_express_charge_unit, 2);
    v_base_line_total := round(v_base_unit_price * v_quantity, 2);
    v_express_line_total := round(v_express_charge_unit * v_quantity, 2);
    v_final_line_total := round(v_final_unit_price * v_quantity, 2);
    if v_item_id is null then
      raise exception 'Phase 1 cannot insert new garment items'
        using errcode = '22023';
    else
      update public.order_items oi
      set
        order_id = v_order_id,
        garment_item_id = case when v_is_custom then null else v_garment_item_id end,
        service_id = v_service_id,
        item_name = oi.item_name,
        service_name = oi.service_name,
        quantity = oi.quantity,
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
        express_charge_total = v_express_line_total,
        final_line_total = v_final_line_total,
        stain_count = v_stain_count,
        price_source = v_price_source,
        price_override_reason = case when v_price_source = 'manual_override' then coalesce(v_price_override_reason, oi.price_override_reason) else null end,
        price_edited_by = case when v_price_source = 'manual_override' then coalesce(oi.price_edited_by, v_employee.id) else null end,
        price_edited_at = case when v_price_source = 'manual_override' then coalesce(oi.price_edited_at, now()) else null end
      where oi.id = v_item_id;
    end if;
    v_seen_item_ids := array_append(v_seen_item_ids, v_item_id);
  end loop;
  -- Defense in depth: no hard deletes in Phase 1.
  if cardinality(v_seen_item_ids) <> cardinality(v_existing_item_ids)
     or exists (
       select 1 from unnest(v_existing_item_ids) as x(id)
       where not (x.id = any(v_seen_item_ids))
     ) then
    raise exception 'Phase 1 cannot remove existing garment items'
      using errcode = '22023';
  end if;
  with order_totals as (
    select
      o.id as order_id,
      coalesce(sum(oi.quantity), 0)::integer as total_pieces,
      coalesce(sum(oi.base_line_total), 0)::numeric(12, 2) as base_subtotal,
      coalesce(sum(oi.express_charge_total), 0)::numeric(12, 2) as express_charge_total,
      coalesce(sum(oi.final_line_total), 0)::numeric(12, 2) as final_total
    from public.orders o
    left join public.order_items oi on oi.order_id = o.id
    where o.order_batch_id = v_batch.id
      and o.id = any(v_order_ids)
    group by o.id
  ),
  service_payments as (
    select
      o.id as order_id,
      greatest(
        coalesce(o.paid_amount, 0),
        coalesce(sum(p.amount) filter (where p.order_id = o.id and p.is_voided = false), 0)
      )::numeric(12, 2) as paid_amount
    from public.orders o
    left join public.payments p on p.order_batch_id = v_batch.id
    where o.order_batch_id = v_batch.id
      and o.id = any(v_order_ids)
    group by o.id
  ),
  updated_orders as (
    update public.orders o
    set
      delivery_type = v_batch.delivery_type,
      expected_delivery_at = v_batch.expected_delivery_at,
      expected_delivery_time = v_batch.expected_delivery_time,
      notes = v_batch.notes,
      is_express = v_batch.is_express,
      total_dress_count = ot.total_pieces,
      base_subtotal = ot.base_subtotal,
      express_charge_total = ot.express_charge_total,
      final_total = ot.final_total,
      subtotal = ot.base_subtotal,
      total_amount = ot.final_total,
      paid_amount = sp.paid_amount,
      balance_amount = greatest(ot.final_total - sp.paid_amount, 0),
      edited_at = now(),
      last_edited_by = v_employee.id,
      order_edit_version = o.order_edit_version + 1,
      updated_at = now()
    from order_totals ot
    join service_payments sp on sp.order_id = ot.order_id
    where o.id = ot.order_id
    returning o.id
  )
  select coalesce(array_agg(id order by id), array[]::uuid[])
  into v_updated_order_ids
  from updated_orders;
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
  where o.order_batch_id = v_batch.id
    and o.id = any(v_order_ids);
  if v_batch_grand_total < v_batch_total_paid then
    raise exception 'edited batch total cannot be lower than total nonvoided payments'
      using errcode = '22023';
  end if;
  v_batch_balance := greatest(v_batch_grand_total - v_batch_total_paid, 0)::numeric(12, 2);
  v_batch_payment_status := case
    when v_batch_total_paid = 0 then 'unpaid'
    when v_batch_balance = 0 then 'paid'
    else 'partially_paid'
  end;
  update public.order_batches ob
  set
    total_pieces = v_batch_total_pieces,
    base_subtotal = v_batch_base_subtotal,
    express_charge_total = v_batch_express_charge_total,
    grand_total = v_batch_grand_total,
    total_paid = v_batch_total_paid,
    balance_amount = v_batch_balance,
    payment_status = v_batch_payment_status,
    updated_at = now()
  where ob.id = v_batch.id
  returning ob.updated_at into v_batch.updated_at;
  return query
  select
    v_batch.id,
    v_batch.updated_at,
    v_batch_total_pieces,
    v_batch_base_subtotal,
    v_batch_express_charge_total,
    v_batch_grand_total,
    v_batch_total_paid,
    v_batch_balance,
    v_batch_payment_status,
    v_updated_order_ids;
end;
$function$;
comment on function public.operations_update_confirmed_order_batch(
  uuid,
  jsonb,
  jsonb,
  jsonb
) is
  'Operations Manager Phase 1 non-structural confirmed-order corrections. Supports processing and ready stages with existing tags and handovers preserved; rejects garment structure changes, delivered/cancelled/locked orders, and unsafe payment totals.';
revoke all on function public.operations_update_confirmed_order_batch(
  uuid,
  jsonb,
  jsonb,
  jsonb
) from public;
revoke all on function public.operations_update_confirmed_order_batch(
  uuid,
  jsonb,
  jsonb,
  jsonb
) from anon;
grant execute on function public.operations_update_confirmed_order_batch(
  uuid,
  jsonb,
  jsonb,
  jsonb
) to authenticated;
commit;
