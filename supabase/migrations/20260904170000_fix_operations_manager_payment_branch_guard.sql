-- Permit Operations Managers to record payment for legitimate existing batches
-- across branches while preserving all other payment authorization and rules.
begin;

do $migration$
declare
  v_signature constant text := 'public.record_order_batch_payment(uuid,numeric,text,text,text,text,timestamptz)';
  v_definition text;
  v_updated_definition text;
begin
  select pg_get_functiondef(to_regprocedure(v_signature)) into v_definition;
  if v_definition is null then
    raise exception 'required payment function is missing: %', v_signature;
  end if;

  v_updated_definition := regexp_replace(
    v_definition,
    'if[[:space:]]+public\.branch_transfer_current_location_branch_id\(v_batch\.id\)[[:space:]]+is[[:space:]]+distinct[[:space:]]+from[[:space:]]+v_employee\.branch_id[[:space:]]+then',
    'if v_employee.role <> ''operations_manager'' and public.branch_transfer_current_location_branch_id(v_batch.id) is distinct from v_employee.branch_id then',
    1,
    0,
    'i'
  );

  if v_updated_definition = v_definition then
    raise exception 'expected payment branch guard was not found: %', v_signature;
  end if;

  execute v_updated_definition;
end
$migration$;

commit;
