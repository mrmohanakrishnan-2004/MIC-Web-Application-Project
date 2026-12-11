-- STAGING ONLY: least-privilege replacement for the Advanced Search customer
-- ID lookup. It preserves the existing AND-combined filters and 50-row cap.

create or replace function public.search_shopkeeper_customer_ids(
  p_customer_code text default null,
  p_customer_name text default null,
  p_mobile text default null
)
returns table(id uuid)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_mobile text := nullif(btrim(p_mobile), '');
  v_customer_code text := nullif(btrim(p_customer_code), '');
  v_customer_name text := nullif(btrim(p_customer_name), '');
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
  limit 1;

  if not found or v_employee.role not in ('shopkeeper', 'operations_manager', 'owner', 'admin') then
    raise exception 'Employee profile not authorized' using errcode = '42501';
  end if;

  return query
  select c.id
  from public.customers c
  where (v_customer_code is null or c.customer_code ilike v_customer_code || '%')
    and (v_customer_name is null or c.customer_name ilike '%' || v_customer_name || '%')
    and (v_mobile is null or c.mobile ilike '%' || public.normalize_indian_mobile(v_mobile) || '%')
  limit 50;
end;
$$;

revoke all on function public.search_shopkeeper_customer_ids(text, text, text) from public, anon;
grant execute on function public.search_shopkeeper_customer_ids(text, text, text) to authenticated;

-- Read-only verification for Staging review:
-- select p.oid::regprocedure, pg_get_function_result(p.oid),
--   has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
--   has_function_privilege('anon', p.oid, 'execute') as anon_execute
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'search_shopkeeper_customer_ids';
