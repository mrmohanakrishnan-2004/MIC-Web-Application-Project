begin;

create index if not exists order_import_provenance_order_batch_id_idx
  on public.order_import_provenance (order_batch_id);

create or replace function public.shopkeeper_in_process_batches(
  p_search text default null,
  p_date_from date default null,
  p_date_to date default null,
  p_stage text default null,
  p_service_id uuid default null,
  p_payment_status text default null,
  p_delivery_type text default null,
  p_branch_id uuid default null,
  p_all_branches boolean default false,
  p_include_historical boolean default false,
  p_sort_by text default 'placed',
  p_sort_direction text default 'desc',
  p_page integer default 1,
  p_page_size integer default 30
)
returns table(
  order_batch_id uuid,
  placed_at timestamptz,
  order_date date,
  customer_name text,
  customer_mobile text,
  customer_address text,
  branch_id uuid,
  branch_name text,
  origin_branch_id uuid,
  origin_branch_code text,
  origin_branch_name text,
  branch_transfer_id uuid,
  transfer_from_branch_id uuid,
  transfer_to_branch_id uuid,
  branch_transfer_status text,
  transfer_type text,
  transfer_requested_at timestamptz,
  transfer_approved_at timestamptz,
  transfer_handed_over_at timestamptz,
  transfer_acknowledged_at timestamptz,
  current_location_branch_id uuid,
  current_location_branch_name text,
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
  summary_pending_payment bigint,
  bag_count integer
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_search_like text;
  v_mobile_search text := public.normalize_indian_mobile(v_search);
  v_stage text := nullif(btrim(coalesce(p_stage, '')), '');
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
  v_offset integer;
  v_sort_by text := lower(btrim(coalesce(p_sort_by, 'placed')));
  v_sort_direction text := lower(btrim(coalesce(p_sort_direction, 'desc')));
  v_is_multi_branch_role boolean := false;
  v_search_digits text := case
    when v_search ~ '^[+0-9 ()-]+$' then nullif(regexp_replace(v_search, '[^0-9]', '', 'g'), '')
    else null
  end;
  v_allow_fully_delivered boolean := false;
  v_business_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_effective_date_from date := coalesce(p_date_from, p_date_to);
  v_effective_date_to date := coalesce(p_date_to, p_date_from);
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
  v_allow_fully_delivered := (lower(coalesce(v_stage, '')) = 'delivered'
    and (p_include_historical or coalesce(v_employee.is_franchise_owner, false)))
    or (v_stage = 'kb_history_search' and v_search is not null
      and coalesce(v_employee.is_franchise_owner, false));

  if p_all_branches and v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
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
  with eligible_batches as (
    select
      ob.id as order_batch_id,
      ob.created_at as placed_at,
      ob.order_date,
      ob.customer_id,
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
      h.id as branch_transfer_id,
      h.from_branch_id as transfer_from_branch_id,
      h.to_branch_id as transfer_to_branch_id,
      h.transfer_status as branch_transfer_status,
      h.transfer_type,
      h.requested_at as transfer_requested_at,
      h.approved_at as transfer_approved_at,
      h.handed_over_at as transfer_handed_over_at,
      h.acknowledged_at as transfer_acknowledged_at,
      loc.current_location_branch_id,
      ob.delivery_type,
      ob.expected_delivery_at,
      ob.expected_delivery_time,
      ob.notes,
      ob.status as batch_status,
      coalesce(ob.payment_status, 'unpaid') as payment_status,
      coalesce(ob.total_paid, 0)::numeric(12, 2) as total_paid,
      coalesce(ob.balance_amount, 0)::numeric(12, 2) as balance_amount,
      coalesce(ob.grand_total, 0)::numeric(12, 2) as batch_grand_total,
      ob.delivered_at as batch_delivered_at,
      exists (
        select 1
        from public.order_import_provenance sort_ip
        where sort_ip.order_batch_id = ob.id
          and lower(sort_ip.source_system) = 'fabklean'
      ) as is_fabklean_legacy,
      case
        when ob.status not in ('delivered', 'completed', 'cancelled')
         and ob.expected_delivery_at is not null
         and (ob.expected_delivery_at at time zone 'Asia/Kolkata')::date <= (v_business_today - 2)
        then true
        else false
      end as overdue_priority,
      case
        when ob.status not in ('delivered', 'completed', 'cancelled')
         and ob.expected_delivery_at is not null
         and (ob.expected_delivery_at at time zone 'Asia/Kolkata')::date <= v_business_today
        then greatest(v_business_today - (ob.expected_delivery_at at time zone 'Asia/Kolkata')::date, 0)
        else null
      end::integer as overdue_days,
      case
        when v_stage = 'delivered' and v_sort_by = 'delivery' then
          greatest(
            ob.delivered_at,
            (select max(od.delivered_at) from public.orders od where od.order_batch_id = ob.id)
          )
        else null
      end as latest_delivery_handover,
      (
        select
          case
            when count(o2.id) = 0 then initcap(ob.status)
            when ob.status in ('delivered', 'completed') then 'Delivered'
            when bool_and(coalesce(o2.status, '') in ('ready', 'delivered', 'completed')) then 'Ready'
            when bool_or(lower(coalesce(o2.current_stage, '')) like '%wash%') then 'Washing'
            when bool_or(lower(coalesce(o2.current_stage, '')) like '%iron%') then 'Ironing'
            when bool_or(lower(coalesce(o2.current_stage, '')) like '%dry%clean%') then 'Dry Cleaning'
            when bool_or(lower(coalesce(o2.service_name_snapshot, s2.service_name, '')) like '%pre%pleat%')
              or bool_or(lower(coalesce(o2.current_stage, '')) like '%pre%pleat%') then 'Saree Prepleating'
            when bool_or(lower(coalesce(o2.service_name_snapshot, s2.service_name, '')) like '%spot%')
              or bool_or(lower(coalesce(o2.current_stage, '')) like '%spot%') then 'Spot Removal'
            when bool_or(o2.status = 'confirmed') then 'Confirmed'
            when bool_or(o2.status = 'draft') then 'Draft'
            else initcap(min(coalesce(o2.current_stage, o2.status, ob.status)))
          end
        from public.orders o2
        left join public.services s2 on s2.id = o2.service_id
        where o2.order_batch_id = ob.id
      ) as overall_stage
    from public.order_batches ob
    left join public.customers c on c.id = ob.customer_id
    left join lateral (
      select
        oh.id,
        oh.from_branch_id,
        oh.to_branch_id,
        oh.transfer_status,
        oh.transfer_type,
        oh.requested_at,
        oh.approved_at,
        oh.handed_over_at,
        oh.acknowledged_at
      from public.order_handovers oh
      where oh.order_batch_id = ob.id
      order by oh.created_at desc, oh.id desc
      limit 1
    ) h on true
    left join lateral (
      select public.branch_transfer_current_location_branch_id(ob.id) as current_location_branch_id
    ) loc on true
    where (ob.status <> 'cancelled' or v_stage in ('active_with_cancelled', 'cancelled')
        or (v_stage = 'kb_history_search' and v_search is not null and coalesce(v_employee.is_franchise_owner, false)))
      and (
        (v_stage in ('active_with_cancelled', 'cancelled') and exists (select 1 from public.orders cancelled_order where cancelled_order.order_batch_id = ob.id and cancelled_order.status = 'cancelled')) or v_allow_fully_delivered
        or not (
          ob.delivered_at is not null
          or ob.status in ('delivered', 'completed')
          or (
            exists (
              select 1
              from public.orders ao
              where ao.order_batch_id = ob.id
                and ao.status <> 'cancelled'
            )
            and not exists (
              select 1
              from public.orders ao
              where ao.order_batch_id = ob.id
                and ao.status <> 'cancelled'
                and not (
                  ao.status in ('delivered', 'completed')
                  or ao.current_stage in ('delivered', 'completed')
                  or ao.delivered_at is not null
                )
            )
          )
        )
      )
      and (
        (v_stage in ('active_with_cancelled', 'cancelled') and exists (select 1 from public.orders cancelled_order where cancelled_order.order_batch_id = ob.id and cancelled_order.status = 'cancelled'))
        or (v_stage = 'kb_history_search' and v_search is not null and coalesce(v_employee.is_franchise_owner, false)
            and ob.branch_id = v_employee.branch_id)
        or (v_stage = 'delivered' and coalesce(v_employee.is_franchise_owner, false)
            and ob.branch_id = v_employee.branch_id)
        or p_include_historical
        or not exists (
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
      and (not coalesce(v_employee.is_franchise_owner, false) or ob.branch_id = v_employee.branch_id)
      and (
        p_all_branches
        or (v_stage = 'kb_history_search' and v_search is not null and coalesce(v_employee.is_franchise_owner, false)
            and ob.branch_id = v_employee.branch_id)
        or (v_is_multi_branch_role and p_branch_id is null)
        or exists (
          select 1
          from public.order_import_provenance fip
          where fip.order_batch_id = ob.id
            and lower(fip.source_system) = 'fabklean'
        )
        or (
          p_branch_id is null
          and not v_is_multi_branch_role
          and (
            coalesce(loc.current_location_branch_id, ob.branch_id) = v_employee.branch_id
            or h.to_branch_id = v_employee.branch_id
          )
        )
        or (
          p_branch_id is not null
          and (
            coalesce(loc.current_location_branch_id, ob.branch_id) = p_branch_id
            or h.to_branch_id = p_branch_id
          )
        )
      )
      and (
        v_effective_date_from is null
        or ob.order_date >= v_effective_date_from
      )
      and (
        v_effective_date_to is null
        or ob.order_date < (v_effective_date_to + 1)
      )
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
        (v_stage is null or v_stage = 'active_with_cancelled'
          or (v_stage = 'kb_history_search' and v_search is not null and coalesce(v_employee.is_franchise_owner, false)))
        or (v_stage in ('overdue','due_today') and exists (
          select 1 from public.orders q cross join lateral (select (coalesce(q.expected_delivery_at,ob.expected_delivery_at,coalesce(ob.confirmed_at,ob.created_at)+interval '168 hours') at time zone 'Asia/Kolkata')::date as day) due
          where q.order_batch_id=ob.id and (p_service_id is null or p_service_id=q.service_id) and q.status in ('confirmed','active','ready') and q.cancelled_at is null and q.delivered_at is null and q.current_stage::text not in ('delivered','completed','cancelled')
          and case v_stage when 'overdue' then due.day<v_business_today else due.day=v_business_today end
        ))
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
        or coalesce(c.customer_code, '') ilike v_search_like
        or coalesce(c.id::text, '') ilike v_search_like
        or coalesce(ob.batch_number, '') ilike v_search_like
        or coalesce(ob.id::text, '') ilike v_search_like
        or coalesce(c.mobile, '') ilike v_search_like
        or (
          v_search_digits is not null
          and regexp_replace(coalesce(c.mobile, ''), '[^0-9]', '', 'g') ilike '%' || v_search_digits || '%'
        )
        or (
          v_mobile_search is not null
          and public.normalize_indian_mobile(c.mobile) = v_mobile_search
        )
        or exists (
          select 1 from public.orders os
          where os.order_batch_id = ob.id
            and (
              os.order_number ilike v_search_like
              or coalesce(os.order_number, '') ilike v_search_like
            )
        )
      )
  ),
  summarized as (
    select
      count(*)::bigint as summary_total_batches,
      count(*) filter (where eb.overall_stage <> 'Ready')::bigint as summary_in_process,
      count(*) filter (where eb.overall_stage = 'Ready')::bigint as summary_ready,
      count(*) filter (
        where eb.payment_status in ('unpaid', 'partially_paid')
          and eb.balance_amount > 0
      )::bigint as summary_pending_payment
    from eligible_batches eb
  ),
  paged_batches as (
    select
      eb.*,
      row_number() over (
        order by
          case when eb.is_fabklean_legacy then 1 else 0 end asc,
          case when v_stage = 'delivered' and v_sort_by = 'delivery' and v_sort_direction = 'asc' then eb.latest_delivery_handover end asc nulls last,
          case when v_stage = 'delivered' and v_sort_by = 'delivery' and v_sort_direction = 'desc' then eb.latest_delivery_handover end desc nulls last,
          case when v_sort_by = 'placed' then 1 when eb.overdue_priority then 0 else 1 end asc,
          case when v_sort_by = 'placed' then null when eb.overdue_priority then eb.overdue_days end desc nulls last,
          case when v_sort_by = 'placed' and v_sort_direction = 'asc' then coalesce(eb.transfer_acknowledged_at, eb.placed_at) end asc,
          case when v_sort_by = 'placed' and v_sort_direction = 'desc' then coalesce(eb.transfer_acknowledged_at, eb.placed_at) end desc,
          case when v_sort_by = 'delivery' and v_sort_direction = 'asc' then eb.expected_delivery_at end asc nulls last,
          case when v_sort_by = 'delivery' and v_sort_direction = 'desc' then eb.expected_delivery_at end desc nulls last,
          case when v_sort_by = 'customer' and v_sort_direction = 'asc' then eb.customer_name end asc,
          case when v_sort_by = 'customer' and v_sort_direction = 'desc' then eb.customer_name end desc,
          case when v_sort_by = 'total' and v_sort_direction = 'asc' then eb.batch_grand_total end asc,
          case when v_sort_by = 'total' and v_sort_direction = 'desc' then eb.batch_grand_total end desc,
          case when v_sort_by = 'stage' and v_sort_direction = 'asc' then eb.overall_stage end asc,
          case when v_sort_by = 'stage' and v_sort_direction = 'desc' then eb.overall_stage end desc,
          eb.placed_at desc
      ) as page_row_order
    from eligible_batches eb
    order by page_row_order
    limit v_page_size
    offset v_offset
  ),
  paged_active_order_counts as (
    select
      o.order_batch_id,
      count(*) filter (
        where coalesce(o.status, '') <> 'cancelled'
          and coalesce(o.current_stage, '') <> 'cancelled'
      )::integer as active_order_count
    from public.orders o
    where o.order_batch_id in (select pb.order_batch_id from paged_batches pb)
    group by o.order_batch_id
  ),
  paged_orders as (
    select
      o.id,
      o.order_batch_id,
      o.order_number,
      o.service_id,
      o.service_code_snapshot,
      coalesce(o.service_name_snapshot, s.service_name, 'Service') as service_name,
      o.current_stage,
      o.status,
      o.priority,
      o.expected_delivery_at,
      o.expected_delivery_time,
      o.actual_delivery_date,
      o.delivered_at,
      o.created_at,
      o.bag_count,
      coalesce(item_stats.piece_count, 0)::integer as item_piece_count,
      coalesce(item_stats.final_total, 0)::numeric(12, 2) as item_final_total,
      coalesce(item_stats.items, '[]'::jsonb) as items,
      coalesce(pay_stats.total_paid, 0)::numeric(12, 2) as order_total_paid,
      greatest(coalesce(item_stats.final_total, 0) - coalesce(pay_stats.total_paid, 0), 0)::numeric(12, 2) as order_balance_amount,
      case
        when greatest(coalesce(item_stats.final_total, 0) - coalesce(pay_stats.total_paid, 0), 0) = 0 then 'paid'
        when coalesce(pay_stats.total_paid, 0) > 0 then 'partially_paid'
        else 'unpaid'
      end as order_payment_status,
      pay_stats.payment_method_summary as order_payment_method_summary
    from public.orders o
    join paged_batches pb on pb.order_batch_id = o.order_batch_id
    left join public.services s on s.id = o.service_id
    left join paged_active_order_counts paoc on paoc.order_batch_id = o.order_batch_id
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
    left join lateral (
      select
        coalesce(sum(p.amount), 0)::numeric(12, 2) as total_paid,
        case
          when count(distinct p.payment_method) filter (where p.payment_method is not null) = 0 then null
          when count(distinct p.payment_method) filter (where p.payment_method is not null) = 1 then max(p.payment_method)
          else 'mixed'
        end as payment_method_summary
      from public.payments p
      where (
          p.order_id = o.id
          or (
            coalesce(paoc.active_order_count, 0) = 1
            and p.order_batch_id = o.order_batch_id
            and p.order_id is null
          )
        )
        and p.is_voided = false
        and p.amount > 0
    ) pay_stats on true
  ),
  paged_order_aggs as (
    select
      po.order_batch_id,
      coalesce(sum(po.item_final_total), 0)::numeric(12, 2) as sum_item_final_total,
      coalesce(sum(po.item_piece_count), 0)::integer as total_pieces,
      case
        when count(po.id) = 0 then 1
        when count(distinct po.bag_count) = 1 then max(po.bag_count)
        else max(po.bag_count)
      end::integer as bag_count,
      coalesce(
        jsonb_agg(po.order_number order by po.created_at, po.order_number),
        '[]'::jsonb
      ) as order_ids,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'orderId', po.id,
            'orderNumber', po.order_number,
            'serviceId', po.service_id,
            'serviceCode', po.service_code_snapshot,
            'serviceName', po.service_name,
            'currentStage', po.current_stage,
            'status', po.status,
            'pieceCount', po.item_piece_count,
            'subtotal', po.item_final_total,
            'priority', po.priority,
            'expectedDeliveryAt', po.expected_delivery_at,
            'totalPaid', po.order_total_paid,
            'balanceAmount', po.order_balance_amount,
            'paymentStatus', po.order_payment_status,
            'paymentMethodSummary', po.order_payment_method_summary,
            'expectedDeliveryTime', po.expected_delivery_time,
            'actualDeliveryDate', po.actual_delivery_date,
            'deliveredAt', po.delivered_at
          )
          order by po.created_at, po.order_number
        ),
        '[]'::jsonb
      ) as services,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'orderId', po.id,
            'orderNumber', po.order_number,
            'serviceId', po.service_id,
            'serviceCode', po.service_code_snapshot,
            'serviceName', po.service_name,
            'currentStage', po.current_stage,
            'status', po.status,
            'pieceCount', po.item_piece_count,
            'subtotal', po.item_final_total,
            'priority', po.priority,
            'expectedDeliveryAt', po.expected_delivery_at,
            'totalPaid', po.order_total_paid,
            'balanceAmount', po.order_balance_amount,
            'paymentStatus', po.order_payment_status,
            'paymentMethodSummary', po.order_payment_method_summary,
            'expectedDeliveryTime', po.expected_delivery_time,
            'actualDeliveryDate', po.actual_delivery_date,
            'deliveredAt', po.delivered_at,
            'items', po.items
          )
          order by po.created_at, po.order_number
        ),
        '[]'::jsonb
      ) as service_orders
    from paged_orders po
    group by po.order_batch_id
  )
  select
    pb.order_batch_id,
    pb.placed_at,
    pb.order_date,
    pb.customer_name,
    pb.customer_mobile,
    pb.customer_address,
    pb.branch_id,
    coalesce(b.branch_name, 'Branch unavailable') as branch_name,
    pb.branch_id as origin_branch_id,
    b.branch_code as origin_branch_code,
    b.branch_name as origin_branch_name,
    pb.branch_transfer_id,
    pb.transfer_from_branch_id,
    pb.transfer_to_branch_id,
    pb.branch_transfer_status,
    pb.transfer_type,
    pb.transfer_requested_at,
    pb.transfer_approved_at,
    pb.transfer_handed_over_at,
    pb.transfer_acknowledged_at,
    pb.current_location_branch_id,
    coalesce(cl.branch_name, 'In Transit') as current_location_branch_name,
    pb.delivery_type,
    pb.expected_delivery_at,
    pb.expected_delivery_time,
    pb.notes,
    pb.overall_stage,
    pb.batch_status,
    pb.payment_status,
    pb.total_paid,
    pb.balance_amount,
    greatest(pb.batch_grand_total, coalesce(poa.sum_item_final_total, 0))::numeric(12, 2) as grand_total,
    coalesce(poa.total_pieces, 0)::integer as total_pieces,
    coalesce(poa.order_ids, '[]'::jsonb) as order_ids,
    coalesce(poa.services, '[]'::jsonb) as services,
    coalesce(poa.service_orders, '[]'::jsonb) as service_orders,
    s.summary_total_batches as total_count,
    s.summary_total_batches,
    s.summary_in_process,
    s.summary_ready,
    s.summary_pending_payment,
    coalesce(poa.bag_count, 1)::integer as bag_count
  from paged_batches pb
  cross join summarized s
  left join public.branches b on b.id = pb.branch_id
  left join public.branches cl on cl.id = pb.current_location_branch_id
  left join paged_order_aggs poa on poa.order_batch_id = pb.order_batch_id
  order by pb.page_row_order;
end;
$function$;

revoke all on function public.shopkeeper_in_process_batches(
  text, date, date, text, uuid, text, text, uuid, boolean, boolean, text, text, integer, integer
) from public, anon;

grant execute on function public.shopkeeper_in_process_batches(
  text, date, date, text, uuid, text, text, uuid, boolean, boolean, text, text, integer, integer
) to authenticated, service_role;

commit;
