-- =========================================================
-- MIC Laundry Management System (STAGING)
-- Allow all active authenticated employees to view and record
-- branch expenses, while keeping P&L, Cost Type management,
-- shared overhead, and archiving Owner-guarded.
-- =========================================================

create or replace function public.is_active_employee()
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
      and e.is_active = true
  );
$$;

create or replace function public.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select e.id
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
  limit 1;
$$;

create or replace function public.current_employee_branch_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select e.branch_id
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
  limit 1;
$$;

create or replace function public.is_owner_or_hq_staff()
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
      and e.is_active = true
      and e.role in ('owner', 'admin', 'operations_manager')
  );
$$;

-- Expense Categories: all active employees can read; only Owner can write
drop policy if exists owner_only_expense_categories on public.expense_categories;
drop policy if exists employee_read_expense_categories on public.expense_categories;
drop policy if exists owner_write_expense_categories on public.expense_categories;

create policy employee_read_expense_categories on public.expense_categories
  for select to authenticated
  using (public.is_active_employee());

create policy owner_write_expense_categories on public.expense_categories
  for all to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

-- Expenses:
-- - Owner & HQ staff (admin, operations_manager) can view non-archived branch expenses (Owner also sees shared overhead)
-- - Branch staff can view expenses for their branch or created by them
-- - All active employees can insert direct branch expenses (Owner can also insert shared overhead)
-- - Only Owner can update/archive/delete expenses
drop policy if exists owner_only_expenses on public.expenses;
drop policy if exists employee_read_expenses on public.expenses;
drop policy if exists employee_insert_expenses on public.expenses;
drop policy if exists owner_modify_expenses on public.expenses;

create policy employee_read_expenses on public.expenses
  for select to authenticated
  using (
    public.is_active_owner()
    or (
      public.is_owner_or_hq_staff()
      and is_shared_overhead = false
    )
    or (
      public.is_active_employee()
      and is_shared_overhead = false
      and (
        branch_id = public.current_employee_branch_id()
        or created_by = public.current_employee_id()
      )
    )
  );

create policy employee_insert_expenses on public.expenses
  for insert to authenticated
  with check (
    public.is_active_owner()
    or (
      public.is_active_employee()
      and is_shared_overhead = false
      and (
        public.is_owner_or_hq_staff()
        or branch_id = public.current_employee_branch_id()
      )
    )
  );

create policy owner_modify_expenses on public.expenses
  for update to authenticated
  using (public.is_active_owner())
  with check (public.is_active_owner());

create policy owner_delete_expenses on public.expenses
  for delete to authenticated
  using (public.is_active_owner());

grant execute on function public.is_active_employee() to authenticated, service_role;
grant execute on function public.current_employee_id() to authenticated, service_role;
grant execute on function public.current_employee_branch_id() to authenticated, service_role;
grant execute on function public.is_owner_or_hq_staff() to authenticated, service_role;
