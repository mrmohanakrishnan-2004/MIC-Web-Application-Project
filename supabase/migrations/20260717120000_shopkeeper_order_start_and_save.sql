-- Shopkeeper order workflow v3: start order first, then save/confirm line items.
-- Uses the existing branch-safe order numbering and current schema.

create or replace function public.start_shopkeeper_order(
  p_customer_id uuid,
  p_source_type text default 'walk_in',
  p_delivery_type text default 'self_pickup',
  p_priority text default 'normal',
  p_expected_delivery_at timestamptz default null,
  p_expected_delivery_time time default null,
  p_stain_count integer default 0,
  p_notes text default null
)
returns table (
  order_id uuid,
  order_number text,
  customer_id uuid,
  branch_id uuid,
  item_count integer,
  grand_total numeric,
  current_stage text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_branch_id uuid;
  v_order_id uuid;
  v_order_number text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
    and e.role in ('shopkeeper', 'owner', 'admin')
  limit 1;

  if not found then
    raise exception 'Employee profile is not authorized for order creation';
  end if;

  v_branch_id := v_employee.branch_id;
  if v_branch_id is null then
    raise exception 'Employee is not assigned to a branch';
  end if;

  if not exists (
    select 1
    from public.customers c
    where c.id = p_customer_id
  ) then
    raise exception 'Customer not found';
  end if;

  if p_source_type not in ('walk_in', 'home_pickup', 'branch') then
    raise exception 'Invalid source type';
  end if;

  if p_priority not in ('normal', 'urgent') then
    raise exception 'Invalid priority';
  end if;

  if p_delivery_type is null or btrim(p_delivery_type) = '' then
    raise exception 'Delivery type is required';
  end if;

  if coalesce(p_stain_count, 0) < 0 then
    raise exception 'Stain count cannot be negative';
  end if;

  v_order_id := gen_random_uuid();
  v_order_number := public.next_branch_order_number(v_branch_id);

  insert into public.orders (
    id,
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
    priority,
    stain_count,
    notes
  )
  values (
    v_order_id,
    v_order_number,
    v_branch_id,
    p_customer_id,
    v_employee.id,
    0,
    0,
    0,
    0,
    0,
    0,
    'received',
    'draft',
    p_delivery_type,
    p_expected_delivery_at,
    p_expected_delivery_time,
    p_source_type,
    p_priority,
    coalesce(p_stain_count, 0),
    nullif(btrim(p_notes), '')
  );

  order_id := v_order_id;
  order_number := v_order_number;
  customer_id := p_customer_id;
  branch_id := v_branch_id;
  item_count := 0;
  grand_total := 0;
  current_stage := 'received';
  return next;
end;
$$;

create or replace function public.save_shopkeeper_order_items(
  p_order_id uuid,
  p_items jsonb,
  p_confirm boolean default false,
  p_notes text default null,
  p_expected_delivery_at timestamptz default null,
  p_expected_delivery_time time default null,
  p_source_type text default null,
  p_delivery_type text default null,
  p_priority text default null,
  p_stain_count integer default null
)
returns table (
  order_id uuid,
  order_number text,
  customer_id uuid,
  branch_id uuid,
  item_count integer,
  grand_total numeric,
  current_stage text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_order public.orders;
  v_initial_stage record;
  v_item record;
  v_item_name text;
  v_service_name text;
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
  v_total_count integer := 0;
  v_subtotal numeric(12,2) := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
    and e.role in ('shopkeeper', 'owner', 'admin')
  limit 1;

  if not found then
    raise exception 'Employee profile is not authorized for order creation';
  end if;

  select *
  into v_order
  from public.orders o
  where o.id = p_order_id;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_employee.role = 'shopkeeper' and v_order.branch_id <> v_employee.branch_id then
    raise exception 'Shopkeeper cannot access another branch';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Cancelled orders cannot be updated';
  end if;

  delete from public.order_items
  where order_id = p_order_id;

  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items payload must be an array';
  end if;

  if p_items is not null then
    for v_item in
      select *
      from jsonb_to_recordset(p_items) as x(
        garment_item_id uuid,
        custom_item_name text,
        service_id uuid,
        quantity integer,
        unit_price numeric,
        notes text,
        is_custom boolean
      )
    loop
      if v_item.quantity is null or v_item.quantity <= 0 then
        raise exception 'Every order-item quantity must be greater than zero';
      end if;

      v_item_name := null;
      v_service_name := '';
      v_unit_price := null;

      if coalesce(v_item.is_custom, false) then
        if v_item.garment_item_id is not null then
          raise exception 'Custom items must not contain garment_item_id';
        end if;

        if v_item.custom_item_name is null or btrim(v_item.custom_item_name) = '' then
          raise exception 'Custom item name is required';
        end if;

        if v_item.unit_price is null or v_item.unit_price < 0 then
          raise exception 'Custom item price is invalid';
        end if;

        v_item_name := btrim(v_item.custom_item_name);
        v_unit_price := round(v_item.unit_price::numeric, 2);

        if v_item.service_id is not null then
          select s.service_name
          into v_service_name
          from public.services s
          where s.id = v_item.service_id
            and s.is_active = true;

          if not found then
            raise exception 'Invalid service for custom item';
          end if;
        end if;
      else
        if v_item.garment_item_id is null then
          raise exception 'Garment item is required';
        end if;

        if v_item.service_id is null then
          raise exception 'Service is required';
        end if;

        select
          gi.item_name,
          s.service_name,
          sp.price
        into
          v_item_name,
          v_service_name,
          v_unit_price
        from public.garment_items gi
        join public.services s
          on s.id = v_item.service_id
         and s.is_active = true
        join public.service_prices sp
          on sp.branch_id = v_order.branch_id
         and sp.garment_item_id = gi.id
         and sp.service_id = s.id
         and sp.is_active = true
        where gi.id = v_item.garment_item_id
          and gi.is_active = true;

        if not found then
          raise exception 'Active garment, service, or branch price is not configured';
        end if;
      end if;

      v_line_total := round(v_unit_price * v_item.quantity, 2);
      v_total_count := v_total_count + v_item.quantity;
      v_subtotal := v_subtotal + v_line_total;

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
        custom_notes
      )
      values (
        p_order_id,
        case when coalesce(v_item.is_custom, false) then null else v_item.garment_item_id end,
        v_item.service_id,
        v_item_name,
        coalesce(v_service_name, ''),
        v_item.quantity,
        v_unit_price,
        v_line_total,
        coalesce(v_item.is_custom, false),
        nullif(btrim(v_item.notes), '')
      );
    end loop;
  end if;

  update public.orders
  set
    total_dress_count = v_total_count,
    subtotal = v_subtotal,
    total_amount = v_subtotal,
    balance_amount = v_subtotal,
    status = case when p_confirm then 'active' else 'draft' end,
    notes = coalesce(nullif(btrim(p_notes), ''), notes),
    expected_delivery_at = coalesce(p_expected_delivery_at, expected_delivery_at),
    expected_delivery_time = coalesce(p_expected_delivery_time, expected_delivery_time),
    source_type = coalesce(p_source_type, source_type),
    delivery_type = coalesce(p_delivery_type, delivery_type),
    priority = coalesce(p_priority, priority),
    stain_count = coalesce(p_stain_count, stain_count)
  where id = p_order_id;

  if p_confirm then
    if v_total_count = 0 then
      raise exception 'At least one order item is required to confirm the order';
    end if;

    select os.*
    into v_initial_stage
    from public.operation_stages os
    where os.is_active = true
    order by os.display_order nulls last
    limit 1;

    if not found then
      raise exception 'No initial stage is configured';
    end if;

    insert into public.order_stage_history (
      order_id,
      stage_id,
      started_at,
      assigned_staff_id,
      garment_count,
      notes,
      created_by
    )
    values (
      p_order_id,
      v_initial_stage.id,
      now(),
      null,
      v_total_count,
      'Initial order stage created',
      v_employee.id
    )
    on conflict do nothing;

    insert into public.sorting_tagging_queue (
      order_id,
      current_task,
      queue_position,
      priority,
      status,
      created_at
    )
    select
      p_order_id,
      'waiting_sorting',
      null,
      case when coalesce(p_priority, v_order.priority) = 'urgent' then 'urgent' else 'normal' end,
      'waiting',
      now()
    where not exists (
      select 1
      from public.sorting_tagging_queue stq
      where stq.order_id = p_order_id
    );
  end if;

  return query
  select
    o.id,
    o.order_number,
    o.customer_id,
    o.branch_id,
    o.total_dress_count,
    o.total_amount,
    o.current_stage
  from public.orders o
  where o.id = p_order_id;
end;
$$;

revoke all on function public.start_shopkeeper_order(uuid, text, text, text, timestamptz, time, integer, text) from public;
revoke all on function public.start_shopkeeper_order(uuid, text, text, text, timestamptz, time, integer, text) from anon;
revoke all on function public.start_shopkeeper_order(uuid, text, text, text, timestamptz, time, integer, text) from authenticated;
revoke all on function public.save_shopkeeper_order_items(uuid, jsonb, boolean, text, timestamptz, time, text, text, text, integer) from public;
revoke all on function public.save_shopkeeper_order_items(uuid, jsonb, boolean, text, timestamptz, time, text, text, text, integer) from anon;
revoke all on function public.save_shopkeeper_order_items(uuid, jsonb, boolean, text, timestamptz, time, text, text, text, integer) from authenticated;

grant execute on function public.start_shopkeeper_order(uuid, text, text, text, timestamptz, time, integer, text) to authenticated;
grant execute on function public.save_shopkeeper_order_items(uuid, jsonb, boolean, text, timestamptz, time, text, text, text, integer) to authenticated;
