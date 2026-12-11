-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Payment Module
--
-- Migration: payments foundation
--
-- Purpose:
-- Creates the immutable payment transaction table and adds payment
-- summary fields to order_batches.
--
-- Important:
-- - No payment RPCs are created in this migration.
-- - Normal application users are not granted direct INSERT, UPDATE, or
--   DELETE on payments.
-- - Future SECURITY DEFINER payment/void RPCs will insert payments,
--   void payments, and maintain order_batches payment summaries
--   transactionally.
-- =========================================================

-- =========================================================
-- order_batches payment summary fields
-- =========================================================

alter table public.order_batches
  add column total_paid numeric(12, 2) not null default 0
    check (total_paid >= 0),
  add column balance_amount numeric(12, 2) not null default 0
    check (balance_amount >= 0),
  add column payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'partially_paid', 'paid'));

-- Existing batch lifecycle:
-- - draft and cancelled are not payable.
-- - confirmed, partially_completed, and completed represent valid payable
--   customer batches.
--
-- No payments exist before this foundation migration, so total_paid starts at
-- 0. Existing payable batches receive a non-negative balance equal to their
-- current grand_total. Zero-total payable batches are marked paid.
update public.order_batches
set
  total_paid = 0,
  balance_amount = case
    when status in ('confirmed', 'partially_completed', 'completed')
      then greatest(grand_total, 0)
    else 0
  end,
  payment_status = case
    when status in ('confirmed', 'partially_completed', 'completed')
      and greatest(grand_total, 0) = 0
      then 'paid'
    else 'unpaid'
  end;

comment on column public.order_batches.total_paid is
  'Total non-voided payment amount collected for this order batch. Maintained by future payment RPCs.';

comment on column public.order_batches.balance_amount is
  'Remaining customer balance for this order batch. Defaults to 0 until confirmation/payment RPCs maintain it transactionally.';

comment on column public.order_batches.payment_status is
  'Batch payment status: unpaid, partially_paid, or paid. Maintained by future payment RPCs.';

-- =========================================================
-- payments table
-- =========================================================

create table public.payments (
  id uuid primary key default gen_random_uuid(),

  order_batch_id uuid not null
    references public.order_batches(id)
    on delete restrict,

  branch_id uuid not null
    references public.branches(id)
    on delete restrict,

  amount numeric(12, 2) not null
    check (amount > 0),

  payment_method text not null
    check (payment_method in ('cash', 'upi', 'card', 'bank_transfer', 'other')),

  transaction_reference text,
  notes text,

  -- Frontend currently sends a string clientRequestId generated from
  -- crypto.randomUUID() with a non-UUID fallback, so this is text rather
  -- than uuid.
  client_request_id text not null,

  received_by_employee_id uuid not null
    references public.employees(id)
    on delete restrict,

  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  is_voided boolean not null default false,
  voided_at timestamptz,
  voided_by_employee_id uuid
    references public.employees(id)
    on delete restrict,
  void_reason text,

  constraint payments_client_request_id_key unique (client_request_id),

  constraint payments_client_request_id_not_blank_check
    check (nullif(btrim(client_request_id), '') is not null),

  constraint payments_void_state_check
    check (
      (
        is_voided = false
        and voided_at is null
        and voided_by_employee_id is null
        and void_reason is null
      )
      or
      (
        is_voided = true
        and voided_at is not null
        and voided_by_employee_id is not null
        and nullif(btrim(coalesce(void_reason, '')), '') is not null
      )
    )
);

comment on table public.payments is
  'Immutable payment transaction records for customer order batches. Direct writes by normal authenticated users are intentionally blocked; future SECURITY DEFINER RPCs will record and void payments.';

comment on column public.payments.order_batch_id is
  'Customer payment applies to the full order batch/customer visit, not to one operational service order.';

comment on column public.payments.branch_id is
  'Branch where the payment was received.';

comment on column public.payments.client_request_id is
  'Idempotency key supplied by the frontend to protect against duplicate payment submissions.';

comment on column public.payments.is_voided is
  'Payments are immutable financial transactions. Corrections should mark a payment voided through a future reviewed void RPC.';

-- =========================================================
-- Indexes
-- =========================================================

create index if not exists payments_order_batch_id_idx
  on public.payments(order_batch_id);

create index if not exists payments_branch_id_idx
  on public.payments(branch_id);

create index if not exists payments_received_by_employee_id_idx
  on public.payments(received_by_employee_id);

create index if not exists payments_paid_at_idx
  on public.payments(paid_at desc);

create index if not exists payments_batch_paid_at_active_idx
  on public.payments(order_batch_id, paid_at desc)
  where is_voided = false;

create index if not exists order_batches_payment_status_idx
  on public.order_batches(payment_status);

-- =========================================================
-- Grants and RLS
-- =========================================================

alter table public.payments enable row level security;

revoke all on table public.payments from anon;
revoke all on table public.payments from authenticated;

-- SELECT only is granted to authenticated users, and RLS below restricts
-- visibility by employee role/branch. No direct INSERT, UPDATE, or DELETE
-- is granted; future payment RPCs will perform controlled writes.
grant select on table public.payments to authenticated;

create policy payments_select_authenticated_staff
on public.payments
for select
to authenticated
using (
  exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
      and (
        e.role in ('owner', 'admin')
        or (
          e.role = 'shopkeeper'
          and e.branch_id = payments.branch_id
        )
      )
  )
);

-- =========================================================
-- Rollback
-- =========================================================

-- drop policy if exists payments_select_authenticated_staff on public.payments;
--
-- revoke all on table public.payments from anon;
-- revoke all on table public.payments from authenticated;
--
-- drop index if exists public.order_batches_payment_status_idx;
-- drop index if exists public.payments_batch_paid_at_active_idx;
-- drop index if exists public.payments_paid_at_idx;
-- drop index if exists public.payments_received_by_employee_id_idx;
-- drop index if exists public.payments_branch_id_idx;
-- drop index if exists public.payments_order_batch_id_idx;
--
-- drop table if exists public.payments;
--
-- alter table public.order_batches
--   drop column if exists payment_status,
--   drop column if exists balance_amount,
--   drop column if exists total_paid;
