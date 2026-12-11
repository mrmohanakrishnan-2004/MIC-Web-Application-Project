begin;

-- Preserve the deployed report and correction logic. Only extend its existing
-- active-employee role gates to the Owner reports workflow.
do $migration$
declare
  target regprocedure;
  source text;
  needle text;
  replacement text;
begin
  for target, needle, replacement in
    select * from (values
      ('public.operations_delivered_payment_reviews(date,date,uuid,text,text,text,integer,integer)'::regprocedure,
       'and is_active and role=''operations_manager''',
       'and is_active and role in (''operations_manager'',''owner'')'),
      ('public.operations_manage_payment(uuid,uuid,text,date,date,boolean,text,boolean)'::regprocedure,
       'e.role <> ''operations_manager''',
       'e.role not in (''operations_manager'',''owner'')')
    ) as patches(signature, old_guard, new_guard)
  loop
    source := pg_get_functiondef(target);
    if strpos(source, replacement) > 0 then continue; end if;
    if strpos(source, needle) = 0 then
      raise exception 'Unexpected authorization definition for %', target;
    end if;
    source := replace(source, needle, replacement);
    source := replace(source, 'Operations Manager access required', 'Owner or Operations Manager access required');
    execute source;
  end loop;
end $migration$;

commit;
