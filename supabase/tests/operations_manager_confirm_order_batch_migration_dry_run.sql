-- Rollback-only dry run for:
--   20261008150000_restrict_om_confirm_order_batch.sql
-- This script intentionally rolls back at the end.

begin;

do $$
declare
  v_signature constant text := 'public.confirm_order_batch(uuid)';
  v_source text;
  v_patched text;
  v_role_pattern constant text := $pattern$v_employee\.role\s+not\s+in\s+\('shopkeeper',\s*'owner',\s*'admin'\)$pattern$;
  v_anchor_pattern constant text := $pattern$(?is)if\s+v_employee\.role\s*=\s*'shopkeeper'\s+and\s+v_batch\.created_by_employee_id\s+is\s+distinct\s+from\s+v_employee\.id\s+then\s+raise\s+exception\s+'batch\s+creator\s+access\s+denied'\s+using\s+errcode\s*=\s*'42501'\s*;\s*end\s+if\s*;$pattern$;
  v_anchor_count integer;
  v_guard constant text := $guard$

  if v_employee.role = 'operations_manager'
     and (
       v_batch.created_by_employee_id is distinct from v_employee.id
       or v_batch.status <> 'draft'
     ) then
    raise exception 'operations manager confirm access denied'
      using errcode = '42501';
  end if;
$guard$;
begin
  select pg_get_functiondef(p.oid)
  into v_source
  from pg_proc p
  where p.oid = v_signature::regprocedure;

  if v_source is null then
    raise exception 'required live function is missing: %', v_signature;
  end if;

  if position('operations manager confirm access denied' in lower(v_source)) > 0 then
    if position('v_batch.status <> ''draft''' in lower(v_source)) = 0
       or position('v_batch.created_by_employee_id is distinct from v_employee.id' in lower(v_source)) = 0 then
      raise exception 'partial OM confirm guard already present';
    end if;
    return;
  end if;

  v_patched := v_source;

  if position('operations_manager' in lower(v_patched)) = 0 then
    v_patched := regexp_replace(
      v_patched,
      v_role_pattern,
      'v_employee.role not in (''shopkeeper'', ''owner'', ''admin'', ''operations_manager'')',
      'g'
    );

    if position('operations_manager' in lower(v_patched)) = 0 then
      raise exception 'unable to add operations_manager to confirm_order_batch role allow-list';
    end if;
  end if;

  select count(*)
  into v_anchor_count
  from regexp_matches(v_patched, v_anchor_pattern, 'g');

  if v_anchor_count <> 1 then
    raise exception 'confirm_order_batch creator-check anchor count invalid: %', v_anchor_count;
  end if;

  v_patched := regexp_replace(v_patched, v_anchor_pattern, '\&' || v_guard, 'g');

  if position('operations manager confirm access denied' in lower(v_patched)) = 0
     or position('v_batch.status <> ''draft''' in lower(v_patched)) = 0
     or position('v_batch.created_by_employee_id is distinct from v_employee.id' in lower(v_patched)) = 0 then
    raise exception 'OM confirm guard verification failed';
  end if;

  execute v_patched;
end;
$$;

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

rollback;
