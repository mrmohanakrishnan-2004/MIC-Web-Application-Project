-- Staging-only dry run for:
--   20261008140000_operations_manager_my_draft_orders.sql
--   20261008143000_restrict_om_draft_edit_access.sql
-- This script intentionally rolls back at the end.

begin;

create or replace function public.operations_manager_my_draft_orders(
  p_page integer default 1,
  p_page_size integer default 30
)
returns table (
  order_batch_id uuid,
  batch_number text,
  customer_name text,
  customer_mobile text,
  branch_name text,
  order_date date,
  updated_at timestamptz,
  total_pieces integer,
  grand_total numeric,
  notes text,
  total_count bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
begin
  select e.* into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
    and e.role = 'operations_manager'
  limit 1;

  if not found then
    raise exception 'Operations Manager authorization required' using errcode = '42501';
  end if;

  return query
  select ob.id, ob.batch_number,
    coalesce(c.customer_name, 'Customer unavailable'),
    coalesce(c.mobile, ''), coalesce(b.branch_name, 'Branch unavailable'),
    ob.order_date, ob.updated_at, coalesce(ob.total_pieces, 0)::integer,
    coalesce(ob.grand_total, 0)::numeric, ob.notes, count(*) over ()
  from public.order_batches ob
  left join public.customers c on c.id = ob.customer_id
  left join public.branches b on b.id = ob.branch_id
  where ob.branch_id = v_employee.branch_id
    and ob.created_by_employee_id = v_employee.id
    and ob.status = 'draft'
    and ob.cancelled_at is null
  order by ob.updated_at desc, ob.id
  limit v_page_size offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.operations_manager_my_draft_orders(integer, integer) from public;
revoke all on function public.operations_manager_my_draft_orders(integer, integer) from anon;
grant execute on function public.operations_manager_my_draft_orders(integer, integer) to authenticated;

do $$
declare
  v_signature text;
  v_source text;
  v_patched text;
  v_pattern text;
  v_match_count integer;
  v_guard constant text := $guard$

  if v_employee.role = 'operations_manager'
     and (
       v_batch.branch_id is distinct from v_employee.branch_id
       or v_batch.created_by_employee_id is distinct from v_employee.id
       or v_batch.status <> 'draft'
       or v_batch.cancelled_at is not null
     ) then
    raise exception 'operations manager draft access denied'
      using errcode = '42501';
  end if;
$guard$;
begin
  foreach v_signature in array array[
    'public.shopkeeper_order_batch_for_edit(uuid)',
    'public.add_order_item(uuid,uuid,uuid,text,integer,numeric,integer,text,text)',
    'public.update_order_item(uuid,integer,uuid,uuid,text,text,integer,boolean,numeric,boolean,text)',
    'public.remove_order_item(uuid)',
    'public.update_order_batch_draft(uuid,text,text,timestamptz,time,boolean,text)'
  ] loop
    select pg_get_functiondef(p.oid) into v_source
    from pg_proc p where p.oid = v_signature::regprocedure;
    if v_source is null then raise exception 'required live function is missing: %', v_signature; end if;
    if position('operations manager draft access denied' in lower(v_source)) > 0 then
      if position('v_batch.branch_id is distinct from v_employee.branch_id' in lower(v_source)) = 0
         or position('v_batch.created_by_employee_id is distinct from v_employee.id' in lower(v_source)) = 0
         or position('v_batch.status <> ''draft''' in lower(v_source)) = 0
         or position('v_batch.cancelled_at is not null' in lower(v_source)) = 0 then
        raise exception 'partial OM draft patch already present: %', v_signature;
      end if;
      continue;
    end if;

    v_pattern := case v_signature
      when 'public.update_order_item(uuid,integer,uuid,uuid,text,text,integer,boolean,numeric,boolean,text)' then
        $pattern$(?is)select\s+ob\.\*\s+into\s+v_batch\s+from\s+public\.order_batches\s+ob\s+where\s+ob\.id\s*=\s*v_old_order\.order_batch_id\s+for\s+update\s*;\s*if\s+not\s+found\s+then\s+raise\s+exception\s+'batch\s+not\s+found'\s+(?:using\s+errcode\s*=\s+'P0001'\s*)?;\s*end\s+if\s*;$pattern$
      when 'public.remove_order_item(uuid)' then
        $pattern$(?is)select\s+ob\.\*\s+into\s+v_batch\s+from\s+public\.order_batches\s+ob\s+where\s+ob\.id\s*=\s*v_order\.order_batch_id\s+for\s+update\s*;\s*if\s+not\s+found\s+then\s+raise\s+exception\s+'batch\s+not\s+found'\s+(?:using\s+errcode\s*=\s+'P0001'\s*)?;\s*end\s+if\s*;$pattern$
      else
        $pattern$(?is)select\s+ob\.\*\s+into\s+v_batch\s+from\s+public\.order_batches\s+ob\s+where\s+ob\.id\s*=\s*p_batch_id\s+for\s+update\s*;\s*if\s+not\s+found\s+then\s+raise\s+exception\s+'batch\s+not\s+found'\s+(?:using\s+errcode\s*=\s+'P0001'\s*)?;\s*end\s+if\s*;$pattern$
    end;

    select count(*) into v_match_count
    from regexp_matches(v_source, v_pattern, 'g');
    if v_match_count <> 1 then
      raise exception 'live batch-loading anchor count invalid for %', v_signature;
    end if;
    v_patched := regexp_replace(v_source, v_pattern, '\&' || v_guard, 'g');
    if position('operations manager draft access denied' in lower(v_patched)) = 0
       or position('v_batch.status <> ''draft''' in lower(v_patched)) = 0 then
      raise exception 'OM draft guard verification failed for %', v_signature;
    end if;
    execute v_patched;
  end loop;
end;
$$;

-- Expected: one row, security_definer = true, authenticated_execute = true.
select p.oid::regprocedure as signature,
       p.prosecdef as security_definer,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.oid = 'public.operations_manager_my_draft_orders(integer,integer)'::regprocedure;

-- Fail explicitly if any secured guard is absent.
do $$
declare
  v_signature text;
  v_oid oid;
  v_guard_signatures constant text[] := array[
    'public.shopkeeper_order_batch_for_edit(uuid)',
    'public.add_order_item(uuid,uuid,uuid,text,integer,numeric,integer,text,text)',
    'public.update_order_item(uuid,integer,uuid,uuid,text,text,integer,boolean,numeric,boolean,text)',
    'public.remove_order_item(uuid)',
    'public.update_order_batch_draft(uuid,text,text,timestamptz,time,boolean,text)'
  ];
begin
  foreach v_signature in array v_guard_signatures loop
    v_oid := to_regprocedure(v_signature);
    if v_oid is null then
      raise exception 'expected secured RPC is missing: %', v_signature;
    end if;
    if position('operations manager draft access denied' in lower(pg_get_functiondef(v_oid))) = 0 then
      raise exception 'OM draft guard is missing: %', v_signature;
    end if;
  end loop;
end;
$$;

-- Fail explicitly if either secured/wrapper overload set is incomplete.
do $$
declare
  v_signature text;
  v_overload_signatures constant text[] := array[
    'public.add_order_item(uuid,uuid,uuid,text,integer,numeric,integer,text,text)',
    'public.add_order_item(uuid,uuid,uuid,text,integer,numeric,integer,integer,text,text)',
    'public.update_order_batch_draft(uuid,text,text,timestamptz,time,boolean,text)',
    'public.update_order_batch_draft(uuid,text,text,timestamptz,time,boolean,integer,text)'
  ];
begin
  foreach v_signature in array v_overload_signatures loop
    if to_regprocedure(v_signature) is null then
      raise exception 'expected overload is missing: %', v_signature;
    end if;
  end loop;
end;
$$;

rollback;
