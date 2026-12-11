-- STAGING ONLY: least-privilege replacement for the Shopkeeper dashboard
-- customer count. The caller supplies the existing UTC lower boundary.

create or replace function public.get_shopkeeper_customer_count(
  p_from timestamptz
)
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_count bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
      and e.role in ('shopkeeper', 'operations_manager', 'owner', 'admin')
  ) then
    raise exception 'Employee profile not authorized' using errcode = '42501';
  end if;

  select count(*)
  into v_count
  from public.customers c
  where c.created_at >= p_from;

  return v_count;
end;
$$;

revoke all on function public.get_shopkeeper_customer_count(timestamptz) from public, anon;
grant execute on function public.get_shopkeeper_customer_count(timestamptz) to authenticated;

-- Read-only verification for Staging review:
-- select p.proname, pg_get_function_result(p.oid),
--   has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
--   has_function_privilege('anon', p.oid, 'execute') as anon_execute
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'get_shopkeeper_customer_count';
