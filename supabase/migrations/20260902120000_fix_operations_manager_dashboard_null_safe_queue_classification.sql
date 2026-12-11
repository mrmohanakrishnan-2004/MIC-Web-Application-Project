-- Replace only nullable transfer predicates in the deployed summary function.
do $migration$
declare
  v_oid oid := 'public.operations_manager_dashboard_summary(uuid,text,text,text,text,text)'::regprocedure;
  v_def text;
  v_new text;
begin
  select pg_get_functiondef(v_oid) into v_def;
  if v_def is null then raise exception 'summary function is missing'; end if;
  v_new := replace(v_def,
    'f.transfer_status in (''received_at_main_branch'', ''received'')',
    'coalesce(f.transfer_status in (''received_at_main_branch'', ''received''), false)');
  v_new := replace(v_new,
    'f.transfer_status in (''in_transit'', ''overdue_not_received'')',
    'coalesce(f.transfer_status in (''in_transit'', ''overdue_not_received''), false)');
  if v_new = v_def then raise exception 'no nullable transfer predicates found'; end if;
  execute v_new;
end
$migration$;
