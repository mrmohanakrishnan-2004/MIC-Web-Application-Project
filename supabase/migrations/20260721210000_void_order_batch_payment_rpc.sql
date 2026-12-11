-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Payment Module
--
-- RPC: public.void_order_batch_payment(...)
--
-- Purpose:
-- Marks one immutable payment transaction as voided, then
-- transactionally recalculates the referenced order batch payment
-- summary from non-voided payments.
--
-- Important:
-- - Does not delete payments.
-- - Does not edit original payment amount/method/reference/notes.
-- - Does not create refund or replacement-payment behavior.
-- - Does not modify frontend, QR, garment-tag, receipt, or WhatsApp
--   functionality.
-- =========================================================

create or replace function public.void_order_batch_payment(
  p_payment_id uuid,
  p_void_reason text
)
returns table (
  payment_id uuid,
  order_batch_id uuid,
  payment_amount numeric,
  payment_method text,
  client_request_id text,
  is_voided boolean,
  voided_at timestamptz,
  voided_by_employee_id uuid,
  voided_by_employee_name text,
  void_reason text,
  grand_total numeric,
  total_paid numeric,
  balance_amount numeric,
  payment_status text,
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
  v_batch public.order_batches;
  v_voided_by_employee_name text;
  v_void_reason text;
  v_void_timestamp timestamptz;
  v_total_paid numeric(12, 2);
  v_balance_amount numeric(12, 2);
  v_payment_status text;
  v_is_already_voided boolean := false;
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

  -- First locate the payment to obtain the batch id for the same
  -- batch-level advisory lock used by record_order_batch_payment().
  select p.*
  into v_payment
  from public.payments p
  where p.id = p_payment_id
  limit 1;

  if not found then
    raise exception 'payment not found'
      using errcode = 'P0001';
  end if;

  -- Lock order:
  -- 1. batch advisory lock by order_batch_id
  -- 2. payment row FOR UPDATE
  -- 3. order_batches row FOR UPDATE
  --
  -- The advisory lock is acquired before row updates and matches the
  -- payment-recording RPC's batch serialization strategy, reducing
  -- same-batch summary recalculation races.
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

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_payment.order_batch_id
  for update;

  if not found then
    raise exception 'invalid payment batch'
      using errcode = 'P0001';
  end if;

  if v_batch.branch_id <> v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if v_batch.grand_total is null then
    raise exception 'invalid batch grand total'
      using errcode = 'P0001';
  end if;

  if v_batch.grand_total < 0 then
    raise exception 'invalid batch grand total'
      using errcode = 'P0001';
  end if;

  -- Existing payable lifecycle values are confirmed, partially_completed,
  -- and completed. Cancelled is also allowed here for financial audit
  -- correction of an existing payment. Draft batches are rejected because
  -- they should not have payments.
  if v_batch.status = 'draft'
     or v_batch.status not in ('confirmed', 'partially_completed', 'completed', 'cancelled') then
    raise exception 'invalid payment batch'
      using errcode = 'P0001';
  end if;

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
  into v_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  if v_total_paid > v_batch.grand_total then
    raise exception 'payment totals exceed grand total'
      using errcode = 'P0001';
  end if;

  v_balance_amount := greatest(v_batch.grand_total - v_total_paid, 0)::numeric(12, 2);
  v_payment_status := case
    when v_balance_amount = 0 then 'paid'
    when v_total_paid > 0 then 'partially_paid'
    else 'unpaid'
  end;

  update public.order_batches ob
  set
    total_paid = v_total_paid,
    balance_amount = v_balance_amount,
    payment_status = v_payment_status,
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
    v_payment.order_batch_id,
    v_payment.amount,
    v_payment.payment_method,
    v_payment.client_request_id,
    v_payment.is_voided,
    v_payment.voided_at,
    v_payment.voided_by_employee_id,
    v_voided_by_employee_name,
    v_payment.void_reason,
    v_batch.grand_total,
    v_batch.total_paid,
    v_batch.balance_amount,
    v_batch.payment_status,
    v_is_already_voided;
end;
$$;

comment on function public.void_order_batch_payment(uuid, text) is
  'Voids one immutable payment transaction, preserves original payment fields, and recalculates order batch payment summary fields from non-voided payments.';

revoke all on function public.void_order_batch_payment(uuid, text) from public;
revoke all on function public.void_order_batch_payment(uuid, text) from anon;

grant execute on function public.void_order_batch_payment(uuid, text) to authenticated;

-- =========================================================
-- Rollback
-- =========================================================

-- revoke all on function public.void_order_batch_payment(uuid, text) from public;
-- revoke all on function public.void_order_batch_payment(uuid, text) from anon;
-- revoke all on function public.void_order_batch_payment(uuid, text) from authenticated;
-- drop function if exists public.void_order_batch_payment(uuid, text);
