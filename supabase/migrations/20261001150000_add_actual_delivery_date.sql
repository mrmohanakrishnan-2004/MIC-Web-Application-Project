-- MIC Laundry Management System
-- Store customer/business actual delivery date separately from delivered_at audit timestamp.
--
-- actual_delivery_date is the business date the customer received garments.
-- delivered_at remains the system/audit timestamp when MIC recorded delivery.

begin;

alter table public.orders
add column if not exists actual_delivery_date date;

alter table public.order_batches
add column if not exists actual_delivery_date date;

drop function if exists public.mark_service_order_delivered(uuid);
drop function if exists public.mark_order_batch_delivered(uuid);

create or replace function public.mark_service_order_delivered(
  p_order_id uuid,
  p_actual_delivery_date date default current_date
)
returns table(
  order_batch_id uuid,
  batch_status text,
  payment_status text,
  delivered_at timestamp with time zone,
  delivered_by_employee_id uuid,
  delivered_order_count integer,
  total_pieces integer
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_employee_branch public.branches;
  v_order public.orders;
  v_batch public.order_batches;
  v_delivered_at timestamptz := now();
  v_actual_delivery_date date := coalesce(p_actual_delivery_date, current_date);
  v_remaining_active_count integer := 0;
  v_order_piece_count integer := 0;
begin
  if p_order_id is null then
    raise exception 'order id required'
      using errcode = '22023';
  end if;

  if v_actual_delivery_date > current_date then
    raise exception 'actual delivery date cannot be in the future'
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

  if v_employee.role not in (
    'owner',
    'admin',
    'shopkeeper',
    'operations_manager'
  ) then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  select b.*
  into v_employee_branch
  from public.branches b
  where b.id = v_employee.branch_id
  limit 1;

  if not found then
    raise exception 'employee branch not found'
      using errcode = 'P0001';
  end if;

  if not v_employee_branch.is_active then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'service order not found'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id is null then
    raise exception 'service order batch missing'
      using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_order.order_batch_id::text, 0)
  );

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_order.order_batch_id
  for update;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  -- Cross-branch delivery is intentionally allowed.
  -- Employee must still belong to an active MIC branch.

  if v_batch.cancelled_at is not null
     or v_batch.status not in ('confirmed', 'partially_completed') then
    raise exception 'order batch is not deliverable'
      using errcode = 'P0001';
  end if;

  if v_order.cancelled_at is not null
     or v_order.status = 'cancelled'
     or v_order.current_stage = 'cancelled' then
    raise exception 'service order is not deliverable'
      using errcode = 'P0001';
  end if;

  if v_order.delivered_at is not null
     or v_order.status = 'delivered'
     or v_order.current_stage = 'delivered' then
    raise exception 'service order already delivered'
      using errcode = 'P0001';
  end if;

  if coalesce(v_order.current_stage, '') <> 'ready' then
    raise exception 'service order is not ready for delivery'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(oi.quantity), 0)::integer
  into v_order_piece_count
  from public.order_items oi
  where oi.order_id = v_order.id;

  update public.orders o
  set
    current_stage = 'delivered',
    status = 'delivered',
    delivered_at = v_delivered_at,
    actual_delivery_date = v_actual_delivery_date,
    delivered_by_employee_id = v_employee.id,
    updated_at = v_delivered_at
  where o.id = v_order.id;

  select count(*)::integer
  into v_remaining_active_count
  from public.orders o
  where o.order_batch_id = v_batch.id
    and o.cancelled_at is null
    and coalesce(o.status, '') <> 'cancelled'
    and not (
      o.status in ('delivered', 'completed')
      or o.current_stage in ('delivered', 'completed')
      or o.delivered_at is not null
    );

  if v_remaining_active_count = 0 then
    update public.order_batches ob
    set
      status = 'completed',
      delivered_at = v_delivered_at,
      actual_delivery_date = v_actual_delivery_date,
      delivered_by_employee_id = v_employee.id,
      delivered_branch_id = v_employee.branch_id,
      updated_at = v_delivered_at
    where ob.id = v_batch.id
    returning * into v_batch;
  else
    update public.order_batches ob
    set
      status = 'partially_completed',
      updated_at = v_delivered_at
    where ob.id = v_batch.id
    returning * into v_batch;
  end if;

  return query
  select
    v_batch.id,
    v_batch.status,
    v_batch.payment_status,
    v_delivered_at,
    v_employee.id,
    1::integer,
    v_order_piece_count;
end;
$function$;

create or replace function public.mark_order_batch_delivered(
  p_order_batch_id uuid,
  p_actual_delivery_date date default current_date
)
returns table(
  order_batch_id uuid,
  batch_status text,
  payment_status text,
  delivered_at timestamp with time zone,
  delivered_by_employee_id uuid,
  delivered_order_count integer,
  total_pieces integer
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_employee_branch public.branches;
  v_batch public.order_batches;
  v_delivered_at timestamptz := now();
  v_actual_delivery_date date := coalesce(p_actual_delivery_date, current_date);
  v_order_count integer;
begin
  if p_order_batch_id is null then
    raise exception 'order batch id required'
      using errcode = '22023';
  end if;

  if v_actual_delivery_date > current_date then
    raise exception 'actual delivery date cannot be in the future'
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

  if v_employee.role not in (
    'owner',
    'admin',
    'shopkeeper',
    'operations_manager'
  ) then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  select b.*
  into v_employee_branch
  from public.branches b
  where b.id = v_employee.branch_id
  limit 1;

  if not found then
    raise exception 'employee branch not found'
      using errcode = 'P0001';
  end if;

  if not v_employee_branch.is_active then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_order_batch_id::text, 0)
  );

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_order_batch_id
  for update;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  -- Cross-branch delivery is intentionally allowed.
  -- Employee must still belong to an active MIC branch.

  if v_batch.cancelled_at is not null
     or v_batch.status <> 'confirmed' then
    raise exception 'order batch is not deliverable'
      using errcode = 'P0001';
  end if;

  if v_batch.delivered_at is not null
     or exists (
       select 1
       from public.orders o
       where o.order_batch_id = v_batch.id
         and (
           o.status = 'delivered'
           or o.current_stage = 'delivered'
           or o.delivered_at is not null
         )
     ) then
    raise exception 'order already delivered'
      using errcode = 'P0001';
  end if;

  select count(*)::integer
  into v_order_count
  from public.orders o
  where o.order_batch_id = v_batch.id
    and o.cancelled_at is null;

  if v_order_count = 0 then
    raise exception 'order batch has no service orders'
      using errcode = 'P0001';
  end if;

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
      and coalesce(o.current_stage, '') <> 'ready'
  ) then
    raise exception 'order is not ready for delivery'
      using errcode = 'P0001';
  end if;

  update public.orders o
  set
    current_stage = 'delivered',
    status = 'delivered',
    delivered_at = v_delivered_at,
    actual_delivery_date = v_actual_delivery_date,
    delivered_by_employee_id = v_employee.id,
    updated_at = v_delivered_at
  where o.order_batch_id = v_batch.id
    and o.cancelled_at is null;

  update public.order_batches ob
  set
    delivered_at = v_delivered_at,
    actual_delivery_date = v_actual_delivery_date,
    delivered_by_employee_id = v_employee.id,
    delivered_branch_id = v_employee.branch_id,
    updated_at = v_delivered_at
  where ob.id = v_batch.id
  returning * into v_batch;

  return query
  select
    v_batch.id,
    v_batch.status,
    v_batch.payment_status,
    v_batch.delivered_at,
    v_batch.delivered_by_employee_id,
    v_order_count,
    v_batch.total_pieces;
end;
$function$;

revoke execute on function public.mark_service_order_delivered(uuid, date) from public;
revoke execute on function public.mark_service_order_delivered(uuid, date) from anon;
grant execute on function public.mark_service_order_delivered(uuid, date) to authenticated;

revoke execute on function public.mark_order_batch_delivered(uuid, date) from public;
revoke execute on function public.mark_order_batch_delivered(uuid, date) from anon;
grant execute on function public.mark_order_batch_delivered(uuid, date) to authenticated;

commit;
