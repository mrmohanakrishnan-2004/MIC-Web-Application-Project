-- Shopkeeper Phase 2: draft/confirm order workflow with branch-safe order numbers.
-- Corrected version:
--   1. Required RPC parameters appear before optional/default parameters.
--   2. Non-custom prices are read from service_prices instead of trusting React.
--   3. Custom-item insertion no longer cross-joins garment_items.
--   4. Direct access to the internal order-number generator is revoked.
--   5. Sorting queue insertion does not require an ON CONFLICT constraint.

do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'branches'
      and column_name = 'order_prefix'
  ) then
    alter table public.branches
      add column order_prefix text;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'source_type'
  ) then
    alter table public.orders
      add column source_type text not null default 'walk_in'
      check (source_type in ('walk_in', 'home_pickup', 'branch'));
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'priority'
  ) then
    alter table public.orders
      add column priority text not null default 'normal'
      check (priority in ('normal', 'urgent'));
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'stain_count'
  ) then
    alter table public.orders
      add column stain_count integer not null default 0
      check (stain_count >= 0);
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'expected_delivery_time'
  ) then
    alter table public.orders
      add column expected_delivery_time time;
  end if;
end
$$;

create table if not exists public.branch_order_counters (
  branch_id uuid primary key references public.branches(id) on delete cascade,
  next_sequence bigint not null default 1 check (next_sequence > 0),
  updated_at timestamptz not null default now()
);

create or replace function public.update_branch_order_counter_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'branch_order_counters_update_updated_at'
      and tgrelid = 'public.branch_order_counters'::regclass
  ) then
    create trigger branch_order_counters_update_updated_at
    before update on public.branch_order_counters
    for each row
    execute function public.update_branch_order_counter_updated_at();
  end if;
end
$$;

do $$
declare
  v_index integer := 1;
  v_branch record;
begin
  for v_branch in
    select id, order_prefix
    from public.branches
    order by is_main_branch desc, created_at, branch_name
  loop
    if v_branch.order_prefix is null or btrim(v_branch.order_prefix) = '' then
      update public.branches
      set order_prefix = 'MIC' || v_index::text
      where id = v_branch.id;
    end if;

    insert into public.branch_order_counters (branch_id, next_sequence)
    values (v_branch.id, 1)
    on conflict (branch_id) do nothing;

    v_index := v_index + 1;
  end loop;
end
$$;

create unique index if not exists branches_order_prefix_unique_idx
  on public.branches (upper(order_prefix))
  where order_prefix is not null and btrim(order_prefix) <> '';

create or replace function public.next_branch_order_number(p_branch_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefix text;
  v_sequence bigint;
begin
  select btrim(b.order_prefix)
  into v_prefix
  from public.branches b
  where b.id = p_branch_id;

  if not found then
    raise exception 'Branch not found';
  end if;

  if v_prefix is null or v_prefix = '' then
    raise exception 'Order prefix is not configured for branch %', p_branch_id;
  end if;

  insert into public.branch_order_counters (branch_id, next_sequence)
  values (p_branch_id, 2)
  on conflict (branch_id)
  do update
    set next_sequence = public.branch_order_counters.next_sequence + 1
  returning next_sequence - 1
  into v_sequence;

  return v_prefix || '-' || lpad(v_sequence::text, 5, '0');
end;
$$;

create or replace function public.shopkeeper_active_services(p_branch_id uuid)
returns table (
  id uuid,
  service_code text,
  service_name text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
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
    raise exception 'Employee profile is not authorized';
  end if;

  if v_employee.role = 'shopkeeper' and p_branch_id <> v_employee.branch_id then
    raise exception 'Shopkeeper cannot access another branch';
  end if;

  return query
  select s.id, s.service_code, s.service_name
  from public.services s
  where s.is_active = true
  order by s.service_name;
end;
$$;

create or replace function public.shopkeeper_garments_by_category(
  p_branch_id uuid default null
)
returns table (
  id uuid,
  item_code text,
  item_name text,
  category text,
  display_order integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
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
    raise exception 'Employee profile is not authorized';
  end if;

  if v_employee.role = 'shopkeeper'
     and p_branch_id is not null
     and p_branch_id <> v_employee.branch_id then
    raise exception 'Shopkeeper cannot access another branch';
  end if;

  return query
  select
    gi.id,
    gi.item_code,
    gi.item_name,
    gi.category,
    gi.display_order
  from public.garment_items gi
  where gi.is_active = true
  order by gi.category, gi.display_order, gi.item_name;
end;
$$;

create or replace function public.shopkeeper_branch_service_prices(p_branch_id uuid)
returns table (
  branch_id uuid,
  garment_item_id uuid,
  service_id uuid,
  price numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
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
    raise exception 'Employee profile is not authorized';
  end if;

  if v_employee.role = 'shopkeeper' and p_branch_id <> v_employee.branch_id then
    raise exception 'Shopkeeper cannot access another branch';
  end if;

  return query
  select
    sp.branch_id,
    sp.garment_item_id,
    sp.service_id,
    sp.price
  from public.service_prices sp
  where sp.is_active = true
    and sp.branch_id = p_branch_id;
end;
$$;

-- Required parameters come first.
-- Optional parameters with DEFAULT values come last.
create or replace function public.create_shopkeeper_order(
  p_customer_id uuid,
  p_source_type text,
  p_delivery_type text,
  p_priority text,
  p_expected_delivery_at timestamptz,
  p_items jsonb,
  p_expected_delivery_time time default null,
  p_stain_count integer default 0,
  p_notes text default null,
  p_save_as_draft boolean default false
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
  v_total_count integer := 0;
  v_subtotal numeric(12,2) := 0;
  v_initial_stage record;
  v_item record;
  v_item_name text;
  v_service_name text;
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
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

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one order item is required';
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
    case when p_save_as_draft then 'draft' else 'active' end,
    p_delivery_type,
    p_expected_delivery_at,
    p_expected_delivery_time,
    p_source_type,
    p_priority,
    coalesce(p_stain_count, 0),
    nullif(btrim(p_notes), '')
  );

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

      if v_item.custom_item_name is null
         or btrim(v_item.custom_item_name) = '' then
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
        on sp.branch_id = v_branch_id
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
    v_subtotal := v_subtotal + v_line_total;
    v_total_count := v_total_count + v_item.quantity;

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
      v_order_id,
      case
        when coalesce(v_item.is_custom, false) then null
        else v_item.garment_item_id
      end,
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

  update public.orders
  set total_dress_count = v_total_count,
      subtotal = v_subtotal,
      total_amount = v_subtotal,
      balance_amount = v_subtotal
  where id = v_order_id;

  if not p_save_as_draft then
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
      v_order_id,
      v_initial_stage.id,
      now(),
      null,
      v_total_count,
      'Initial order stage created',
      v_employee.id
    );

    insert into public.sorting_tagging_queue (
      order_id,
      current_task,
      queue_position,
      priority,
      status,
      created_at
    )
    select
      v_order_id,
      'waiting_sorting',
      null,
      case when p_priority = 'urgent' then 'urgent' else 'normal' end,
      'waiting',
      now()
    where not exists (
      select 1
      from public.sorting_tagging_queue stq
      where stq.order_id = v_order_id
    );
  end if;

  order_id := v_order_id;
  order_number := v_order_number;
  customer_id := p_customer_id;
  branch_id := v_branch_id;
  item_count := v_total_count;
  grand_total := v_subtotal;
  current_stage := 'received';

  return next;
end;
$$;

create or replace function public.fetch_order_by_number(p_order_number text)
returns table (
  id uuid,
  order_number text,
  branch_id uuid,
  customer_id uuid,
  total_dress_count integer,
  total_amount numeric,
  current_stage text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
  limit 1;

  if not found then
    raise exception 'Employee profile is not authorized';
  end if;

  return query
  select
    o.id,
    o.order_number,
    o.branch_id,
    o.customer_id,
    o.total_dress_count,
    o.total_amount,
    o.current_stage,
    o.status,
    o.created_at
  from public.orders o
  where o.order_number = upper(btrim(p_order_number))
    and (
      v_employee.role in ('owner', 'admin', 'operations_manager')
      or o.branch_id = v_employee.branch_id
    );
end;
$$;

grant usage on schema public to authenticated;

-- Internal helper: authenticated users must not call this directly.
revoke all on function public.next_branch_order_number(uuid) from public;
revoke all on function public.next_branch_order_number(uuid) from anon;
revoke all on function public.next_branch_order_number(uuid) from authenticated;

grant execute on function public.shopkeeper_active_services(uuid)
  to authenticated;

grant execute on function public.shopkeeper_garments_by_category(uuid)
  to authenticated;

grant execute on function public.shopkeeper_branch_service_prices(uuid)
  to authenticated;

grant execute on function public.create_shopkeeper_order(
  uuid,
  text,
  text,
  text,
  timestamptz,
  jsonb,
  time,
  integer,
  text,
  boolean
) to authenticated;

grant execute on function public.fetch_order_by_number(text)
  to authenticated;