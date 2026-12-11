-- Validation queries for the first Shopkeeper bootstrap.
-- Shopkeeper:
--   Auth UUID: 21198db2-31a0-4221-8add-0b511159aeff
--   Employee Code: SHOP001
--   Expected Role: shopkeeper
--   Expected Branch: Main Branch

-- 1. Verify the linked Shopkeeper employee row.
select
  e.id,
  e.employee_code,
  e.employee_name,
  e.username,
  e.role,
  e.is_active,
  e.auth_user_id,
  u.email as auth_email,
  u.email_confirmed_at,
  e.branch_id,
  b.branch_name
from public.employees e
left join auth.users u
  on u.id = e.auth_user_id
left join public.branches b
  on b.id = e.branch_id
where e.employee_code = 'SHOP001';

-- 2. Check how many employee rows use this Auth UUID.
-- Expected result: 1
select
  count(*) as auth_user_link_count
from public.employees
where auth_user_id = '21198db2-31a0-4221-8add-0b511159aeff'::uuid;

-- 3. Check how many employee rows use this employee code.
-- Expected result: 1
select
  count(*) as employee_code_count
from public.employees
where employee_code = 'SHOP001';

-- 4. Confirm the Shopkeeper row is active and linked.
-- Expected result:
-- shopkeeper_rows = 1
-- active_rows = 1
-- linked_rows = 1
-- branch_linked_rows = 1
select
  count(*) filter (where role = 'shopkeeper') as shopkeeper_rows,
  count(*) filter (where is_active = true) as active_rows,
  count(*) filter (where auth_user_id is not null) as linked_rows,
  count(*) filter (where branch_id is not null) as branch_linked_rows
from public.employees
where employee_code = 'SHOP001'
   or auth_user_id = '21198db2-31a0-4221-8add-0b511159aeff'::uuid;

-- 5. Detect duplicate Auth UUID mappings anywhere in employees.
-- Expected result: no rows
select
  auth_user_id,
  count(*) as employee_count
from public.employees
where auth_user_id is not null
group by auth_user_id
having count(*) > 1;

-- 6. Detect duplicate employee codes anywhere in employees.
-- Expected result: no rows
select
  employee_code,
  count(*) as employee_count
from public.employees
group by employee_code
having count(*) > 1;