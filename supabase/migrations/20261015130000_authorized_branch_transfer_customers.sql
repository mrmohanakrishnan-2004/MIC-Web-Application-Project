-- STAGING ONLY: least-privilege customer hydration for Branch Transfers.

create or replace function public.get_authorized_branch_transfer_customers(
  p_customer_ids uuid[]
)
returns table(
  id uuid,
  customer_name text,
  mobile text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_customer_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_customer_ids is null then
    return;
  end if;

  v_customer_count := coalesce(array_length(p_customer_ids, 1), 0);
  if v_customer_count > 100 then
    raise exception 'Too many customer ids requested' using errcode = '22023';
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
  select distinct c.id, c.customer_name, c.mobile
  from public.customers c
  join public.order_batches ob on ob.customer_id = c.id
  join public.order_handovers oh on oh.order_batch_id = ob.id
  where c.id = any(p_customer_ids)
    and (
      v_employee.role in ('operations_manager', 'owner', 'admin')
      or (
        v_employee.role = 'shopkeeper'
        and v_employee.branch_id is not null
        and (oh.from_branch_id = v_employee.branch_id or oh.to_branch_id = v_employee.branch_id)
      )
    );
end;
$$;

revoke all on function public.get_authorized_branch_transfer_customers(uuid[]) from public, anon;
grant execute on function public.get_authorized_branch_transfer_customers(uuid[]) to authenticated;

-- Read-only verification for Staging review:
-- select p.oid::regprocedure, pg_get_function_result(p.oid),
--   has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
--   has_function_privilege('anon', p.oid, 'execute') as anon_execute
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'get_authorized_branch_transfer_customers';
