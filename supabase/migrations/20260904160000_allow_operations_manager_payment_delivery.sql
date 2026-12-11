-- Allow Operations Managers to perform legitimate existing-batch payment and delivery actions.
-- Existing function bodies, validation, return shapes, and grants are preserved by
-- replacing only the role and branch-scope predicates in the live definitions.
begin;

do $migration$
declare
  v_signature text;
  v_definition text;
  v_updated_definition text;
begin
  foreach v_signature in array array[
    'public.get_order_batch_payment_summary(uuid)',
    'public.record_order_batch_payment(uuid,numeric,text,text,text,text,timestamptz)',
    'public.mark_order_batch_delivered(uuid)'
  ] loop
    select pg_get_functiondef(to_regprocedure(v_signature)) into v_definition;
    if v_definition is null then
      raise exception 'required function is missing: %', v_signature;
    end if;

    v_updated_definition := replace(
      v_definition,
      'v_employee.role not in (''owner'', ''admin'', ''shopkeeper'')',
      'v_employee.role not in (''owner'', ''admin'', ''shopkeeper'', ''operations_manager'')'
    );
    if v_updated_definition = v_definition then
      raise exception 'expected role guard was not found: %', v_signature;
    end if;

    v_updated_definition := replace(
      v_updated_definition,
      'if v_batch.branch_id <> v_employee.branch_id then',
      'if v_employee.role <> ''operations_manager'' and v_batch.branch_id <> v_employee.branch_id then'
    );
    if v_updated_definition = v_definition then
      raise exception 'expected branch guard was not found: %', v_signature;
    end if;

    execute v_updated_definition;
  end loop;
end
$migration$;

commit;
