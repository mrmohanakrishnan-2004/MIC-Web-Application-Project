-- =========================================================
-- MIC Laundry Management System
-- Phase 1 - Service-order scoped payments
--
-- Purpose:
-- Adds optional service-order ownership to payment ledger rows and
-- introduces service-order payment RPCs while preserving the existing
-- batch-level payment RPCs and historical batch-level payments.
--
-- Important:
-- - Existing payments remain order_id NULL.
-- - No historical payment backfill or allocation is attempted.
-- - Batch totals remain aggregate/customer-visit totals.
-- - Delivery/status/stage behavior is not changed.
-- =========================================================

begin;

alter table public.payments
  add column if not exists order_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'payments_order_id_fkey'
      and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_order_id_fkey
      foreign key (order_id)
      references public.orders(id)
      on delete restrict;
  end if;
end;
$$;

comment on column public.payments.order_id is
  'Optional service order that this payment belongs to. NULL preserves legacy batch-level payments and must not be auto-allocated.';

create index if not exists payments_order_id_idx
  on public.payments(order_id);

create index if not exists payments_order_id_paid_at_active_idx
  on public.payments(order_id, paid_at desc)
  where order_id is not null
    and is_voided = false;

-- =========================================================
-- Service-order payment summary
-- =========================================================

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

  if v_employee.role not in ('owner', 'admin', 'shopkeeper') then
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

  if v_batch.branch_id <> v_employee.branch_id then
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
  'Returns authoritative payment totals and payment history for one service order. Legacy batch-level payments with order_id NULL are not included as service payments.';

revoke all on function public.get_service_order_payment_summary(uuid) from public;
revoke all on function public.get_service_order_payment_summary(uuid) from anon;
grant execute on function public.get_service_order_payment_summary(uuid) to authenticated;

-- =========================================================
-- Record service-order payment
-- =========================================================

create or replace function public.record_service_order_payment(
  p_order_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_client_request_id text,
  p_transaction_reference text default null::text,
  p_notes text default null::text,
  p_paid_at timestamp with time zone default now()
)
returns table(
  payment_id uuid,
  order_id uuid,
  order_batch_id uuid,
  amount numeric,
  payment_method text,
  transaction_reference text,
  notes text,
  client_request_id text,
  paid_at timestamp with time zone,
  received_by_employee_id uuid,
  branch_id uuid,
  service_total numeric,
  service_total_paid numeric,
  service_balance_amount numeric,
  service_payment_status text,
  batch_grand_total numeric,
  batch_total_paid numeric,
  batch_balance_amount numeric,
  batch_payment_status text,
  is_duplicate boolean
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
  v_batch_branch public.branches;
  v_payment public.payments;
  v_existing_payment public.payments;
  v_amount numeric(12, 2);
  v_payment_method text;
  v_client_request_id text;
  v_transaction_reference text;
  v_notes text;
  v_paid_at timestamptz;
  v_service_total numeric(12, 2);
  v_service_total_paid numeric(12, 2);
  v_service_balance numeric(12, 2);
  v_service_payment_status text;
  v_batch_total_paid numeric(12, 2);
  v_batch_balance numeric(12, 2);
  v_batch_payment_status text;
  v_active_service_order_count integer;
  v_active_legacy_batch_paid numeric(12, 2);
begin
  if p_order_id is null then
    raise exception 'order id required'
      using errcode = '22023';
  end if;

  if p_amount is null then
    raise exception 'payment amount required'
      using errcode = '22023';
  end if;

  if p_amount::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'invalid payment amount'
      using errcode = '22023';
  end if;

  if p_amount <= 0 then
    raise exception 'payment amount must be greater than zero'
      using errcode = '22023';
  end if;

  if p_amount <> round(p_amount, 2) then
    raise exception 'payment amount has too many decimal places'
      using errcode = '22023';
  end if;

  v_amount := round(p_amount::numeric, 2);
  v_payment_method := lower(btrim(coalesce(p_payment_method, '')));

  if v_payment_method = '' then
    raise exception 'payment method required'
      using errcode = '22023';
  end if;

  if v_payment_method not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
    raise exception 'invalid payment method'
      using errcode = '22023';
  end if;

  v_client_request_id := nullif(btrim(coalesce(p_client_request_id, '')), '');

  if v_client_request_id is null then
    raise exception 'client request id required'
      using errcode = '22023';
  end if;

  v_transaction_reference := nullif(btrim(coalesce(p_transaction_reference, '')), '');
  v_notes := nullif(btrim(coalesce(p_notes, '')), '');
  v_paid_at := p_paid_at;

  if v_paid_at is null then
    raise exception 'paid_at required'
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

  perform pg_advisory_xact_lock(hashtextextended(v_order.order_batch_id::text, 0));

  select o.*
  into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'service order not found'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_order.order_batch_id
  for update;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.cancelled_at is not null
     or v_batch.status = 'cancelled'
     or v_order.status = 'cancelled'
     or v_order.current_stage = 'cancelled' then
    raise exception 'order batch or service order is cancelled'
      using errcode = 'P0001';
  end if;

  if v_batch.status not in ('confirmed', 'partially_completed', 'completed') then
    raise exception 'order batch is not payable'
      using errcode = 'P0001';
  end if;

  -- Cross-branch payment is intentionally allowed here, matching the
  -- current batch payment RPC. The collecting employee must still belong
  -- to an active MIC branch, and the ledger records that branch.

  select b.*
  into v_batch_branch
  from public.branches b
  where b.id = v_batch.branch_id
  limit 1;

  if not found or not v_batch_branch.is_active then
    raise exception 'batch branch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.grand_total is null or v_batch.grand_total < 0 then
    raise exception 'invalid batch grand total'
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
  into v_active_legacy_batch_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.order_id is null
    and p.is_voided = false
    and p.amount > 0;

  if v_active_service_order_count > 1
     and v_active_legacy_batch_paid > 0 then
    raise exception 'Existing batch-level payments cannot be safely allocated to individual service orders.'
      using errcode = 'P0001';
  end if;

  select p.*
  into v_existing_payment
  from public.payments p
  where p.client_request_id = v_client_request_id
  limit 1;

  if found then
    if v_existing_payment.is_voided then
      raise exception 'idempotency key belongs to a voided payment'
        using errcode = '23505';
    end if;

    if v_existing_payment.order_batch_id <> v_batch.id
       or v_existing_payment.order_id is distinct from v_order.id
       or v_existing_payment.amount <> v_amount
       or v_existing_payment.payment_method <> v_payment_method
       or nullif(btrim(coalesce(v_existing_payment.transaction_reference, '')), '')
          is distinct from v_transaction_reference then
      raise exception 'idempotency key conflict'
        using errcode = '23505';
    end if;

    select coalesce(sum(p.amount), 0)::numeric(12, 2)
    into v_service_total_paid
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

    v_service_balance := greatest(v_service_total - v_service_total_paid, 0)::numeric(12, 2);
    v_service_payment_status := case
      when v_service_balance = 0 then 'paid'
      when v_service_total_paid > 0 then 'partially_paid'
      else 'unpaid'
    end;

    select coalesce(sum(p.amount), 0)::numeric(12, 2)
    into v_batch_total_paid
    from public.payments p
    where p.order_batch_id = v_batch.id
      and p.is_voided = false;

    v_batch_balance := greatest(v_batch.grand_total - v_batch_total_paid, 0)::numeric(12, 2);
    v_batch_payment_status := case
      when v_batch_balance = 0 then 'paid'
      when v_batch_total_paid > 0 then 'partially_paid'
      else 'unpaid'
    end;

    return query
    select
      v_existing_payment.id,
      v_order.id,
      v_existing_payment.order_batch_id,
      v_existing_payment.amount,
      v_existing_payment.payment_method,
      v_existing_payment.transaction_reference,
      v_existing_payment.notes,
      v_existing_payment.client_request_id,
      v_existing_payment.paid_at,
      v_existing_payment.received_by_employee_id,
      v_existing_payment.branch_id,
      v_service_total,
      v_service_total_paid,
      v_service_balance,
      v_service_payment_status,
      v_batch.grand_total,
      v_batch_total_paid,
      v_batch_balance,
      v_batch_payment_status,
      true;

    return;
  end if;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_service_total_paid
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

  if v_service_total_paid > v_service_total then
    raise exception 'invalid existing service payment summary'
      using errcode = 'P0001';
  end if;

  v_service_balance := greatest(v_service_total - v_service_total_paid, 0)::numeric(12, 2);

  if v_service_balance <= 0 then
    raise exception 'service order already fully paid'
      using errcode = 'P0001';
  end if;

  if v_amount > v_service_balance then
    raise exception 'payment amount exceeds outstanding service balance'
      using errcode = '22023';
  end if;

  begin
    insert into public.payments (
      order_batch_id,
      order_id,
      branch_id,
      amount,
      payment_method,
      transaction_reference,
      notes,
      client_request_id,
      received_by_employee_id,
      paid_at
    )
    values (
      v_batch.id,
      v_order.id,
      v_employee.branch_id,
      v_amount,
      v_payment_method,
      v_transaction_reference,
      v_notes,
      v_client_request_id,
      v_employee.id,
      v_paid_at
    )
    returning * into v_payment;
  exception
    when unique_violation then
      select p.*
      into v_existing_payment
      from public.payments p
      where p.client_request_id = v_client_request_id
      limit 1;

      if not found then
        raise exception 'idempotency key conflict'
          using errcode = '23505';
      end if;

      if v_existing_payment.is_voided then
        raise exception 'idempotency key belongs to a voided payment'
          using errcode = '23505';
      end if;

      if v_existing_payment.order_batch_id <> v_batch.id
         or v_existing_payment.order_id is distinct from v_order.id
         or v_existing_payment.amount <> v_amount
         or v_existing_payment.payment_method <> v_payment_method
         or nullif(btrim(coalesce(v_existing_payment.transaction_reference, '')), '')
            is distinct from v_transaction_reference then
        raise exception 'idempotency key conflict'
          using errcode = '23505';
      end if;

      v_payment := v_existing_payment;
  end;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_service_total_paid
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

  if v_service_total_paid > v_service_total then
    raise exception 'payment amount exceeds outstanding service balance'
      using errcode = '22023';
  end if;

  v_service_balance := greatest(v_service_total - v_service_total_paid, 0)::numeric(12, 2);
  v_service_payment_status := case
    when v_service_balance = 0 then 'paid'
    when v_service_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  update public.orders o
  set
    paid_amount = v_service_total_paid,
    balance_amount = v_service_balance,
    updated_at = now()
  where o.id = v_order.id
  returning * into v_order;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_batch_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  if v_batch_total_paid > v_batch.grand_total then
    raise exception 'payment totals exceed grand total'
      using errcode = 'P0001';
  end if;

  v_batch_balance := greatest(v_batch.grand_total - v_batch_total_paid, 0)::numeric(12, 2);
  v_batch_payment_status := case
    when v_batch_balance = 0 then 'paid'
    when v_batch_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  update public.order_batches ob
  set
    total_paid = v_batch_total_paid,
    balance_amount = v_batch_balance,
    payment_status = v_batch_payment_status,
    updated_at = now()
  where ob.id = v_batch.id
  returning * into v_batch;

  return query
  select
    v_payment.id,
    v_order.id,
    v_payment.order_batch_id,
    v_payment.amount,
    v_payment.payment_method,
    v_payment.transaction_reference,
    v_payment.notes,
    v_payment.client_request_id,
    v_payment.paid_at,
    v_payment.received_by_employee_id,
    v_payment.branch_id,
    v_service_total,
    v_service_total_paid,
    v_service_balance,
    v_service_payment_status,
    v_batch.grand_total,
    v_batch.total_paid,
    v_batch.balance_amount,
    v_batch.payment_status,
    false;
end;
$function$;

comment on function public.record_service_order_payment(uuid, numeric, text, text, text, text, timestamp with time zone) is
  'Records one immutable service-order scoped payment, updates selected service order paid/balance fields, and recalculates parent batch aggregate payment fields.';

revoke all on function public.record_service_order_payment(uuid, numeric, text, text, text, text, timestamp with time zone) from public;
revoke all on function public.record_service_order_payment(uuid, numeric, text, text, text, text, timestamp with time zone) from anon;
grant execute on function public.record_service_order_payment(uuid, numeric, text, text, text, text, timestamp with time zone) to authenticated;

-- =========================================================
-- Void service-order payment
-- =========================================================

create or replace function public.void_service_order_payment(
  p_payment_id uuid,
  p_void_reason text
)
returns table (
  payment_id uuid,
  order_id uuid,
  order_batch_id uuid,
  payment_amount numeric,
  payment_method text,
  client_request_id text,
  is_voided boolean,
  voided_at timestamptz,
  voided_by_employee_id uuid,
  voided_by_employee_name text,
  void_reason text,
  service_total numeric,
  service_total_paid numeric,
  service_balance_amount numeric,
  service_payment_status text,
  batch_grand_total numeric,
  batch_total_paid numeric,
  batch_balance_amount numeric,
  batch_payment_status text,
  is_already_voided boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_employee_branch public.branches;
  v_payment public.payments;
  v_order public.orders;
  v_batch public.order_batches;
  v_voided_by_employee_name text;
  v_void_reason text;
  v_void_timestamp timestamptz;
  v_service_total numeric(12, 2);
  v_service_total_paid numeric(12, 2);
  v_service_balance numeric(12, 2);
  v_service_payment_status text;
  v_batch_total_paid numeric(12, 2);
  v_batch_balance numeric(12, 2);
  v_batch_payment_status text;
  v_is_already_voided boolean := false;
  v_active_service_order_count integer;
begin
  if p_payment_id is null then
    raise exception 'payment id required'
      using errcode = '22023';
  end if;

  v_void_reason := nullif(btrim(coalesce(p_void_reason, '')), '');

  if v_void_reason is null then
    raise exception 'void reason required'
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

  if v_employee.role not in ('owner', 'admin') then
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

  select p.*
  into v_payment
  from public.payments p
  where p.id = p_payment_id
  limit 1;

  if not found then
    raise exception 'payment not found'
      using errcode = 'P0001';
  end if;

  if v_payment.order_id is null then
    raise exception 'payment is not service-order scoped'
      using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_payment.order_batch_id::text, 0));

  select p.*
  into v_payment
  from public.payments p
  where p.id = p_payment_id
  for update;

  if not found then
    raise exception 'payment not found'
      using errcode = 'P0001';
  end if;

  if v_payment.order_id is null then
    raise exception 'payment is not service-order scoped'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_order
  from public.orders o
  where o.id = v_payment.order_id
  for update;

  if not found then
    raise exception 'invalid payment service order'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_payment.order_batch_id
  for update;

  if not found then
    raise exception 'invalid payment batch'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id <> v_batch.id then
    raise exception 'payment service order does not belong to payment batch'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if v_batch.grand_total is null or v_batch.grand_total < 0 then
    raise exception 'invalid batch grand total'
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

  if v_payment.is_voided then
    if v_payment.voided_at is null
       or v_payment.voided_by_employee_id is null
       or nullif(btrim(coalesce(v_payment.void_reason, '')), '') is null then
      raise exception 'payment already voided'
        using errcode = 'P0001';
    end if;

    v_is_already_voided := true;
  else
    v_void_timestamp := now();

    update public.payments p
    set
      is_voided = true,
      voided_at = v_void_timestamp,
      voided_by_employee_id = v_employee.id,
      void_reason = v_void_reason,
      updated_at = v_void_timestamp
    where p.id = v_payment.id
    returning * into v_payment;
  end if;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_service_total_paid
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

  if v_service_total_paid > v_service_total then
    raise exception 'service payment totals exceed service total'
      using errcode = 'P0001';
  end if;

  v_service_balance := greatest(v_service_total - v_service_total_paid, 0)::numeric(12, 2);
  v_service_payment_status := case
    when v_service_balance = 0 then 'paid'
    when v_service_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  update public.orders o
  set
    paid_amount = v_service_total_paid,
    balance_amount = v_service_balance,
    updated_at = now()
  where o.id = v_order.id
  returning * into v_order;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_batch_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  if v_batch_total_paid > v_batch.grand_total then
    raise exception 'payment totals exceed grand total'
      using errcode = 'P0001';
  end if;

  v_batch_balance := greatest(v_batch.grand_total - v_batch_total_paid, 0)::numeric(12, 2);
  v_batch_payment_status := case
    when v_batch_balance = 0 then 'paid'
    when v_batch_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  update public.order_batches ob
  set
    total_paid = v_batch_total_paid,
    balance_amount = v_batch_balance,
    payment_status = v_batch_payment_status,
    updated_at = now()
  where ob.id = v_batch.id
  returning * into v_batch;

  select e.employee_name
  into v_voided_by_employee_name
  from public.employees e
  where e.id = v_payment.voided_by_employee_id
  limit 1;

  return query
  select
    v_payment.id,
    v_order.id,
    v_payment.order_batch_id,
    v_payment.amount,
    v_payment.payment_method,
    v_payment.client_request_id,
    v_payment.is_voided,
    v_payment.voided_at,
    v_payment.voided_by_employee_id,
    v_voided_by_employee_name,
    v_payment.void_reason,
    v_service_total,
    v_service_total_paid,
    v_service_balance,
    v_service_payment_status,
    v_batch.grand_total,
    v_batch.total_paid,
    v_batch.balance_amount,
    v_batch.payment_status,
    v_is_already_voided;
end;
$$;

comment on function public.void_service_order_payment(uuid, text) is
  'Voids one service-order scoped payment and recalculates selected service order and parent batch payment summaries.';

revoke all on function public.void_service_order_payment(uuid, text) from public;
revoke all on function public.void_service_order_payment(uuid, text) from anon;
grant execute on function public.void_service_order_payment(uuid, text) to authenticated;

commit;
