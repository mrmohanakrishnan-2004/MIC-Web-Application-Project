-- Prioritize the latest operational event for the default In Process sort.
-- Transfer receipt is intentionally preferred without changing order identity
-- or the RPC result contract.
do $$
declare
  v_definition text;
  v_updated text;
  v_signature constant text := 'public.shopkeeper_in_process_batches(text,date,date,text,uuid,text,text,uuid,boolean,boolean,text,text,integer,integer)';
begin
  select pg_get_functiondef(v_signature::regprocedure) into v_definition;
  if v_definition is null then
    raise exception 'shopkeeper_in_process_batches signature is missing';
  end if;

  if position('coalesce(c.transfer_acknowledged_at, c.placed_at)' in lower(v_definition)) > 0 then
    return;
  end if;

  v_updated := replace(
    v_definition,
    'case when v_sort_by = ''placed'' and v_sort_direction = ''asc'' then c.placed_at end asc,',
    'case when v_sort_by = ''placed'' and v_sort_direction = ''asc'' then coalesce(c.transfer_acknowledged_at, c.placed_at) end asc,'
  );
  v_updated := replace(
    v_updated,
    'case when v_sort_by = ''placed'' and v_sort_direction = ''desc'' then c.placed_at end desc,',
    'case when v_sort_by = ''placed'' and v_sort_direction = ''desc'' then coalesce(c.transfer_acknowledged_at, c.placed_at) end desc,'
  );

  if v_updated = v_definition then
    raise exception 'placed sort expressions were not found in shopkeeper_in_process_batches';
  end if;

  execute v_updated;
end;
$$;
