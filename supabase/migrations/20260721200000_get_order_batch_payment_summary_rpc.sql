-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Payment Module
--
-- RPC: public.get_order_batch_payment_summary(...)
--
-- Purpose:
-- Returns one authoritative payment summary and full payment history
-- for a confirmed/payable order batch.
--
-- Important:
-- - This is a read-only summary/history RPC.
-- - It does not update public.order_batches summary columns.
-- - It does not create void/refund/update/delete payment behavior.
-- - Voided payments remain visible in history for audit, but do not
--   count toward total_paid or balance calculations.
-- =========================================================

create or replace function public.get_order_batch_payment_summary(
  p_order_batch_id uuid
)
returns table (
  order_batch_id uuid,
  batch_number text,
  customer_id uuid,
  customer_name text,
  customer_mobile text,
  branch_id uuid,
  branch_code text,
  branch_name text,
  batch_status text,
  confirmed_at timestamptz,
  grand_total numeric,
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
  v_batch public.order_batches;
  v_batch_branch public.branches;
  v_authoritative_total_paid numeric(12, 2);
  v_authoritative_balance numeric(12, 2);
  v_authoritative_payment_status text;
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

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = p_order_batch_id;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  -- Preserve the same branch access model used by the payment-record RPC:
  -- owner/admin/shopkeeper may read payment details only for their own
  -- authenticated employee branch.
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

  if v_batch.grand_total is null then
    raise exception 'invalid batch grand total'
      using errcode = 'P0001';
  end if;

  if v_batch.grand_total < 0 then
    raise exception 'invalid batch grand total'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(p.amount), 0)::numeric(12, 2)
  into v_authoritative_total_paid
  from public.payments p
  where p.order_batch_id = v_batch.id
    and p.is_voided = false;

  if v_authoritative_total_paid > v_batch.grand_total then
    raise exception 'payment totals exceed grand total'
      using errcode = 'P0001';
  end if;

  v_authoritative_balance := greatest(v_batch.grand_total - v_authoritative_total_paid, 0)::numeric(12, 2);
  v_authoritative_payment_status := case
    when v_authoritative_balance = 0 then 'paid'
    when v_authoritative_total_paid > 0 then 'partially_paid'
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
    where p.order_batch_id = v_batch.id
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
    v_batch.id,
    v_batch.batch_number,
    c.id,
    c.customer_name,
    c.mobile,
    v_batch.branch_id,
    v_batch_branch.branch_code,
    v_batch_branch.branch_name,
    v_batch.status,
    v_batch.confirmed_at,
    v_batch.grand_total,
    v_authoritative_total_paid,
    v_authoritative_balance,
    v_authoritative_payment_status,
    pj.payment_count,
    pj.payments
  from public.customers c
  cross join payment_json pj
  where c.id = v_batch.customer_id;
end;
$$;

comment on function public.get_order_batch_payment_summary(uuid) is
  'Returns authoritative payment totals and complete payment history for one payable order batch. Voided payments remain in history but are excluded from totals.';

revoke all on function public.get_order_batch_payment_summary(uuid) from public;
revoke all on function public.get_order_batch_payment_summary(uuid) from anon;

grant execute on function public.get_order_batch_payment_summary(uuid) to authenticated;

-- =========================================================
-- Rollback
-- =========================================================

-- revoke all on function public.get_order_batch_payment_summary(uuid) from public;
-- revoke all on function public.get_order_batch_payment_summary(uuid) from anon;
-- revoke all on function public.get_order_batch_payment_summary(uuid) from authenticated;
-- drop function if exists public.get_order_batch_payment_summary(uuid);
