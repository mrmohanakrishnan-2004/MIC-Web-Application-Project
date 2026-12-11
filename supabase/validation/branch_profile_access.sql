-- Branch-profile access validation for authenticated employee lookups.

select
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'branches';

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'branches'
order by policyname;

select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'branches'
order by grantee, privilege_type;

select
  e.employee_code,
  e.employee_name,
  e.role,
  e.is_active,
  e.auth_user_id,
  e.branch_id,
  b.branch_name
from public.employees e
left join public.branches b
  on b.id = e.branch_id
where e.employee_code = 'OWN001';

select
  auth_user_id,
  count(*) as employee_count
from public.employees
where auth_user_id is not null
group by auth_user_id
having count(*) > 1
order by employee_count desc, auth_user_id;
