-- REVIEW ONLY / STAGING ONLY. Do not execute without approval.
-- Adds the existing, employee-bound Global Search grant alternative to the
-- live ensure_garment_piece_tags Shopkeeper branch guard.
-- All other function text is preserved from the corrected Staging snapshot.

begin;

do $migration$
declare
  v_signature constant text := 'public.ensure_garment_piece_tags(uuid)';
  v_definition text;
  v_old_block constant text := $old$
  if v_employee.role = 'shopkeeper'
     and public.branch_transfer_current_location_branch_id(p_order_batch_id) is distinct from v_employee.branch_id then
    raise exception 'Shopkeeper cannot access another branch';
  end if;
$old$;
  v_new_block constant text := $new$
  if v_employee.role = 'shopkeeper'
     and public.branch_transfer_current_location_branch_id(p_order_batch_id) is distinct from v_employee.branch_id
     and not public.shopkeeper_has_search_order_access(
       null::uuid,
       p_order_batch_id
     ) then
    raise exception 'Shopkeeper cannot access another branch';
  end if;
$new$;
begin
  select pg_get_functiondef(v_signature::regprocedure) into v_definition;
  if v_definition is null then
    raise exception 'required function is missing: %', v_signature;
  end if;
  if md5(replace(replace(v_definition, chr(13) || chr(10), chr(10)), chr(13), chr(10)))
     <> '5414951cd5d34b26a8f2fd0779d0baea' then
    raise exception 'unexpected live definition hash for %', v_signature;
  end if;
  if (length(v_definition) - length(replace(v_definition, v_old_block, ''))) / length(v_old_block) <> 1 then
    raise exception 'expected exactly one original Shopkeeper guard in %', v_signature;
  end if;
  v_definition := replace(v_definition, v_old_block, v_new_block);
  execute v_definition;
end;
$migration$;

commit;
