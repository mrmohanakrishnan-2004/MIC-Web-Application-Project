-- Read-only regression checks for:
--   20261008150000_restrict_om_confirm_order_batch.sql
-- Execute in a controlled Staging SQL session. This file does not create,
-- update or delete business data.

select
  p.oid::regprocedure as signature,
  p.prosecdef as security_definer,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  pg_get_functiondef(p.oid) ilike '%operations_manager%' as allows_operations_manager,
  pg_get_functiondef(p.oid) ilike '%operations manager confirm access denied%' as has_om_confirm_guard,
  pg_get_functiondef(p.oid) ilike '%v_batch.created_by_employee_id is distinct from v_employee.id%' as checks_creator,
  pg_get_functiondef(p.oid) ilike '%v_batch.status <> ''draft''%' as checks_draft_status
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.oid = 'public.confirm_order_batch(uuid)'::regprocedure;

do $$
declare
  v_source text;
begin
  select lower(pg_get_functiondef('public.confirm_order_batch(uuid)'::regprocedure))
  into v_source;

  if position('operations_manager' in v_source) = 0 then
    raise exception 'confirm_order_batch does not allow operations_manager';
  end if;

  if position('operations manager confirm access denied' in v_source) = 0 then
    raise exception 'OM confirm guard is missing';
  end if;

  if position('v_batch.created_by_employee_id is distinct from v_employee.id' in v_source) = 0 then
    raise exception 'OM confirm guard does not check creator ownership';
  end if;

  if position('v_batch.status <> ''draft''' in v_source) = 0 then
    raise exception 'OM confirm guard does not check draft status';
  end if;
end;
$$;

-- Manual authenticated-session assertions to run with fixture identities:
--   OM confirms own same-branch draft with items        => allowed
--   OM confirms another employee's same-branch draft   => 42501
--   OM confirms another branch draft                   => existing branch 42501
--   OM confirms own empty draft                        => existing empty-order denial
--   Shopkeeper confirms own draft                      => unchanged
--   Shopkeeper confirms another employee draft         => existing creator 42501
--   Owner/Admin confirms same-branch draft             => unchanged
