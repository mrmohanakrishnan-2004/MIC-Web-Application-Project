-- Fix Shopkeeper delivery authorization for branch-transferred orders.
--
-- The live delivery RPC already has the correct payment/readiness/delivery
-- validations, but its non-Operations-Manager branch guard checks the
-- originating order_batches.branch_id.  Payment uses the authoritative
-- branch_transfer_current_location_branch_id(batch_id) helper instead.
--
-- This migration changes only that confirmed branch predicate and fails if the
-- expected live predicate is not present.

begin;

do $migration$
declare
  v_signature constant text := 'public.mark_order_batch_delivered(uuid)';
  v_definition text;
  v_updated_definition text;
  v_old_guard_pattern constant text :=
    'if[[:space:]]+v_employee\.role[[:space:]]*<>[[:space:]]*''operations_manager''[[:space:]]+and[[:space:]]+v_batch\.branch_id[[:space:]]*<>[[:space:]]*v_employee\.branch_id[[:space:]]+then';
  v_new_guard_pattern constant text :=
    'if[[:space:]]+v_employee\.role[[:space:]]*<>[[:space:]]*''operations_manager''[[:space:]]+and[[:space:]]+public\.branch_transfer_current_location_branch_id\(v_batch\.id\)[[:space:]]+is[[:space:]]+distinct[[:space:]]+from[[:space:]]+v_employee\.branch_id[[:space:]]+then';
begin
  select pg_get_functiondef(to_regprocedure(v_signature)) into v_definition;

  if v_definition is null then
    raise exception 'required delivery function is missing: %', v_signature;
  end if;

  if v_definition !~* v_old_guard_pattern then
    raise exception 'expected original delivery branch guard was not found: %', v_signature;
  end if;

  if v_definition ~* v_new_guard_pattern then
    raise exception 'delivery current-location branch guard is already present: %', v_signature;
  end if;

  v_updated_definition := regexp_replace(
    v_definition,
    v_old_guard_pattern,
    'if v_employee.role <> ''operations_manager''
   and public.branch_transfer_current_location_branch_id(v_batch.id)
       is distinct from v_employee.branch_id
then',
    1,
    1,
    'i'
  );

  if v_updated_definition = v_definition then
    raise exception 'delivery branch guard replacement failed: %', v_signature;
  end if;

  if v_updated_definition ~* v_old_guard_pattern then
    raise exception 'original delivery branch guard still remains after replacement: %', v_signature;
  end if;

  if v_updated_definition !~* v_new_guard_pattern then
    raise exception 'new delivery current-location branch guard was not produced: %', v_signature;
  end if;

  execute v_updated_definition;
end
$migration$;

commit;
