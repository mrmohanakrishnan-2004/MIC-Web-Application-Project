begin;

create or replace function public.operations_in_process_orders_paginated_v2(
  p_branch_id uuid default null,
  p_stage text default null,
  p_service_id uuid default null,
  p_search text default null,
  p_expected_delivery_from date default null,
  p_expected_delivery_to date default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  order_id uuid,
  order_batch_id uuid,
  order_number text,
  placed_at timestamptz,
  order_date date,
  customer_id uuid,
  customer_name text,
  customer_mobile text,
  customer_address text,
  branch_id uuid,
  branch_code text,
  branch_name text,
  origin_branch_id uuid,
  current_location_branch_id uuid,
  current_location_branch_name text,
  service_id uuid,
  service_code text,
  service_name text,
  current_stage text,
  current_stage_name text,
  order_status text,
  batch_status text,
  delivery_type text,
  expected_delivery_at timestamptz,
  expected_delivery_time time,
  is_express boolean,
  express_charge_total numeric,
  transfer_status text,
  priority text,
  notes text,
  total_pieces integer,
  service_total numeric,
  total_paid numeric,
  balance_amount numeric,
  payment_status text,
  payment_count integer,
  unallocated_batch_paid numeric,
  payment_allocation_status text,
  items jsonb,
  total_count bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees%rowtype;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
  v_delivery_from_at timestamptz := case
    when p_expected_delivery_from is null then null
    else p_expected_delivery_from::timestamp at time zone 'Asia/Kolkata'
  end;
  v_delivery_to_at timestamptz := case
    when p_expected_delivery_to is null then null
    else (p_expected_delivery_to + 1)::timestamp at time zone 'Asia/Kolkata'
  end;
begin
  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true;

  if not found or v_employee.role not in ('operations_manager', 'owner', 'admin') then
    raise exception 'operations in-process access denied' using errcode = '42501';
  end if;

  if p_branch_id is not null
     and not exists (
       select 1
       from public.branches b
       where b.id = p_branch_id
         and b.is_active = true
     ) then
    raise exception 'branch access denied' using errcode = '42501';
  end if;

  if p_expected_delivery_from is not null
     and p_expected_delivery_to is not null
     and p_expected_delivery_from > p_expected_delivery_to then
    raise exception 'invalid expected delivery date range' using errcode = '22023';
  end if;

  return query
  with visible_orders as materialized (
    select
      v.*
    from public.operations_manager_orders_view v
    where (p_branch_id is null or v.current_location_branch_id = p_branch_id)
      and exists (
        select 1
        from public.branches authorized_branch
        where authorized_branch.id = v.current_location_branch_id
          and authorized_branch.is_active = true
      )
      and (p_stage is null or v.current_stage = p_stage)
      and (p_service_id is null or v.service_id = p_service_id)
      and (
        nullif(btrim(coalesce(p_search, '')), '') is null
        or v.order_number ilike '%' || btrim(p_search) || '%'
        or v.customer_name ilike '%' || btrim(p_search) || '%'
        or v.customer_mobile ilike '%' || btrim(p_search) || '%'
        or exists (
          select 1
          from public.order_batches ob_search
          where ob_search.id = v.order_batch_id
            and ob_search.batch_number ilike '%' || btrim(p_search) || '%'
        )
      )
      and (v_delivery_from_at is null or v.expected_delivery_at >= v_delivery_from_at)
      and (v_delivery_to_at is null or v.expected_delivery_at < v_delivery_to_at)
      and (
        v.current_stage in ('sorting', 'tagging', 'waiting_for_washing', 'washing', 'drying', 'waiting_for_ironing', 'ironing', 'quality_check', 'packing')
        or v.transfer_status in ('in_transit', 'overdue_not_received')
      )
  ),
  enriched as materialized (
    select
      vo.*,
      ob.status as resolved_batch_status,
      ob.delivery_type as resolved_delivery_type,
      coalesce(o.expected_delivery_time, ob.expected_delivery_time) as order_expected_delivery_time,
      ob.notes as batch_notes,
      coalesce(o.confirmed_at, ob.confirmed_at, vo.confirmed_at, o.created_at) as placed_timestamp,
      concat_ws(', ',
        nullif(c.address_line1, ''),
        nullif(c.address_line2, ''),
        nullif(c.area, ''),
        nullif(c.city, ''),
        nullif(c.state, ''),
        nullif(c.postal_code, '')
      ) as customer_address,
      clb.branch_name as current_location_branch_name,
      coalesce(item_stats.piece_count, 0)::integer as item_piece_count,
      coalesce(item_stats.service_total, 0)::numeric(12, 2) as item_service_total,
      coalesce(item_stats.items, '[]'::jsonb) as items,
      coalesce(active_counts.active_service_order_count, 0)::integer as active_service_order_count
    from visible_orders vo
    join public.orders o on o.id = vo.order_id
    left join public.order_batches ob on ob.id = vo.order_batch_id
    left join public.customers c on c.id = vo.customer_id
    left join public.branches clb on clb.id = vo.current_location_branch_id
    left join lateral (
      select
        coalesce(sum(oi.quantity), 0)::integer as piece_count,
        coalesce(sum(coalesce(oi.final_line_total, oi.line_total, 0)), 0)::numeric(12, 2) as service_total,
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
            order by oi.created_at, oi.item_name, oi.id
          ),
          '[]'::jsonb
        ) as items
      from public.order_items oi
      where oi.order_id = vo.order_id
    ) item_stats on true
    left join lateral (
      select count(*)::integer as active_service_order_count
      from public.orders sibling
      where sibling.order_batch_id = vo.order_batch_id
        and coalesce(sibling.status, '') <> 'cancelled'
        and coalesce(sibling.current_stage, '') <> 'cancelled'
    ) active_counts on true
  ),
  payment_totals as materialized (
    select
      e.order_id,
      coalesce(sum(p.amount) filter (
        where p.is_voided = false
          and (
            p.order_id = e.order_id
            or (
              e.active_service_order_count = 1
              and p.order_batch_id = e.order_batch_id
              and p.order_id is null
            )
          )
      ), 0)::numeric(12, 2) as allocated_total_paid,
      coalesce(sum(p.amount) filter (
        where p.is_voided = false
          and e.active_service_order_count > 1
          and p.order_batch_id = e.order_batch_id
          and p.order_id is null
      ), 0)::numeric(12, 2) as unallocated_batch_paid,
      (count(p.id) filter (
        where p.is_voided = false
          and (
            p.order_id = e.order_id
            or (
              e.active_service_order_count = 1
              and p.order_batch_id = e.order_batch_id
              and p.order_id is null
            )
            or (
              e.active_service_order_count > 1
              and p.order_batch_id = e.order_batch_id
              and p.order_id is null
            )
          )
      ))::integer as payment_count
    from enriched e
    left join public.payments p
      on (
        p.order_id = e.order_id
        or (p.order_batch_id = e.order_batch_id and p.order_id is null)
      )
    group by e.order_id
  ),
  counted as (
    select
      e.*,
      (
        case
          when coalesce(o.final_total, 0) > 0 then o.final_total
          when coalesce(o.total_amount, 0) > 0 then o.total_amount
          else e.item_service_total
        end
      )::numeric(12, 2) as service_total,
      coalesce(pt.allocated_total_paid, 0)::numeric(12, 2) as total_paid,
      coalesce(pt.unallocated_batch_paid, 0)::numeric(12, 2) as unallocated_batch_paid,
      coalesce(pt.payment_count, 0)::integer as payment_count,
      count(*) over() as total_count
    from enriched e
    join public.orders o on o.id = e.order_id
    left join payment_totals pt on pt.order_id = e.order_id
  )
  select
    c.order_id,
    c.order_batch_id,
    c.order_number,
    c.placed_timestamp,
    (c.placed_timestamp at time zone 'Asia/Kolkata')::date,
    c.customer_id,
    c.customer_name,
    c.customer_mobile,
    coalesce(c.customer_address, ''),
    c.branch_id,
    c.branch_code,
    c.branch_name,
    c.branch_id,
    c.current_location_branch_id,
    c.current_location_branch_name,
    c.service_id,
    c.service_code,
    c.service_name,
    c.current_stage,
    c.current_stage_name,
    c.order_status,
    coalesce(c.resolved_batch_status, c.order_status),
    coalesce(c.resolved_delivery_type, c.delivery_type, ''),
    c.expected_delivery_at,
    c.order_expected_delivery_time,
    c.is_express,
    c.express_charge_total,
    c.transfer_status,
    c.priority,
    c.batch_notes,
    greatest(coalesce(c.item_piece_count, 0), coalesce(c.total_garments, 0))::integer,
    c.service_total,
    c.total_paid,
    case
      when c.unallocated_batch_paid > 0 then null::numeric
      else greatest(c.service_total - c.total_paid, 0)::numeric(12, 2)
    end,
    case
      when c.unallocated_batch_paid > 0 then 'allocation_unknown'
      when greatest(c.service_total - c.total_paid, 0) = 0 then 'paid'
      when c.total_paid > 0 then 'partially_paid'
      else 'unpaid'
    end,
    c.payment_count,
    c.unallocated_batch_paid,
    case
      when c.unallocated_batch_paid > 0 then 'unallocated_batch_payment'
      else 'allocated'
    end,
    c.items,
    c.total_count
  from counted c
  order by
    case when c.is_express then 0 else 1 end,
    c.placed_timestamp desc nulls last,
    c.order_id desc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.operations_in_process_orders_paginated_v2(uuid, text, uuid, text, date, date, integer, integer) from public;
revoke all on function public.operations_in_process_orders_paginated_v2(uuid, text, uuid, text, date, date, integer, integer) from anon;
grant execute on function public.operations_in_process_orders_paginated_v2(uuid, text, uuid, text, date, date, integer, integer) to authenticated;

comment on function public.operations_in_process_orders_paginated_v2(uuid, text, uuid, text, date, date, integer, integer)
is 'Read-only Operations Manager In Process service-order rows with item details, service payment totals, expected-delivery filtering, and server-side express-first pagination.';

commit;
