begin;

-- The live Staging definitions already authorize Operations Managers in these
-- secured implementations. Add only a draft-specific ownership guard. The
-- wrapper overloads are intentionally untouched and continue delegating to
-- their secured implementations.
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
    select pg_get_functiondef(p.oid)
    into v_source
    from pg_proc p
    where p.oid = v_signature::regprocedure;

    if v_source is null then
      raise exception 'required live function is missing: %', v_signature;
    end if;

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

commit;
