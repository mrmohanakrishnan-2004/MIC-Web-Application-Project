-- =========================================================
-- MIC Laundry Management System
-- Forward fix: Shopkeeper In Process batches RPC
--
-- Purpose:
-- Make the In Process page reliably show newly created production batches
-- with customer details and linked service orders.
--
-- Fixes:
-- - Uses safe LEFT JOINs for customer/branch display so an unexpected
--   relation issue does not make the whole batch disappear.
-- - Calculates service and batch piece/amount display from real order_items.
-- - Keeps one row per order_batch/customer visit.
-- - Keeps branch isolation and existing authentication/RLS architecture.
-- - Does not alter tables, payment logic, order creation, pricing, QR,
--   receipt, customer registration, or route guards.
-- =========================================================

create or replace function public.shopkeeper_in_process_batches(
  p_search text default null,
  p_date_from date default null,
  p_date_to date default null,
  p_stage text default null,
  p_service_id uuid default null,
  p_payment_status text default null,
  p_delivery_type text default null,
  p_branch_id uuid default null,
  p_sort_by text default 'placed',
  p_sort_direction text default 'desc',
  p_page integer default 1,
  p_page_size integer default 30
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
  overall_stage text,
  batch_status text,
  payment_status text,
  total_paid numeric,
  balance_amount numeric,
  grand_total numeric,
  total_pieces integer,
  order_ids jsonb,
  services jsonb,
  service_orders jsonb,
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
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_search_like text;
  v_stage text := nullif(btrim(coalesce(p_stage, '')), '');
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
  v_offset integer;
  v_sort_by text := lower(btrim(coalesce(p_sort_by, 'placed')));
  v_sort_direction text := lower(btrim(coalesce(p_sort_direction, 'desc')));
  v_is_multi_branch_role boolean := false;
begin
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

  if v_employee.role not in ('shopkeeper', 'owner', 'admin', 'operations_manager') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  v_is_multi_branch_role := v_employee.role in ('owner', 'admin', 'operations_manager');

  if p_branch_id is not null and not v_is_multi_branch_role and p_branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if p_payment_status is not null
     and p_payment_status not in ('unpaid', 'partially_paid', 'paid') then
    raise exception 'invalid payment status'
      using errcode = '22023';
  end if;

  if p_delivery_type is not null
     and p_delivery_type not in ('customer_pickup', 'home_delivery') then
    raise exception 'invalid delivery type'
      using errcode = '22023';
  end if;

  if v_sort_by not in ('placed', 'delivery', 'customer', 'total', 'stage') then
    v_sort_by := 'placed';
  end if;

  if v_sort_direction not in ('asc', 'desc') then
    v_sort_direction := 'desc';
  end if;

  v_search_like := case
    when v_search is null then null
    else '%' || v_search || '%'
  end;

  v_offset := (v_page - 1) * v_page_size;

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
        jsonb_agg(
          jsonb_build_object(
            'itemId', oi.id,
            'garmentName', oi.item_name,
            'quantity', oi.quantity,
            'unitPrice', coalesce(oi.final_unit_price, oi.unit_price, 0),
            'amount', coalesce(oi.final_line_total, oi.line_total, 0),
            'stainCount', coalesce(oi.stain_count, 0),
            'notes', oi.custom_notes
          )
          order by oi.created_at, oi.item_name
        ) as items
      from public.order_items oi
      where oi.order_id = o.id
    ) item_stats on true
    where o.order_batch_id is not null
  ),
  batch_rows as (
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
      coalesce(
        jsonb_agg(o.order_number order by o.created_at, o.order_number)
          filter (where o.id is not null),
        '[]'::jsonb
      ) as order_ids,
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
        when bool_or(lower(coalesce(o.current_stage, '')) like '%wash%') then 'Washing'
        when bool_or(lower(coalesce(o.current_stage, '')) like '%iron%') then 'Ironing'
        when bool_or(lower(coalesce(o.current_stage, '')) like '%dry%clean%') then 'Dry Cleaning'
        when bool_or(lower(coalesce(o.service_name_snapshot, s.service_name, '')) like '%pre%pleat%')
          or bool_or(lower(coalesce(o.current_stage, '')) like '%pre%pleat%') then 'Saree Prepleating'
        when bool_or(lower(coalesce(o.service_name_snapshot, s.service_name, '')) like '%spot%')
          or bool_or(lower(coalesce(o.current_stage, '')) like '%spot%') then 'Spot Removal'
        when bool_or(o.status = 'confirmed') then 'Confirmed'
        when bool_or(o.status = 'draft') then 'Draft'
        else initcap(min(coalesce(o.current_stage, o.status, ob.status)))
      end as overall_stage
    from public.order_batches ob
    left join public.customers c on c.id = ob.customer_id
    left join public.branches b on b.id = ob.branch_id
    left join order_rows o on o.order_batch_id = ob.id
    left join public.services s on s.id = o.service_id
    where ob.status <> 'cancelled'
      and (
        not exists (
          select 1
          from public.orders child_o
          where child_o.order_batch_id = ob.id
        )
        or exists (
          select 1
          from public.orders active_o
          where active_o.order_batch_id = ob.id
            and active_o.status not in ('delivered', 'completed', 'cancelled')
        )
        or ob.status in ('draft', 'confirmed', 'partially_completed')
      )
      and (
        (v_is_multi_branch_role and (p_branch_id is null or ob.branch_id = p_branch_id))
        or (not v_is_multi_branch_role and ob.branch_id = v_employee.branch_id)
      )
      and (p_date_from is null or ob.created_at >= p_date_from::timestamptz)
      and (p_date_to is null or ob.created_at < (p_date_to + 1)::timestamptz)
      and (p_payment_status is null or coalesce(ob.payment_status, 'unpaid') = p_payment_status)
      and (p_delivery_type is null or ob.delivery_type = p_delivery_type)
      and (
        p_service_id is null
        or exists (
          select 1 from public.orders so
          where so.order_batch_id = ob.id
            and so.service_id = p_service_id
        )
      )
      and (
        v_stage is null
        or exists (
          select 1 from public.orders st
          where st.order_batch_id = ob.id
            and (
              st.current_stage = v_stage
              or st.status = v_stage
              or lower(coalesce(st.service_name_snapshot, '')) = lower(v_stage)
            )
        )
        or ob.status = v_stage
      )
      and (
        v_search is null
        or coalesce(c.customer_name, '') ilike v_search_like
        or coalesce(c.mobile, '') ilike v_search_like
        or exists (
          select 1 from public.orders os
          where os.order_batch_id = ob.id
            and os.order_number ilike v_search_like
        )
      )
    group by
      ob.id,
      ob.created_at,
      ob.order_date,
      c.customer_name,
      c.mobile,
      c.address_line1,
      c.address_line2,
      c.area,
      c.city,
      c.state,
      c.postal_code,
      ob.branch_id,
      b.branch_name,
      ob.delivery_type,
      ob.expected_delivery_at,
      ob.expected_delivery_time,
      ob.notes,
      ob.status,
      ob.payment_status,
      ob.total_paid,
      ob.balance_amount,
      ob.grand_total
  ),
  counted as (
    select br.*, count(*) over () as total_count
    from batch_rows br
  ),
  summarized as (
    select
      count(*)::bigint as summary_total_batches,
      count(*) filter (where overall_stage <> 'Ready')::bigint as summary_in_process,
      count(*) filter (where overall_stage = 'Ready')::bigint as summary_ready,
      count(*) filter (where payment_status in ('unpaid', 'partially_paid') and balance_amount > 0)::bigint as summary_pending_payment
    from batch_rows
  )
  select
    c.order_batch_id,
    c.placed_at,
    c.order_date,
    c.customer_name,
    c.customer_mobile,
    c.customer_address,
    c.branch_id,
    c.branch_name,
    c.delivery_type,
    c.expected_delivery_at,
    c.expected_delivery_time,
    c.notes,
    c.overall_stage,
    c.batch_status,
    c.payment_status,
    c.total_paid,
    c.balance_amount,
    c.grand_total,
    c.total_pieces,
    c.order_ids,
    c.services,
    c.service_orders,
    c.total_count,
    s.summary_total_batches,
    s.summary_in_process,
    s.summary_ready,
    s.summary_pending_payment
  from counted c
  cross join summarized s
  order by
    case when v_sort_by = 'placed' and v_sort_direction = 'asc' then c.placed_at end asc,
    case when v_sort_by = 'placed' and v_sort_direction = 'desc' then c.placed_at end desc,
    case when v_sort_by = 'delivery' and v_sort_direction = 'asc' then c.expected_delivery_at end asc nulls last,
    case when v_sort_by = 'delivery' and v_sort_direction = 'desc' then c.expected_delivery_at end desc nulls last,
    case when v_sort_by = 'customer' and v_sort_direction = 'asc' then c.customer_name end asc,
    case when v_sort_by = 'customer' and v_sort_direction = 'desc' then c.customer_name end desc,
    case when v_sort_by = 'total' and v_sort_direction = 'asc' then c.grand_total end asc,
    case when v_sort_by = 'total' and v_sort_direction = 'desc' then c.grand_total end desc,
    case when v_sort_by = 'stage' and v_sort_direction = 'asc' then c.overall_stage end asc,
    case when v_sort_by = 'stage' and v_sort_direction = 'desc' then c.overall_stage end desc,
    c.placed_at desc
  limit v_page_size
  offset v_offset;
end;
$$;

comment on function public.shopkeeper_in_process_batches(
  text,
  date,
  date,
  text,
  uuid,
  text,
  text,
  uuid,
  text,
  text,
  integer,
  integer
) is
  'Returns server-paginated active order batches for the Shopkeeper In Process page. One row per order_batch; service orders and items are nested JSON. This forward fix uses order_items for visible pieces/totals and tolerant customer/branch joins.';

revoke all on function public.shopkeeper_in_process_batches(
  text,
  date,
  date,
  text,
  uuid,
  text,
  text,
  uuid,
  text,
  text,
  integer,
  integer
) from public;

revoke all on function public.shopkeeper_in_process_batches(
  text,
  date,
  date,
  text,
  uuid,
  text,
  text,
  uuid,
  text,
  text,
  integer,
  integer
) from anon;

grant execute on function public.shopkeeper_in_process_batches(
  text,
  date,
  date,
  text,
  uuid,
  text,
  text,
  uuid,
  text,
  text,
  integer,
  integer
) to authenticated;
