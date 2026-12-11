select
  c.column_name,
  c.data_type,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name = 'customers'
  and c.column_name in (
    'customer_code',
    'normalized_mobile',
    'alternate_mobile',
    'alternate_mobile_normalized',
    'email',
    'address_line1',
    'address_line2',
    'area',
    'city',
    'state',
    'postal_code',
    'landmark',
    'notes'
  )
order by c.column_name;

select
  i.indexname,
  i.indexdef
from pg_indexes i
where i.schemaname = 'public'
  and i.tablename = 'customers'
order by i.indexname;

select
  r.routine_name,
  r.routine_type
from information_schema.routines r
where r.specific_schema = 'public'
  and r.routine_name in ('normalize_indian_mobile', 'next_customer_code', 'register_shopkeeper_customer', 'search_shopkeeper_customers')
order by r.routine_name;

select
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'customers';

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
  and tablename = 'customers'
order by policyname;

select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'customers'
order by grantee, privilege_type;

select
  customer_code,
  count(*) as duplicate_count
from public.customers
where customer_code is not null
group by customer_code
having count(*) > 1
order by duplicate_count desc, customer_code;

select
  normalized_mobile,
  count(*) as duplicate_count
from public.customers
where normalized_mobile is not null
group by normalized_mobile
having count(*) > 1
order by duplicate_count desc, normalized_mobile;

select
  e.employee_code,
  e.employee_name,
  e.role,
  e.is_active,
  e.auth_user_id,
  e.branch_id,
  b.branch_name
from public.employees e
left join public.branches b on b.id = e.branch_id
where e.employee_code = 'OWN001';
