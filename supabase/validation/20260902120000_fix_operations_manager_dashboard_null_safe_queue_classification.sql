do $validation$
declare
  v_def text;
begin
  select pg_get_functiondef('public.operations_manager_dashboard_summary(uuid,text,text,text,text,text)'::regprocedure)
    into v_def;
  if v_def is null then raise exception 'summary function is missing'; end if;
  if position('coalesce(f.transfer_status in (''received_at_main_branch'', ''received''), false)' in v_def) = 0 then
    raise exception 'NULL-safe transfer exclusion is missing';
  end if;
  if position('coalesce(f.transfer_status in (''in_transit'', ''overdue_not_received''), false)' in v_def) = 0 then
    raise exception 'NULL-safe transfer inclusion is missing';
  end if;
end
$validation$;

select
  'operations_manager_dashboard_summary'::text as function_name,
  true as null_safe_transfer_predicates,
  'Use the existing CM2 + Today summary query to verify expected counts.'::text as note;
