-- =========================================================
-- MIC Laundry Management System
-- Operations Manager confirmed-order structural edit RPC.
--
-- Phase 2 safe vertical slice:
-- - Allows Operations Manager / Owner / Admin to structurally edit confirmed
--   batches only while every active service order is still at received stage.
-- - Supports existing item updates, new items, item removal, and new service
--   orders with established branch/service order numbering.
-- - Soft-cancels removed service orders only when they have no linked payments.
-- - Blocks tagged, bag-tagged, transferred/handed-over, delivered, cancelled,
--   locked, ready, or materially processed batches.
-- - Preserves payments and never redistributes unallocated batch payments.
-- =========================================================

begin;

create or replace function public.operations_update_confirmed_order_batch_structural(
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
  v_initial_stage_id uuid;
  v_initial_stage_code text := 'received';
  v_existing_item_ids uuid[];
  v_existing_order_ids uuid[];
  v_payload_len integer;
  v_snapshot_mismatch boolean;
  v_batch_total_paid numeric(12, 2);
  v_batch_total_pieces integer;
  v_batch_base_subtotal numeric(12, 2);
  v_batch_express_charge_total numeric(12, 2);
  v_batch_grand_total numeric(12, 2);
  v_batch_balance numeric(12, 2);
  v_batch_payment_status text;
  v_updated_order_ids uuid[];
begin
  if p_batch_id is null then
    raise exception 'batch id required' using errcode = '22023';
  end if;
  if p_expected_snapshot is null or jsonb_typeof(p_expected_snapshot) <> 'object' then
    raise exception 'expected snapshot required' using errcode = '22023';
  end if;
  if p_batch_details is null or jsonb_typeof(p_batch_details) <> 'object' then
    raise exception 'batch details required' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'complete garment item list required' using errcode = '22023';
  end if;

  v_payload_len := jsonb_array_length(p_items);
  if v_payload_len <= 0 then
    raise exception 'confirmed order must contain at least one garment item' using errcode = '22023';
  end if;

  v_auth_user_id := auth.uid();
  if v_auth_user_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
  limit 1;

  if not found then
    raise exception 'employee profile not found' using errcode = 'P0001';
  end if;
  if not v_employee.is_active then
    raise exception 'inactive employee' using errcode = 'P0001';
  end if;
  if v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'unauthorized role' using errcode = '42501';
  end if;
  if v_employee.branch_id is null then
    raise exception 'employee branch missing' using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from public.branches b
    where b.id = v_employee.branch_id
      and b.is_active = true
  ) then
    raise exception 'employee branch inactive' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_batch_id
  for update;

  if not found then
    raise exception 'order batch not found' using errcode = 'P0001';
  end if;
  if v_batch.cancelled_at is not null
     or v_batch.status <> 'confirmed'
     or v_batch.confirmed_at is null then
    raise exception 'only confirmed, active batches can be edited' using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from public.branches b
    where b.id = v_batch.branch_id
      and b.is_active = true
  ) then
    raise exception 'batch branch inactive' using errcode = 'P0001';
  end if;

  v_batch_updated_at := nullif(coalesce(
    p_expected_snapshot->>'batchUpdatedAt',
    p_expected_snapshot->>'batch_updated_at',
    p_expected_snapshot->>'updatedAt',
    p_expected_snapshot->>'updated_at'
  ), '')::timestamptz;
  if v_batch_updated_at is null then
    raise exception 'expected batch updated_at snapshot required' using errcode = '22023';
  end if;
  if v_batch.updated_at is distinct from v_batch_updated_at then
    raise exception 'order batch has changed; refresh before saving' using errcode = '40001';
  end if;

  select coalesce(array_agg(o.id order by o.created_at, o.id), array[]::uuid[])
  into v_existing_order_ids
  from public.orders o
  where o.order_batch_id = v_batch.id
    and coalesce(o.status, '') <> 'cancelled'
    and coalesce(o.current_stage, '') <> 'cancelled';

  if cardinality(v_existing_order_ids) = 0 then
    raise exception 'order batch has no editable service orders' using errcode = 'P0001';
  end if;

  if cardinality(v_existing_order_ids) > 1
     and exists (
       select 1
       from public.payments p
       where p.order_batch_id = v_batch.id
         and p.order_id is null
         and p.is_voided = false
     ) then
    raise exception 'structural edits are blocked for multi-service batches with unallocated payments'
      using errcode = '22023';
  end if;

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

  if exists (
    select 1
    from public.garment_piece_tags gpt
    where gpt.order_batch_id = v_batch.id
      and gpt.voided_at is null
      and coalesce(gpt.tag_status, 'active') = 'active'
  ) then
    raise exception 'tagged garment records cannot be structurally edited' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from public.order_bag_tags obt
    where obt.order_batch_id = v_batch.id
      and coalesce(obt.tag_status, 'active') = 'active'
  ) then
    raise exception 'bag-tagged order batches cannot be structurally edited' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from public.order_handovers oh
    where oh.order_id = any(v_existing_order_ids)
      and coalesce(oh.transfer_status, 'recorded') not in ('cancelled')
  ) then
    raise exception 'transferred or handed-over order batches cannot be structurally edited' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from public.staff_assignments sa
    where sa.order_id = any(v_existing_order_ids)
      and sa.assignment_status = 'active'
  ) then
    raise exception 'staff-assigned service orders cannot be structurally edited' using errcode = 'P0001';
  end if;

  select os.id, os.code
  into v_initial_stage_id, v_initial_stage_code
  from public.operation_stages os
  where os.is_active = true
  order by case when os.code = 'received' then 0 else 1 end, os.display_order nulls last
  limit 1;

  if not found then
    raise exception 'initial operation stage not configured' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(oi.id order by oi.created_at, oi.id), array[]::uuid[])
  into v_existing_item_ids
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.order_batch_id = v_batch.id
    and o.id = any(v_existing_order_ids);

  if jsonb_typeof(p_expected_snapshot->'orders') <> 'array'
     or jsonb_typeof(p_expected_snapshot->'items') <> 'array' then
    raise exception 'expected snapshot must include complete orders and items arrays' using errcode = '22023';
  end if;

  -- Stale snapshot check for existing orders and existing items.
  with expected_orders as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'orderId', nullif(coalesce(s.value->>'orderId', s.value->>'order_id'), '')::uuid,
      'serviceId', nullif(coalesce(s.value->>'serviceId', s.value->>'service_id'), '')::uuid,
      'currentStage', coalesce(s.value->>'currentStage', s.value->>'current_stage'),
      'status', s.value->>'status',
      'orderEditVersion', nullif(coalesce(s.value->>'orderEditVersion', s.value->>'order_edit_version'), '')::integer,
      'totalDressCount', nullif(coalesce(s.value->>'totalDressCount', s.value->>'total_dress_count'), '')::integer,
      'finalTotal', round(nullif(coalesce(s.value->>'finalTotal', s.value->>'final_total'), '')::numeric, 2),
      'paidAmount', round(nullif(coalesce(s.value->>'paidAmount', s.value->>'paid_amount'), '')::numeric, 2),
      'balanceAmount', round(nullif(coalesce(s.value->>'balanceAmount', s.value->>'balance_amount'), '')::numeric, 2)
    ) order by nullif(coalesce(s.value->>'orderId', s.value->>'order_id'), '')::uuid), '[]'::jsonb) as snapshot
    from jsonb_array_elements(p_expected_snapshot->'orders') as s(value)
  ),
  current_orders as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'orderId', o.id,
      'serviceId', o.service_id,
      'currentStage', o.current_stage,
      'status', o.status,
      'orderEditVersion', o.order_edit_version,
      'totalDressCount', o.total_dress_count,
      'finalTotal', round(coalesce(o.final_total, 0)::numeric, 2),
      'paidAmount', round(coalesce(o.paid_amount, 0)::numeric, 2),
      'balanceAmount', round(coalesce(o.balance_amount, 0)::numeric, 2)
    ) order by o.id), '[]'::jsonb) as snapshot
    from public.orders o
    where o.id = any(v_existing_order_ids)
  )
  select expected_orders.snapshot is distinct from current_orders.snapshot
  into v_snapshot_mismatch
  from expected_orders, current_orders;

  if coalesce(v_snapshot_mismatch, true) then
    raise exception 'service order snapshot is stale or incomplete; refresh before saving' using errcode = '40001';
  end if;

  with expected_items as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'itemId', nullif(coalesce(s.value->>'itemId', s.value->>'item_id'), '')::uuid,
      'orderId', nullif(coalesce(s.value->>'orderId', s.value->>'order_id'), '')::uuid,
      'serviceId', nullif(coalesce(s.value->>'serviceId', s.value->>'service_id'), '')::uuid,
      'garmentItemId', nullif(coalesce(s.value->>'garmentItemId', s.value->>'garment_item_id'), '')::uuid,
      'itemName', coalesce(s.value->>'itemName', s.value->>'item_name', s.value->>'garmentName'),
      'quantity', nullif(s.value->>'quantity', '')::integer,
      'finalUnitPrice', round(nullif(coalesce(s.value->>'finalUnitPrice', s.value->>'final_unit_price', s.value->>'unitPrice', s.value->>'unit_price'), '')::numeric, 2),
      'stainCount', nullif(coalesce(s.value->>'stainCount', s.value->>'stain_count'), '')::integer,
      'priceSource', coalesce(s.value->>'priceSource', s.value->>'price_source')
    ) order by nullif(coalesce(s.value->>'itemId', s.value->>'item_id'), '')::uuid), '[]'::jsonb) as snapshot
    from jsonb_array_elements(p_expected_snapshot->'items') as s(value)
  ),
  current_items as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'itemId', oi.id,
      'orderId', oi.order_id,
      'serviceId', oi.service_id,
      'garmentItemId', oi.garment_item_id,
      'itemName', oi.item_name,
      'quantity', oi.quantity,
      'finalUnitPrice', round(coalesce(oi.final_unit_price, oi.unit_price, 0)::numeric, 2),
      'stainCount', coalesce(oi.stain_count, 0),
      'priceSource', oi.price_source
    ) order by oi.id), '[]'::jsonb) as snapshot
    from public.order_items oi
    where oi.id = any(v_existing_item_ids)
  )
  select expected_items.snapshot is distinct from current_items.snapshot
  into v_snapshot_mismatch
  from expected_items, current_items;

  if coalesce(v_snapshot_mismatch, true) then
    raise exception 'order item snapshot is stale or incomplete; refresh before saving' using errcode = '40001';
  end if;

  v_batch_delivery_type := coalesce(nullif(p_batch_details->>'deliveryType', ''), nullif(p_batch_details->>'delivery_type', ''), v_batch.delivery_type);
  v_batch_expected_delivery_at := coalesce(nullif(coalesce(p_batch_details->>'expectedDeliveryAt', p_batch_details->>'expected_delivery_at'), '')::timestamptz, v_batch.expected_delivery_at);
  v_batch_expected_delivery_time := coalesce(nullif(coalesce(p_batch_details->>'expectedDeliveryTime', p_batch_details->>'expected_delivery_time'), '')::time, v_batch.expected_delivery_time);
  v_batch_notes := coalesce(p_batch_details->>'notes', v_batch.notes);
  v_batch_is_express := coalesce((p_batch_details->>'isExpress')::boolean, (p_batch_details->>'is_express')::boolean, v_batch.is_express);

  if v_batch_delivery_type not in ('customer_pickup', 'home_delivery') then
    raise exception 'invalid delivery type' using errcode = '22023';
  end if;

  create temp table _om_edit_items (
    item_id uuid,
    order_id uuid,
    service_id uuid not null,
    garment_item_id uuid,
    is_custom boolean not null,
    item_name text not null,
    quantity integer not null,
    notes text,
    stain_count integer not null default 0,
    price_source text not null,
    base_unit_price numeric(12, 2) not null,
    final_unit_price numeric(12, 2) not null,
    price_override_reason text
  ) on commit drop;

  insert into _om_edit_items (
    item_id,
    order_id,
    service_id,
    garment_item_id,
    is_custom,
    item_name,
    quantity,
    notes,
    stain_count,
    price_source,
    base_unit_price,
    final_unit_price,
    price_override_reason
  )
  select
    nullif(coalesce(x.payload->>'itemId', x.payload->>'item_id'), '')::uuid,
    nullif(coalesce(x.payload->>'orderId', x.payload->>'order_id'), '')::uuid,
    nullif(coalesce(x.payload->>'serviceId', x.payload->>'service_id'), '')::uuid,
    nullif(coalesce(x.payload->>'garmentItemId', x.payload->>'garment_item_id'), '')::uuid,
    coalesce((x.payload->>'isCustomItem')::boolean, (x.payload->>'is_custom_item')::boolean, nullif(coalesce(x.payload->>'garmentItemId', x.payload->>'garment_item_id'), '') is null),
    nullif(btrim(coalesce(x.payload->>'garmentName', x.payload->>'itemName', x.payload->>'item_name', x.payload->>'customItemName', x.payload->>'custom_item_name', '')), ''),
    nullif(x.payload->>'quantity', '')::integer,
    nullif(btrim(coalesce(x.payload->>'notes', x.payload->>'custom_notes', '')), ''),
    coalesce(nullif(coalesce(x.payload->>'stainCount', x.payload->>'stain_count'), '')::integer, 0),
    lower(coalesce(nullif(coalesce(x.payload->>'priceSource', x.payload->>'price_source'), ''), case when nullif(coalesce(x.payload->>'garmentItemId', x.payload->>'garment_item_id'), '') is null then 'custom' else 'catalogue' end)),
    round(nullif(coalesce(x.payload->>'baseUnitPrice', x.payload->>'base_unit_price', x.payload->>'unitPrice', x.payload->>'unit_price'), '')::numeric, 2),
    round(nullif(coalesce(x.payload->>'finalUnitPrice', x.payload->>'final_unit_price', x.payload->>'unitPrice', x.payload->>'unit_price'), '')::numeric, 2),
    nullif(btrim(coalesce(x.payload->>'priceOverrideReason', x.payload->>'price_override_reason', '')), '')
  from jsonb_array_elements(p_items) as x(payload);

  if exists (
    select 1
    from _om_edit_items
    where service_id is null
       or item_name is null
       or quantity <= 0
       or stain_count < 0
       or base_unit_price < 0
       or final_unit_price < 0
       or price_source not in ('catalogue', 'manual_override', 'custom')
       or (is_custom and garment_item_id is not null)
       or (not is_custom and garment_item_id is null)
       or (is_custom and price_source <> 'custom')
       or (not is_custom and price_source = 'custom')
  ) then
    raise exception 'invalid item payload' using errcode = '22023';
  end if;

  if exists (
    select 1
    from _om_edit_items item
    left join public.services s on s.id = item.service_id and s.is_active = true
    where s.id is null
  ) then
    raise exception 'active service not found' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from _om_edit_items item
    left join public.garment_items gi on gi.id = item.garment_item_id and gi.is_active = true
    where not item.is_custom
      and gi.id is null
  ) then
    raise exception 'active garment item not found' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from _om_edit_items item
    join public.order_items oi on oi.id = item.item_id
    join public.orders o on o.id = oi.order_id
    where o.order_batch_id is distinct from v_batch.id
  ) then
    raise exception 'payload references an item outside the selected batch' using errcode = '42501';
  end if;

  if exists (
    select 1
    from _om_edit_items item
    where item.order_id is not null
      and not exists (
        select 1 from public.orders o
        where o.id = item.order_id
          and o.order_batch_id = v_batch.id
      )
  ) then
    raise exception 'payload references a service order outside the batch' using errcode = '42501';
  end if;

  if exists (
    select 1
    from _om_edit_items item
    join public.orders o on o.id = item.order_id
    where item.order_id is not null
      and o.service_id is distinct from item.service_id
  ) then
    raise exception 'payload service does not match target service order' using errcode = '22023';
  end if;

  -- Existing item ids cannot be duplicated in the request.
  if (
    select count(*) from _om_edit_items where item_id is not null
  ) <> (
    select count(distinct item_id) from _om_edit_items where item_id is not null
  ) then
    raise exception 'duplicate order item ids in payload' using errcode = '22023';
  end if;

  -- Existing service orders with linked payments cannot be removed.
  if exists (
    select 1
    from public.orders o
    where o.id = any(v_existing_order_ids)
      and not exists (select 1 from _om_edit_items item where item.order_id = o.id)
      and (
        coalesce(o.paid_amount, 0) > 0
        or exists (
          select 1 from public.payments p
          where p.order_id = o.id
            and p.is_voided = false
        )
      )
  ) then
    raise exception 'service orders with allocated payments cannot be removed' using errcode = '22023';
  end if;

  -- Every requested service must have exactly one target order. Reuse existing
  -- service orders and create missing ones with the established numbering
  -- function.
  create temp table _om_edit_service_orders (
    service_id uuid primary key,
    order_id uuid not null
  ) on commit drop;

  insert into _om_edit_service_orders(service_id, order_id)
  select distinct o.service_id, o.id
  from public.orders o
  where o.order_batch_id = v_batch.id
    and o.id = any(v_existing_order_ids)
    and o.service_id in (select distinct service_id from _om_edit_items);

  with new_services as (
    select distinct item.service_id
    from _om_edit_items item
    where not exists (
      select 1 from _om_edit_service_orders existing
      where existing.service_id = item.service_id
    )
  ),
  numbered_services as (
    select
      new_services.service_id,
      s.service_code,
      s.service_name,
      public.next_branch_service_order_number(v_batch.branch_id, new_services.service_id) as order_number
    from new_services
    join public.services s on s.id = new_services.service_id and s.is_active = true
  ),
  inserted_orders as (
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
    select
      numbered.order_number,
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
      'confirmed',
      v_batch_delivery_type,
      v_batch_expected_delivery_at,
      v_batch_expected_delivery_time,
      v_batch.source_type,
      0,
      v_batch_notes,
      v_batch.id,
      numbered.service_id,
      numbered.service_code,
      numbered.service_name,
      nullif(substring(numbered.order_number from '([0-9]+)$'), '')::bigint,
      v_batch_is_express,
      0,
      0,
      0,
      coalesce(v_batch.confirmed_at, now()),
      null
    from numbered_services numbered
    returning id, service_id
  )
  insert into _om_edit_service_orders(service_id, order_id)
  select inserted_orders.service_id, inserted_orders.id
  from inserted_orders;

  update _om_edit_items item
  set order_id = svc.order_id
  from _om_edit_service_orders svc
  where item.service_id = svc.service_id
    and item.order_id is null;

  insert into public.order_stage_history(order_id, stage_id, started_at, notes, created_by)
  select svc.order_id, v_initial_stage_id, now(), 'Operations Manager added service order', v_employee.id
  from _om_edit_service_orders svc
  where not exists (
    select 1 from public.order_stage_history osh
    where osh.order_id = svc.order_id
  );

  -- Validate catalogue prices after target orders are known.
  if exists (
    select 1
    from _om_edit_items item
    join public.orders o on o.id = item.order_id
    left join public.service_prices sp
      on sp.branch_id = o.branch_id
     and sp.service_id = o.service_id
     and sp.garment_item_id = item.garment_item_id
     and sp.is_active = true
    where not item.is_custom
      and item.price_source = 'catalogue'
      and round(coalesce(sp.price, -1)::numeric, 2) is distinct from item.base_unit_price
  ) then
    raise exception 'catalogue base price does not match active branch price' using errcode = '22023';
  end if;

  if exists (
    select 1 from _om_edit_items
    where price_source = 'manual_override'
      and price_override_reason is null
  ) then
    raise exception 'price override reason required' using errcode = '22023';
  end if;

  -- Payment safety checks before writes.
  with requested_order_totals as (
    select
      item.order_id,
      coalesce(sum(round(item.final_unit_price * item.quantity, 2)), 0)::numeric(12, 2) as final_total
    from _om_edit_items item
    group by item.order_id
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
    group by o.id
  )
  select exists (
    select 1
    from requested_order_totals rot
    join service_payments sp on sp.order_id = rot.order_id
    where rot.final_total < sp.paid_amount
  )
  into v_snapshot_mismatch;

  if coalesce(v_snapshot_mismatch, false) then
    raise exception 'edited service order total cannot be lower than allocated service payments' using errcode = '22023';
  end if;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_batch_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  select coalesce(sum(round(item.final_unit_price * item.quantity, 2)), 0)::numeric(12, 2)
  into v_batch_grand_total
  from _om_edit_items item;

  if v_batch_grand_total < v_batch_total_paid then
    raise exception 'edited batch total cannot be lower than total nonvoided payments' using errcode = '22023';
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

  -- Remove omitted existing items only after all validation succeeds.
  delete from public.order_items oi
  using public.orders o
  where oi.order_id = o.id
    and o.order_batch_id = v_batch.id
    and oi.id = any(v_existing_item_ids)
    and not exists (
      select 1 from _om_edit_items item where item.item_id = oi.id
    );

  -- Upsert requested items.
  insert into public.order_items (
    id,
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
  select
    coalesce(item.item_id, gen_random_uuid()),
    item.order_id,
    case when item.is_custom then null else item.garment_item_id end,
    item.service_id,
    item.item_name,
    s.service_name,
    item.quantity,
    item.final_unit_price,
    round(item.final_unit_price * item.quantity, 2),
    item.is_custom,
    item.notes,
    item.base_unit_price,
    case when v_batch.is_express then round(item.base_unit_price * 0.50, 2) else 0 end,
    case when v_batch.is_express then 0.50 else null end,
    round(item.base_unit_price + case when v_batch.is_express then round(item.base_unit_price * 0.50, 2) else 0 end, 2),
    item.final_unit_price,
    round(item.base_unit_price * item.quantity, 2),
    round((case when v_batch.is_express then round(item.base_unit_price * 0.50, 2) else 0 end) * item.quantity, 2),
    round(item.final_unit_price * item.quantity, 2),
    item.stain_count,
    item.price_source,
    case when item.price_source = 'manual_override' then item.price_override_reason else null end,
    case when item.price_source = 'manual_override' then v_employee.id else null end,
    case when item.price_source = 'manual_override' then now() else null end
  from _om_edit_items item
  join public.services s on s.id = item.service_id
  on conflict (id) do update
  set
    order_id = excluded.order_id,
    garment_item_id = excluded.garment_item_id,
    service_id = excluded.service_id,
    item_name = excluded.item_name,
    service_name = excluded.service_name,
    quantity = excluded.quantity,
    unit_price = excluded.unit_price,
    line_total = excluded.line_total,
    is_custom_item = excluded.is_custom_item,
    custom_notes = excluded.custom_notes,
    base_unit_price = excluded.base_unit_price,
    express_charge_unit = excluded.express_charge_unit,
    express_charge_rate = excluded.express_charge_rate,
    system_calculated_unit_price = excluded.system_calculated_unit_price,
    final_unit_price = excluded.final_unit_price,
    base_line_total = excluded.base_line_total,
    express_charge_total = excluded.express_charge_total,
    final_line_total = excluded.final_line_total,
    stain_count = excluded.stain_count,
    price_source = excluded.price_source,
    price_override_reason = excluded.price_override_reason,
    price_edited_by = excluded.price_edited_by,
    price_edited_at = excluded.price_edited_at;

  -- Soft-cancel service orders removed from the payload. This preserves ids,
  -- order numbers, stage history, and audit trail while removing them from
  -- active operational views.
  update public.orders o
  set
    status = 'cancelled',
    current_stage = 'cancelled',
    cancelled_at = now(),
    total_dress_count = 0,
    subtotal = 0,
    total_amount = 0,
    base_subtotal = 0,
    express_charge_total = 0,
    final_total = 0,
    balance_amount = 0,
    edited_at = now(),
    last_edited_by = v_employee.id,
    order_edit_version = o.order_edit_version + 1,
    updated_at = now()
  where o.id = any(v_existing_order_ids)
    and not exists (
      select 1 from _om_edit_items item where item.order_id = o.id
    );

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
      and coalesce(o.status, '') <> 'cancelled'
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
      and coalesce(o.status, '') <> 'cancelled'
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
    and coalesce(o.status, '') <> 'cancelled';

  if v_batch_total_pieces <= 0 then
    raise exception 'confirmed order must retain at least one garment item' using errcode = '22023';
  end if;
  if v_batch_grand_total < v_batch_total_paid then
    raise exception 'edited batch total cannot be lower than total nonvoided payments' using errcode = '22023';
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

comment on function public.operations_update_confirmed_order_batch_structural(
  uuid,
  jsonb,
  jsonb,
  jsonb
) is
  'Operations Manager Phase 2 confirmed-order structural edits for untagged, unprocessed received-stage batches. Preserves payment rows, service order ids/order numbers where possible, and rejects unsafe tagged/transferred/processed edits.';

revoke all on function public.operations_update_confirmed_order_batch_structural(
  uuid,
  jsonb,
  jsonb,
  jsonb
) from public;
revoke all on function public.operations_update_confirmed_order_batch_structural(
  uuid,
  jsonb,
  jsonb,
  jsonb
) from anon;
grant execute on function public.operations_update_confirmed_order_batch_structural(
  uuid,
  jsonb,
  jsonb,
  jsonb
) to authenticated;

commit;
