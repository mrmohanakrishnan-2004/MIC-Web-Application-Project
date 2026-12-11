-- Track the actual MIC branch where an order batch is delivered.
-- Existing delivered orders remain NULL; no historical branch is guessed.

begin;

alter table public.order_batches
add column if not exists delivered_branch_id uuid;

alter table public.order_batches
drop constraint if exists order_batches_delivered_branch_id_fkey;

alter table public.order_batches
add constraint order_batches_delivered_branch_id_fkey
foreign key (delivered_branch_id)
references public.branches(id);


create or replace function public.mark_order_batch_delivered(
  p_order_batch_id uuid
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
  v_order_count integer;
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

  if coalesce(v_batch.payment_status, 'unpaid') <> 'paid'
     or coalesce(v_batch.balance_amount, 0) > 0 then
    raise exception 'This order must be fully paid before delivery.'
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
    delivered_by_employee_id = v_employee.id,
    updated_at = v_delivered_at
  where o.order_batch_id = v_batch.id
    and o.cancelled_at is null;

  update public.order_batches ob
  set
    delivered_at = v_delivered_at,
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

commit;