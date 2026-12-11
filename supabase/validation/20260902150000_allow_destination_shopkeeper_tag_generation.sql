do $validation$
declare
  v_signature text;
  v_definition text;
begin
  foreach v_signature in array array[
    'public.ensure_order_bag_tags(uuid)',
    'public.ensure_garment_piece_tags(uuid)'
  ] loop
    select pg_get_functiondef(to_regprocedure(v_signature)) into v_definition;
    if v_definition is null then
      raise exception 'required tag function is missing: %', v_signature;
    end if;
    if position('public.branch_transfer_current_location_branch_id(p_order_batch_id) is distinct from v_employee.branch_id' in v_definition) = 0 then
      raise exception 'current-location Shopkeeper authorization is missing: %', v_signature;
    end if;
  end loop;
end
$validation$;

select
  'destination_shopkeeper_tag_authorization'::text as check_name,
  true as current_location_guard_present,
  'Read-only metadata validation; manually exercise tag generation after receipt.'::text as note;
