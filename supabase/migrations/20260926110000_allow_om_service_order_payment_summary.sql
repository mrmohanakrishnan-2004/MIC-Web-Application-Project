begin;

create or replace function public.get_service_order_payment_summary(
  p_order_id uuid
)
returns table (
  order_id uuid,
  order_batch_id uuid,
  order_number text,
  customer_id uuid,
  customer_name text,
  customer_mobile text,
  branch_id uuid,
  branch_code text,
  branch_name text,
  batch_status text,
  order_status text,
  current_stage text,
  service_id uuid,
  service_code text,
  service_name text,
  service_total numeric,
  total_paid numeric,
  balance_amount numeric,
  payment_status text,
  payment_count integer,
  payments jsonb
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_employee_branch public.branches;
  v_order public.orders;
  v_batch public.order_batches;
  v_batch_branch public.branches;
  v_service_total numeric(12, 2);
  v_total_paid numeric(12, 2);
  v_balance_amount numeric(12, 2);
  v_payment_status text;
  v_active_service_order_count integer;
  v_om_can_view boolean := false;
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
  limit 1;

  if not found then
    raise exception 'employee profile not found'
      using errcode = 'P0001';
  end if;

  if not v_employee.is_active then
    raise exception 'inactive employee'
      using errcode = 'P0001';
  end if;

  if v_employee.role not in ('owner', 'admin', 'shopkeeper', 'operations_manager') then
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
  where o.id = p_order_id;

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
  where ob.id = v_order.order_batch_id;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  if v_employee.role = 'operations_manager' then
    select exists (
      select 1
      from public.operations_manager_orders_view omv
      where omv.order_id = v_order.id
    )
    into v_om_can_view;

    if not v_om_can_view then
      raise exception 'branch access denied'
        using errcode = '42501';
    end if;
  elsif v_batch.branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  select b.*
  into v_batch_branch
  from public.branches b
  where b.id = v_batch.branch_id
  limit 1;

  if not found or not v_batch_branch.is_active then
    raise exception 'batch branch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.status not in ('confirmed', 'partially_completed', 'completed') then
    raise exception 'order batch is not payable'
      using errcode = 'P0001';
  end if;

  if v_order.status = 'cancelled'
     or v_order.current_stage = 'cancelled' then
    raise exception 'service order is cancelled'
      using errcode = 'P0001';
  end if;

  v_service_total := (
    case
      when coalesce(v_order.final_total, 0) > 0 then v_order.final_total
      else coalesce(v_order.total_amount, 0)
    end
  )::numeric(12, 2);

  if v_service_total < 0 then
    raise exception 'invalid service order total'
      using errcode = 'P0001';
  end if;

  select count(*)::integer
  into v_active_service_order_count
  from public.orders o
  where o.order_batch_id = v_batch.id
    and coalesce(o.status, '') <> 'cancelled'
    and coalesce(o.current_stage, '') <> 'cancelled';

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_total_paid
  from public.payments p
  where (
      p.order_id = v_order.id
      or (
        v_active_service_order_count = 1
        and p.order_batch_id = v_batch.id
        and p.order_id is null
      )
    )
    and p.is_voided = false;

  if v_total_paid > v_service_total then
    raise exception 'service payment totals exceed service total'
      using errcode = 'P0001';
  end if;

  v_balance_amount := greatest(v_service_total - v_total_paid, 0)::numeric(12, 2);
  v_payment_status := case
    when v_balance_amount = 0 then 'paid'
    when v_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  return query
  with payment_history as (
    select
      p.id,
      p.amount,
      p.payment_method,
      p.transaction_reference,
      p.notes,
      p.client_request_id,
      p.paid_at,
      p.received_by_employee_id,
      received_by.employee_name as received_by_employee_name,
      p.branch_id,
      p.is_voided,
      p.voided_at,
      p.voided_by_employee_id,
      voided_by.employee_name as voided_by_employee_name,
      p.void_reason,
      p.created_at
    from public.payments p
    left join public.employees received_by
      on received_by.id = p.received_by_employee_id
    left join public.employees voided_by
      on voided_by.id = p.voided_by_employee_id
    where (
        p.order_id = v_order.id
        or (
          v_active_service_order_count = 1
          and p.order_batch_id = v_batch.id
          and p.order_id is null
        )
      )
  ),
  payment_json as (
    select
      count(*)::integer as payment_count,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'payment_id', ph.id,
            'amount', ph.amount,
            'payment_method', ph.payment_method,
            'transaction_reference', ph.transaction_reference,
            'notes', ph.notes,
            'client_request_id', ph.client_request_id,
            'paid_at', ph.paid_at,
            'received_by_employee_id', ph.received_by_employee_id,
            'received_by_employee_name', ph.received_by_employee_name,
            'branch_id', ph.branch_id,
            'is_voided', ph.is_voided,
            'voided_at', ph.voided_at,
            'voided_by_employee_id', ph.voided_by_employee_id,
            'voided_by_employee_name', ph.voided_by_employee_name,
            'void_reason', ph.void_reason,
            'created_at', ph.created_at
          )
          order by ph.paid_at asc, ph.created_at asc, ph.id asc
        ),
        '[]'::jsonb
      ) as payments
    from payment_history ph
  )
  select
    v_order.id,
    v_batch.id,
    v_order.order_number,
    c.id,
    c.customer_name,
    c.mobile,
    v_batch.branch_id,
    v_batch_branch.branch_code,
    v_batch_branch.branch_name,
    v_batch.status,
    v_order.status,
    v_order.current_stage,
    v_order.service_id,
    v_order.service_code_snapshot,
    coalesce(v_order.service_name_snapshot, 'Service'),
    v_service_total,
    v_total_paid,
    v_balance_amount,
    v_payment_status,
    pj.payment_count,
    pj.payments
  from public.customers c
  cross join payment_json pj
  where c.id = v_batch.customer_id;
end;
$$;

comment on function public.get_service_order_payment_summary(uuid) is
  'Returns authoritative payment totals and payment history for one service order. Operations Managers may read only service orders visible through operations_manager_orders_view.';

revoke all on function public.get_service_order_payment_summary(uuid) from public;
revoke all on function public.get_service_order_payment_summary(uuid) from anon;
grant execute on function public.get_service_order_payment_summary(uuid) to authenticated;

commit;
