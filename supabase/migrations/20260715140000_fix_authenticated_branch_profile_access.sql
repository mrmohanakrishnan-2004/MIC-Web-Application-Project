-- Smallest secure fix for authenticated employee profile loading.
-- This keeps the branch lookup in the AuthProvider/MainLayout flow while granting
-- only the access needed to read an employee's assigned branch name.

grant usage on schema public to authenticated;
grant select on table public.branches to authenticated;

do $$
declare
  v_rls_enabled boolean;
  v_policy_exists boolean;
begin
  select c.relrowsecurity
  into v_rls_enabled
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'branches';

  if coalesce(v_rls_enabled, false) then
    select exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'branches'
        and policyname = 'branches_read_assigned_employee'
    ) into v_policy_exists;

    if not v_policy_exists then
      execute $policy$
        create policy branches_read_assigned_employee
        on public.branches
        for select
        to authenticated
        using (
          exists (
            select 1
            from public.employees e
            where e.auth_user_id = auth.uid()
              and e.is_active = true
              and e.branch_id = branches.id
          )
        )
      $policy$;
    end if;
  end if;
end $$;
