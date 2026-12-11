-- =========================================================
-- MIC Laundry Management System
-- Customer-safe public receipt links.
--
-- Adds opaque receipt tokens and controlled SECURITY DEFINER RPCs. Core order,
-- customer, payment, and item tables remain protected; public receipt access is
-- only by a high-entropy token and returns receipt-safe JSON.
-- =========================================================

begin;

create table if not exists public.customer_receipt_links (
  id uuid primary key default gen_random_uuid(),
  order_batch_id uuid not null references public.order_batches(id) on delete cascade,
  token text not null unique,
  created_by_employee_id uuid references public.employees(id),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  revoked_at timestamptz,
  constraint customer_receipt_links_token_length_chk check (char_length(token) >= 48)
);

create unique index if not exists customer_receipt_links_active_batch_unique
on public.customer_receipt_links(order_batch_id)
where revoked_at is null;

alter table public.customer_receipt_links enable row level security;
revoke all on table public.customer_receipt_links from public, anon, authenticated;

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

  perform pg_advisory_xact_lock(hashtextextended('customer-receipt:' || p_order_batch_id::text, 0));

  select crl.token
  into v_token
  from public.customer_receipt_links crl
  where crl.order_batch_id = p_order_batch_id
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
      token,
      created_by_employee_id,
      last_sent_at
    )
    values (
      p_order_batch_id,
      v_token,
      v_employee.id,
      now()
    );
  else
    update public.customer_receipt_links
    set last_sent_at = now()
    where order_batch_id = p_order_batch_id
      and token = v_token
      and revoked_at is null;
  end if;

  return v_token;
end;
$$;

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
  v_receipt jsonb;
begin
  if v_token is null or char_length(v_token) < 48 then
    return null;
  end if;

  select crl.order_batch_id
  into v_batch_id
  from public.customer_receipt_links crl
  where crl.token = v_token
    and crl.revoked_at is null
  limit 1;

  if v_batch_id is null then
    return null;
  end if;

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
    'customerName', coalesce(c.customer_name, ''),
    'customerMobile', c.mobile,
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
  left join lateral (
    select string_agg(o.order_number, ', ' order by o.created_at, o.order_number) as order_numbers
    from public.orders o
    where o.order_batch_id = ob.id
      and coalesce(o.status, '') <> 'cancelled'
  ) order_refs on true
  left join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'orderId', o.id,
        'orderNumber', o.order_number,
        'serviceName', coalesce(o.service_name_snapshot, 'Service'),
        'serviceCode', o.service_code_snapshot,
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
end;
$$;

revoke all on function public.ensure_customer_receipt_link(uuid) from public, anon;
grant execute on function public.ensure_customer_receipt_link(uuid) to authenticated;

revoke all on function public.get_customer_receipt_by_token(text) from public, anon, authenticated;
grant execute on function public.get_customer_receipt_by_token(text) to anon, authenticated;

commit;
