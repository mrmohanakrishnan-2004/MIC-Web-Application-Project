-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Service-order scoped customer receipt links
--
-- Purpose:
-- Allows one customer batch to keep its legacy/full-batch receipt link
-- while also supporting one isolated customer receipt link per child
-- service order.
--
-- Important:
-- - Existing links remain batch receipts with order_id NULL.
-- - Existing /receipt/:token route and JSON shape are preserved.
-- - Service receipts expose only the selected service order, its items,
--   its totals, and its service-scoped payment state.
-- - No payment rows are modified or backfilled.
-- =========================================================

begin;

alter table public.customer_receipt_links
  add column if not exists order_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'customer_receipt_links_order_id_fkey'
      and conrelid = 'public.customer_receipt_links'::regclass
  ) then
    alter table public.customer_receipt_links
      add constraint customer_receipt_links_order_id_fkey
      foreign key (order_id)
      references public.orders(id)
      on delete restrict;
  end if;
end;
$$;

comment on column public.customer_receipt_links.order_id is
  'Optional child service order for service-specific customer receipts. NULL preserves the legacy full-batch receipt link.';

drop index if exists public.customer_receipt_links_active_batch_unique;

create unique index if not exists customer_receipt_links_active_batch_unique
on public.customer_receipt_links(order_batch_id)
where revoked_at is null
  and order_id is null;

create unique index if not exists customer_receipt_links_active_order_unique
on public.customer_receipt_links(order_id)
where revoked_at is null
  and order_id is not null;

-- =========================================================
-- Preserve existing batch receipt-link RPC
-- =========================================================

create or replace function public.ensure_customer_receipt_link(
  p_order_batch_id uuid
)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_batch public.order_batches;
  v_location_branch_id uuid;
  v_token text;
begin
  if p_order_batch_id is null then
    raise exception 'order batch id required'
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
    and e.is_active = true
  limit 1;

  if not found then
    raise exception 'employee profile not found'
      using errcode = 'P0001';
  end if;

  if v_employee.role not in ('owner', 'admin', 'shopkeeper', 'operations_manager') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_order_batch_id
  limit 1;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  v_location_branch_id := public.branch_transfer_current_location_branch_id(v_batch.id);

  if v_employee.role = 'shopkeeper'
     and v_employee.branch_id is distinct from v_location_branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('customer-receipt:batch:' || p_order_batch_id::text, 0));

  select crl.token
  into v_token
  from public.customer_receipt_links crl
  where crl.order_batch_id = p_order_batch_id
    and crl.order_id is null
    and crl.revoked_at is null
  order by crl.created_at desc
  limit 1;

  if v_token is null then
    v_token := lower(
      replace(gen_random_uuid()::text, '-', '') ||
      replace(gen_random_uuid()::text, '-', '')
    );

    insert into public.customer_receipt_links (
      order_batch_id,
      order_id,
      token,
      created_by_employee_id,
      last_sent_at
    )
    values (
      p_order_batch_id,
      null,
      v_token,
      v_employee.id,
      now()
    );
  else
    update public.customer_receipt_links
    set last_sent_at = now()
    where order_batch_id = p_order_batch_id
      and order_id is null
      and token = v_token
      and revoked_at is null;
  end if;

  return v_token;
end;
$$;

-- =========================================================
-- Service-order receipt-link RPC
-- =========================================================

create or replace function public.ensure_customer_service_receipt_link(
  p_order_id uuid
)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_order public.orders;
  v_batch public.order_batches;
  v_location_branch_id uuid;
  v_token text;
begin
  if p_order_id is null then
    raise exception 'order id required'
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
    and e.is_active = true
  limit 1;

  if not found then
    raise exception 'employee profile not found'
      using errcode = 'P0001';
  end if;

  if v_employee.role not in ('owner', 'admin', 'shopkeeper', 'operations_manager') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  select o.*
  into v_order
  from public.orders o
  where o.id = p_order_id
    and coalesce(o.status, '') <> 'cancelled'
    and coalesce(o.current_stage, '') <> 'cancelled'
  limit 1;

  if not found then
    raise exception 'service order not found'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id is null then
    raise exception 'service order batch missing'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_order.order_batch_id
  limit 1;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id <> v_batch.id then
    raise exception 'service order does not belong to order batch'
      using errcode = 'P0001';
  end if;

  v_location_branch_id := public.branch_transfer_current_location_branch_id(v_batch.id);

  if v_employee.role = 'shopkeeper'
     and v_employee.branch_id is distinct from v_location_branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('customer-receipt:order:' || v_order.id::text, 0));

  select crl.token
  into v_token
  from public.customer_receipt_links crl
  where crl.order_id = v_order.id
    and crl.order_batch_id = v_batch.id
    and crl.revoked_at is null
  order by crl.created_at desc
  limit 1;

  if v_token is null then
    v_token := lower(
      replace(gen_random_uuid()::text, '-', '') ||
      replace(gen_random_uuid()::text, '-', '')
    );

    insert into public.customer_receipt_links (
      order_batch_id,
      order_id,
      token,
      created_by_employee_id,
      last_sent_at
    )
    values (
      v_batch.id,
      v_order.id,
      v_token,
      v_employee.id,
      now()
    );
  else
    update public.customer_receipt_links
    set last_sent_at = now()
    where order_batch_id = v_batch.id
      and order_id = v_order.id
      and token = v_token
      and revoked_at is null;
  end if;

  return v_token;
end;
$$;

-- =========================================================
-- Dual-mode public receipt payload RPC
-- =========================================================

create or replace function public.get_customer_receipt_by_token(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_token text := lower(nullif(btrim(coalesce(p_token, '')), ''));
  v_batch_id uuid;
  v_order_id uuid;
  v_receipt jsonb;
begin
  if v_token is null or char_length(v_token) < 48 then
    return null;
  end if;

  select crl.order_batch_id, crl.order_id
  into v_batch_id, v_order_id
  from public.customer_receipt_links crl
  where crl.token = v_token
    and crl.revoked_at is null
  limit 1;

  if v_batch_id is null then
    return null;
  end if;

  if v_order_id is null then
    select jsonb_build_object(
      'companyName', 'Madras Ironing Company',
      'orderBatchId', ob.id,
      'orderReference', coalesce(order_refs.order_numbers, 'Order'),
      'orderDate', ob.order_date,
      'placedAt', ob.created_at,
      'expectedDeliveryAt', ob.expected_delivery_at,
      'expectedDeliveryTime', ob.expected_delivery_time,
      'deliveryType', ob.delivery_type,
      'branchName', coalesce(b.branch_name, ''),
      'branchCode', b.branch_code,
      'branchPhone', b.phone,
      'branchAddress', b.address,
      'customerName', coalesce(c.customer_name, ''),
      'customerMobile', c.mobile,
      'customerAddress', nullif(concat_ws(', ',
        nullif(btrim(coalesce(c.address_line1, '')), ''),
        nullif(btrim(coalesce(c.address_line2, '')), ''),
        nullif(btrim(coalesce(c.area, '')), ''),
        nullif(btrim(coalesce(c.landmark, '')), ''),
        nullif(btrim(coalesce(c.city, '')), ''),
        nullif(btrim(coalesce(c.state, '')), ''),
        nullif(btrim(coalesce(c.postal_code, '')), '')
      ), ''),
      'bookedBy', e.employee_name,
      'notes', nullif(btrim(coalesce(ob.notes, '')), ''),
      'isExpress', coalesce(ob.is_express, false),
      'baseSubtotal', coalesce(ob.base_subtotal, 0),
      'expressChargeTotal', coalesce(ob.express_charge_total, 0),
      'orderStatus', coalesce(order_status.customer_order_status, 'in_process'),
      'totalPieces', coalesce(ob.total_pieces, 0),
      'bagCount', coalesce(ob.bag_count, 1),
      'grandTotal', coalesce(ob.grand_total, 0),
      'totalPaid', coalesce(ob.total_paid, 0),
      'balanceAmount', coalesce(ob.balance_amount, 0),
      'paymentStatus', coalesce(ob.payment_status, 'unpaid'),
      'services', coalesce(services.services_json, '[]'::jsonb)
    )
    into v_receipt
    from public.order_batches ob
    left join public.branches b on b.id = ob.branch_id
    left join public.customers c on c.id = ob.customer_id
    left join public.employees e on e.id = ob.created_by_employee_id
    left join lateral (
      select string_agg(o.order_number, ', ' order by o.created_at, o.order_number) as order_numbers
      from public.orders o
      where o.order_batch_id = ob.id
        and coalesce(o.status, '') <> 'cancelled'
    ) order_refs on true
    left join lateral (
      select case
        when count(*) = 0 then 'draft'
        when bool_and(coalesce(o.status, '') = 'delivered' or coalesce(o.current_stage, '') = 'delivered') then 'delivered'
        when bool_and(coalesce(o.status, '') in ('ready', 'delivered') or coalesce(o.current_stage, '') in ('ready', 'delivered')) then 'ready'
        when coalesce(ob.status, '') = 'draft'
             and bool_and(coalesce(o.status, '') = 'draft' or coalesce(o.current_stage, '') = 'received') then 'draft'
        else 'in_process'
      end as customer_order_status
      from public.orders o
      where o.order_batch_id = ob.id
        and coalesce(o.status, '') <> 'cancelled'
    ) order_status on true
    left join lateral (
      select jsonb_agg(
        jsonb_build_object(
          'orderId', o.id,
          'orderNumber', o.order_number,
          'serviceName', coalesce(o.service_name_snapshot, 'Service'),
          'serviceCode', o.service_code_snapshot,
          'currentStage', o.current_stage,
          'pieceCount', coalesce(o.total_dress_count, 0),
          'subtotal', coalesce(o.final_total, o.total_amount, 0),
          'items', coalesce(items.items_json, '[]'::jsonb)
        )
        order by o.created_at, o.order_number
      ) as services_json
      from public.orders o
      left join lateral (
        select jsonb_agg(
          jsonb_build_object(
            'garmentName', oi.item_name,
            'quantity', oi.quantity,
            'unitPrice', coalesce(oi.final_unit_price, oi.unit_price, 0),
            'amount', coalesce(oi.final_line_total, oi.line_total, 0)
          )
          order by oi.created_at, oi.item_name
        ) as items_json
        from public.order_items oi
        where oi.order_id = o.id
      ) items on true
      where o.order_batch_id = ob.id
        and coalesce(o.status, '') <> 'cancelled'
    ) services on true
    where ob.id = v_batch_id;

    return v_receipt;
  end if;

  select jsonb_build_object(
    'companyName', 'Madras Ironing Company',
    'orderBatchId', ob.id,
    'orderReference', o.order_number,
    'orderDate', ob.order_date,
    'placedAt', ob.created_at,
    'expectedDeliveryAt', coalesce(o.expected_delivery_at, ob.expected_delivery_at),
    'expectedDeliveryTime', coalesce(o.expected_delivery_time, ob.expected_delivery_time),
    'deliveryType', ob.delivery_type,
    'branchName', coalesce(b.branch_name, ''),
    'branchCode', b.branch_code,
    'branchPhone', b.phone,
    'branchAddress', b.address,
    'customerName', coalesce(c.customer_name, ''),
    'customerMobile', c.mobile,
    'customerAddress', nullif(concat_ws(', ',
      nullif(btrim(coalesce(c.address_line1, '')), ''),
      nullif(btrim(coalesce(c.address_line2, '')), ''),
      nullif(btrim(coalesce(c.area, '')), ''),
      nullif(btrim(coalesce(c.landmark, '')), ''),
      nullif(btrim(coalesce(c.city, '')), ''),
      nullif(btrim(coalesce(c.state, '')), ''),
      nullif(btrim(coalesce(c.postal_code, '')), '')
    ), ''),
    'bookedBy', e.employee_name,
    'notes', nullif(btrim(coalesce(ob.notes, '')), ''),
    'isExpress', coalesce(o.is_express, ob.is_express, false),
    'baseSubtotal', service_totals.base_subtotal,
    'expressChargeTotal', coalesce(o.express_charge_total, 0),
    'orderStatus', case
      when coalesce(o.status, '') = 'delivered' or coalesce(o.current_stage, '') = 'delivered' then 'delivered'
      when coalesce(o.status, '') = 'ready' or coalesce(o.current_stage, '') = 'ready' then 'ready'
      when coalesce(o.status, '') in ('draft', 'created') or coalesce(o.current_stage, '') in ('draft', 'created') then 'draft'
      else 'in_process'
    end,
    'totalPieces', coalesce(o.total_dress_count, 0),
    'bagCount', coalesce(o.bag_count, ob.bag_count, 1),
    'grandTotal', service_totals.service_total,
    'totalPaid', service_payment.total_paid,
    'balanceAmount', service_payment.balance_amount,
    'paymentStatus', service_payment.payment_status,
    'services', jsonb_build_array(
      jsonb_build_object(
        'orderId', o.id,
        'orderNumber', o.order_number,
        'serviceName', coalesce(o.service_name_snapshot, 'Service'),
        'serviceCode', o.service_code_snapshot,
        'currentStage', o.current_stage,
        'pieceCount', coalesce(o.total_dress_count, 0),
        'subtotal', service_totals.service_total,
        'items', coalesce(items.items_json, '[]'::jsonb)
      )
    )
  )
  into v_receipt
  from public.orders o
  join public.order_batches ob on ob.id = o.order_batch_id
  left join public.branches b on b.id = ob.branch_id
  left join public.customers c on c.id = ob.customer_id
  left join public.employees e on e.id = ob.created_by_employee_id
  left join lateral (
    select (
      case
        when coalesce(o.final_total, 0) > 0 then o.final_total
        else coalesce(o.total_amount, 0)
      end
    )::numeric(12, 2) as service_total,
    coalesce(o.base_subtotal, o.subtotal, 0)::numeric(12, 2) as base_subtotal
  ) service_totals on true
  left join lateral (
    select count(*)::integer as active_service_order_count
    from public.orders sibling
    where sibling.order_batch_id = ob.id
      and coalesce(sibling.status, '') <> 'cancelled'
      and coalesce(sibling.current_stage, '') <> 'cancelled'
  ) active_services on true
  left join lateral (
    select
      coalesce(sum(p.amount), 0)::numeric(12, 2) as total_paid
    from public.payments p
    where p.order_batch_id = ob.id
      and p.is_voided = false
      and (
        p.order_id = o.id
        or (
          active_services.active_service_order_count = 1
          and p.order_id is null
        )
      )
  ) paid_totals on true
  left join lateral (
    select
      paid_totals.total_paid,
      greatest(service_totals.service_total - paid_totals.total_paid, 0)::numeric(12, 2) as balance_amount,
      case
        when greatest(service_totals.service_total - paid_totals.total_paid, 0) = 0 then 'paid'
        when paid_totals.total_paid > 0 then 'partially_paid'
        else 'unpaid'
      end as payment_status
  ) service_payment on true
  left join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'garmentName', oi.item_name,
        'quantity', oi.quantity,
        'unitPrice', coalesce(oi.final_unit_price, oi.unit_price, 0),
        'amount', coalesce(oi.final_line_total, oi.line_total, 0)
      )
      order by oi.created_at, oi.item_name
    ) as items_json
    from public.order_items oi
    where oi.order_id = o.id
  ) items on true
  where o.id = v_order_id
    and o.order_batch_id = v_batch_id
    and coalesce(o.status, '') <> 'cancelled'
    and coalesce(o.current_stage, '') <> 'cancelled';

  return v_receipt;
end;
$$;

revoke all on function public.ensure_customer_receipt_link(uuid) from public, anon;
grant execute on function public.ensure_customer_receipt_link(uuid) to authenticated;

revoke all on function public.ensure_customer_service_receipt_link(uuid) from public, anon;
grant execute on function public.ensure_customer_service_receipt_link(uuid) to authenticated;

revoke all on function public.get_customer_receipt_by_token(text) from public, anon, authenticated;
grant execute on function public.get_customer_receipt_by_token(text) to anon, authenticated;

commit;
