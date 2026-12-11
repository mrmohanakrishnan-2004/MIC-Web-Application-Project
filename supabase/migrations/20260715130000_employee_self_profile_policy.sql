-- Minimum policy needed by the browser AuthProvider to load the signed-in employee profile.
alter table public.employees enable row level security;
grant select on public.employees to authenticated;
revoke all on public.employees from anon;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='employees' and policyname='employees_read_own_profile') then
    create policy employees_read_own_profile on public.employees for select to authenticated using (auth_user_id = auth.uid());
  end if;
end $$;
