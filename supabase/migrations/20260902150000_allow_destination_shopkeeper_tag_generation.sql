-- Allow a destination Shopkeeper to generate tags after a received transfer.
-- Origin branch metadata remains unchanged; only physical-location authorization changes.
begin;

do $migration$
declare
  v_signature text;
  v_definition text;
  v_updated_definition text;
begin
  foreach v_signature in array array[
    'public.ensure_order_bag_tags(uuid)',
    'public.ensure_garment_piece_tags(uuid)'
  ] loop
    select pg_get_functiondef(to_regprocedure(v_signature)) into v_definition;
    if v_definition is null then
      raise exception 'required tag function is missing: %', v_signature;
    end if;

    v_updated_definition := replace(
      v_definition,
      'v_batch.branch_id <> v_employee.branch_id',
      'public.branch_transfer_current_location_branch_id(p_order_batch_id) is distinct from v_employee.branch_id'
    );

    if v_updated_definition = v_definition then
      raise exception 'expected Shopkeeper branch guard was not found: %', v_signature;
    end if;

    execute v_updated_definition;
  end loop;
end
$migration$;

commit;
