-- =========================================================
-- MIC Laundry Management System (STAGING)
-- Owner-Only Multi-Branch P&L & Customizable Expenses
--
-- All monetary amounts are stored in integer minor units (paise).
-- All tables are strictly restricted to active 'owner' role via RLS.
-- =========================================================

-- 1. Enhance branches for shared hub overhead allocation
alter table public.branches
  add column if not exists is_hub boolean not null default false,
  add column if not exists overhead_weight numeric(8, 4) not null default 1.0000
    check (overhead_weight > 0);

-- 2. Customizable Expense Categories (parent/child hierarchy)
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.expense_categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  is_system_default boolean not null default false,
  default_gst_rate_bps integer not null default 0
    check (default_gst_rate_bps >= 0 and default_gst_rate_bps <= 10000),
  itc_eligible boolean not null default false,
  prorate_daily boolean not null default false,
  is_cogs boolean not null default false,
  is_archived boolean not null default false,
  sort_order integer not null default 100,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists expense_categories_parent_idx
  on public.expense_categories(parent_id);

drop trigger if exists update_expense_categories_updated_at on public.expense_categories;
create trigger update_expense_categories_updated_at
  before update on public.expense_categories
  for each row execute function public.update_updated_at_column();

-- Pre-seed default expense categories
insert into public.expense_categories (
  name, slug, is_system_default, default_gst_rate_bps, itc_eligible, prorate_daily, is_cogs, sort_order
)
values
  ('Employee Salary', 'employee-salary', true, 0, false, true, false, 10),
  ('Electricity Bill', 'electricity-bill', true, 0, false, true, false, 20),
  ('Other Expenses', 'other-expenses', true, 0, false, false, false, 30)
on conflict (slug) do nothing;

-- 3. Revenue Ledger (exact paise)
create table if not exists public.revenue_ledger (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete restrict,
  order_batch_id uuid references public.order_batches(id) on delete set null,
  entry_date date not null,
  basis text not null default 'both' check (basis in ('accrual', 'cash', 'both')),
  gross_revenue_paise bigint not null default 0 check (gross_revenue_paise >= 0),
  gst_collected_paise bigint not null default 0 check (gst_collected_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  net_revenue_paise bigint not null default 0 check (net_revenue_paise >= 0),
  cogs_paise bigint not null default 0 check (cogs_paise >= 0),
  notes text,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists revenue_ledger_branch_date_idx
  on public.revenue_ledger(branch_id, entry_date);

-- 4. Expenses (exact paise, supports direct branch & shared hub overhead)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete restrict,
  category_id uuid not null references public.expense_categories(id) on delete restrict,
  title text not null,
  vendor_name text,
  expense_date date not null,
  period_start date not null,
  period_end date not null,
  base_amount_paise bigint not null check (base_amount_paise >= 0),
  gst_rate_bps integer not null default 0 check (gst_rate_bps >= 0 and gst_rate_bps <= 10000),
  gst_amount_paise bigint not null default 0 check (gst_amount_paise >= 0),
  itc_eligible boolean not null default false,
  total_amount_paise bigint not null check (total_amount_paise >= 0),
  net_expense_paise bigint not null check (net_expense_paise >= 0),
  prorate_daily boolean not null default false,
  is_shared_overhead boolean not null default false,
  allocation_method text not null default 'direct'
    check (allocation_method in ('direct', 'equal', 'revenue_share', 'custom_weight')),
  is_archived boolean not null default false,
  notes text,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_period_valid check (period_end >= period_start),
  constraint expenses_branch_required_for_direct check (is_shared_overhead = true or branch_id is not null)
);

create index if not exists expenses_branch_date_idx
  on public.expenses(branch_id, expense_date);
create index if not exists expenses_category_idx
  on public.expenses(category_id);

drop trigger if exists update_expenses_updated_at on public.expenses;
create trigger update_expenses_updated_at
  before update on public.expenses
  for each row execute function public.update_updated_at_column();

-- 5. Expense Daily Allocations (exact paise remainder-safe proration & shared overhead)
create table if not exists public.expense_daily_allocations (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  allocation_date date not null,
  allocated_paise bigint not null check (allocated_paise >= 0),
  allocation_type text not null check (allocation_type in ('direct', 'shared_overhead')),
  created_at timestamptz not null default now(),
  unique (expense_id, branch_id, allocation_date)
);

create index if not exists expense_daily_allocations_branch_date_idx
  on public.expense_daily_allocations(branch_id, allocation_date);

-- 6. Financial Audit Logs
create table if not exists public.financial_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_employee_id uuid references public.employees(id) on delete set null,
  actor_auth_user_id uuid,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);

create index if not exists financial_audit_logs_entity_idx
  on public.financial_audit_logs(entity_type, entity_id, created_at desc);

-- 7. Strict Owner-only helper & RLS policies
create or replace function public.is_active_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.role = 'owner'
      and e.is_active = true
  );
$$;

alter table public.expense_categories enable row level security;
alter table public.revenue_ledger enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_daily_allocations enable row level security;
alter table public.financial_audit_logs enable row level security;

drop policy if exists owner_only_expense_categories on public.expense_categories;
create policy owner_only_expense_categories on public.expense_categories
  for all to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

drop policy if exists owner_only_revenue_ledger on public.revenue_ledger;
create policy owner_only_revenue_ledger on public.revenue_ledger
  for all to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

drop policy if exists owner_only_expenses on public.expenses;
create policy owner_only_expenses on public.expenses
  for all to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

drop policy if exists owner_only_expense_daily_allocations on public.expense_daily_allocations;
create policy owner_only_expense_daily_allocations on public.expense_daily_allocations
  for all to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

drop policy if exists owner_only_financial_audit_logs on public.financial_audit_logs;
create policy owner_only_financial_audit_logs on public.financial_audit_logs
  for all to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

-- 8. Grant table privileges (RLS restricts authenticated access to active owners only)
grant select, insert, update, delete on public.expense_categories to authenticated, service_role;
grant select, insert, update, delete on public.revenue_ledger to authenticated, service_role;
grant select, insert, update, delete on public.expenses to authenticated, service_role;
grant select, insert, update, delete on public.expense_daily_allocations to authenticated, service_role;
grant select, insert, update, delete on public.financial_audit_logs to authenticated, service_role;
grant execute on function public.is_active_owner() to authenticated, service_role;
