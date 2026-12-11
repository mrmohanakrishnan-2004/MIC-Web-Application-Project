-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Payment Module
--
-- RPC: public.record_order_batch_payment(...)
--
-- Purpose:
-- Records one immutable payment transaction for a confirmed/payable
-- order batch, then transactionally recalculates the batch payment
-- summary from non-voided payments.
--
-- Important:
-- - Customer payment applies to the order batch/customer visit, not to
--   individual operational service orders.
-- - Does not create payment-summary/history RPCs.
-- - Does not create void/refund/update/delete payment behavior.
-- - Does not modify frontend, QR, garment-tag, or order numbering logic.
-- =========================================================

create or replace function public.record_order_batch_payment(
  p_order_batch_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_client_request_id text,
  p_transaction_reference text default null,
  p_notes text default null,
  p_paid_at timestamptz default now()
)
returns table (
  payment_id uuid,
  order_batch_id uuid,
  amount numeric,
  payment_method text,
  transaction_reference text,
  notes text,
  client_request_id text,
  paid_at timestamptz,
  received_by_employee_id uuid,
  branch_id uuid,
  grand_total numeric,
  total_paid numeric,
  balance_amount numeric,
  payment_status text,
  is_duplicate boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_employee_branch public.branches;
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
  v_current_total_paid numeric(12, 2);
  v_current_balance numeric(12, 2);
  v_new_total_paid numeric(12, 2);
  v_new_balance numeric(12, 2);
  v_new_payment_status text;
begin
  if p_order_batch_id is null then
    raise exception 'order batch id required'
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

  -- Batch-level transaction lock mirrors the order-batch workflow and
  -- serializes payment total recalculation for this customer visit.
  perform pg_advisory_xact_lock(hashtextextended(p_order_batch_id::text, 0));

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_order_batch_id
  for update;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  if v_batch.cancelled_at is not null
     or v_batch.status = 'cancelled' then
    raise exception 'order batch is cancelled'
      using errcode = 'P0001';
  end if;

  if v_batch.status not in ('confirmed', 'partially_completed', 'completed') then
    raise exception 'order batch is not payable'
      using errcode = 'P0001';
  end if;

  -- Existing order RPCs enforce same-branch access for owner/admin and
  -- shopkeeper. Preserve that reviewed branch model here.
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

  if v_batch.grand_total is null or v_batch.grand_total < 0 then
    raise exception 'invalid batch grand total'
      using errcode = 'P0001';
  end if;

  if v_batch.total_paid is null
     or v_batch.total_paid < 0
     or v_batch.balance_amount is null
     or v_batch.balance_amount < 0
     or v_batch.payment_status not in ('unpaid', 'partially_paid', 'paid') then
    raise exception 'invalid existing payment summary'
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
       or v_existing_payment.amount <> v_amount
       or v_existing_payment.payment_method <> v_payment_method
       or nullif(btrim(coalesce(v_existing_payment.transaction_reference, '')), '') is distinct from v_transaction_reference then
      raise exception 'idempotency key conflict'
        using errcode = '23505';
    end if;

    select coalesce(sum(p.amount), 0)::numeric(12, 2)
    into v_current_total_paid
    from public.payments p
    where p.order_batch_id = v_batch.id
      and p.is_voided = false;

    v_current_balance := greatest(v_batch.grand_total - v_current_total_paid, 0)::numeric(12, 2);
    v_new_payment_status := case
      when v_current_balance = 0 then 'paid'
      when v_current_total_paid > 0 then 'partially_paid'
      else 'unpaid'
    end;

    return query
    select
      v_existing_payment.id,
      v_existing_payment.order_batch_id,
      v_existing_payment.amount,
      v_existing_payment.payment_method,
      v_existing_payment.transaction_reference,
      v_existing_payment.notes,
      v_existing_payment.client_request_id,
      v_existing_payment.paid_at,
      v_existing_payment.received_by_employee_id,
      v_existing_payment.branch_id,
      v_batch.grand_total,
      v_current_total_paid,
      v_current_balance,
      v_new_payment_status,
      true;
    return;
  end if;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_current_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  v_current_balance := greatest(v_batch.grand_total - v_current_total_paid, 0)::numeric(12, 2);

  if v_current_total_paid > v_batch.grand_total then
    raise exception 'invalid existing payment summary'
      using errcode = 'P0001';
  end if;

  if v_current_balance <= 0 then
    raise exception 'order batch already fully paid'
      using errcode = 'P0001';
  end if;

  if v_amount > v_current_balance then
    raise exception 'payment amount exceeds outstanding balance'
      using errcode = '22023';
  end if;

  begin
    insert into public.payments (
      order_batch_id,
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
      v_batch.branch_id,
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
         or v_existing_payment.amount <> v_amount
         or v_existing_payment.payment_method <> v_payment_method
         or nullif(btrim(coalesce(v_existing_payment.transaction_reference, '')), '') is distinct from v_transaction_reference then
        raise exception 'idempotency key conflict'
          using errcode = '23505';
      end if;

      select coalesce(sum(p.amount), 0)::numeric(12, 2)
      into v_current_total_paid
      from public.payments p
      where p.order_batch_id = v_batch.id
        and p.is_voided = false;

      v_current_balance := greatest(v_batch.grand_total - v_current_total_paid, 0)::numeric(12, 2);
      v_new_payment_status := case
        when v_current_balance = 0 then 'paid'
        when v_current_total_paid > 0 then 'partially_paid'
        else 'unpaid'
      end;

      return query
      select
        v_existing_payment.id,
        v_existing_payment.order_batch_id,
        v_existing_payment.amount,
        v_existing_payment.payment_method,
        v_existing_payment.transaction_reference,
        v_existing_payment.notes,
        v_existing_payment.client_request_id,
        v_existing_payment.paid_at,
        v_existing_payment.received_by_employee_id,
        v_existing_payment.branch_id,
        v_batch.grand_total,
        v_current_total_paid,
        v_current_balance,
        v_new_payment_status,
        true;
      return;
  end;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_new_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  if v_new_total_paid > v_batch.grand_total then
    raise exception 'payment amount exceeds outstanding balance'
      using errcode = '22023';
  end if;

  v_new_balance := greatest(v_batch.grand_total - v_new_total_paid, 0)::numeric(12, 2);
  v_new_payment_status := case
    when v_new_balance = 0 then 'paid'
    when v_new_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  update public.order_batches ob
  set
    total_paid = v_new_total_paid,
    balance_amount = v_new_balance,
    payment_status = v_new_payment_status,
    updated_at = now()
  where ob.id = v_batch.id
  returning * into v_batch;

  return query
  select
    v_payment.id,
    v_payment.order_batch_id,
    v_payment.amount,
    v_payment.payment_method,
    v_payment.transaction_reference,
    v_payment.notes,
    v_payment.client_request_id,
    v_payment.paid_at,
    v_payment.received_by_employee_id,
    v_payment.branch_id,
    v_batch.grand_total,
    v_batch.total_paid,
    v_batch.balance_amount,
    v_batch.payment_status,
    false;
end;
$$;

comment on function public.record_order_batch_payment(
  uuid,
  numeric,
  text,
  text,
  text,
  text,
  timestamptz
) is
  'Records one immutable non-voided payment for an order batch, enforces idempotency by client_request_id, prevents overpayment, and recalculates batch payment summary fields.';

revoke all on function public.record_order_batch_payment(
  uuid,
  numeric,
  text,
  text,
  text,
  text,
  timestamptz
) from public;

revoke all on function public.record_order_batch_payment(
  uuid,
  numeric,
  text,
  text,
  text,
  text,
  timestamptz
) from anon;

grant execute on function public.record_order_batch_payment(
  uuid,
  numeric,
  text,
  text,
  text,
  text,
  timestamptz
) to authenticated;

-- =========================================================
-- Rollback
-- =========================================================

-- revoke all on function public.record_order_batch_payment(
--   uuid,
--   numeric,
--   text,
--   text,
--   text,
--   text,
--   timestamptz
-- ) from public;
--
-- revoke all on function public.record_order_batch_payment(
--   uuid,
--   numeric,
--   text,
--   text,
--   text,
--   text,
--   timestamptz
-- ) from anon;
--
-- revoke all on function public.record_order_batch_payment(
--   uuid,
--   numeric,
--   text,
--   text,
--   text,
--   text,
--   timestamptz
-- ) from authenticated;
--
-- drop function if exists public.record_order_batch_payment(
--   uuid,
--   numeric,
--   text,
--   text,
--   text,
--   text,
--   timestamptz
-- );
