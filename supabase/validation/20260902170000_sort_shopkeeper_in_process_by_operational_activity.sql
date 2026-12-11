-- Read-only validation for operational-activity ordering.
do $$
declare
  v_definition text;
  v_signature constant text := 'public.shopkeeper_in_process_batches(text,date,date,text,uuid,text,text,uuid,boolean,boolean,text,text,integer,integer)';
begin
  select pg_get_functiondef(v_signature::regprocedure) into v_definition;
  if v_definition is null then
    raise exception 'shopkeeper_in_process_batches signature is missing';
  end if;

  if position('coalesce(c.transfer_acknowledged_at, c.placed_at)' in lower(v_definition)) = 0 then
    raise exception 'placed sort must prefer transfer acknowledgement time';
  end if;
  if position('c.transfer_acknowledged_at' in lower(v_definition)) = 0 then
    raise exception 'transfer acknowledgement timestamp is not available to the sort';
  end if;
  if position('c.placed_at desc' in lower(v_definition)) = 0 then
    raise exception 'deterministic placed sort fallback is missing';
  end if;
  if position('limit v_page_size' in lower(v_definition)) = 0 or position('offset v_offset' in lower(v_definition)) = 0 then
    raise exception 'pagination contract changed';
  end if;

  raise notice 'operational activity ordering validation passed';
end;
$$;
