-- Validation queries for the first-owner bootstrap.
-- Replace <AUTH_USER_UUID> and <OWNER_EMPLOYEE_CODE> with the exact values used in the setup script.

select
  e.id,
  e.employee_code,
  e.employee_name,
  e.role,
  e.is_active,
  e.auth_user_id,
  u.email as auth_email,
  b.id as branch_id,
  b.branch_name
from public.employees e
join auth.users u on u.id = e.auth_user_id
left join public.branches b on b.id = e.branch_id
where e.employee_code = 'OWN001';

select
  count(*) as duplicate_auth_user_links
from public.employees
where auth_user_id = '885bdf6b-f833-43a5-9d7d-03aa20f562db'::uuid;

select
  count(*) as duplicate_owner_codes
from public.employees
where employee_code = 'OWN001';

select
  count(*) filter (where role = 'owner' and is_active) as active_owner_rows,
  count(*) filter (where role = 'owner') as owner_rows,
  count(*) filter (where auth_user_id is not null) as linked_rows
from public.employees
where employee_code = 'OWN001'
   or auth_user_id = '885bdf6b-f833-43a5-9d7d-03aa20f562db'::uuid;
