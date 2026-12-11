-- Read-only validation for default operational ordering.
do $$
declare
  v_definition text;
  v_signature constant text := 'public.shopkeeper_in_process_batches(text,date,date,text,uuid,text,text,uuid,boolean,boolean,text,text,integer,integer)';
begin
  select pg_get_functiondef(v_signature::regprocedure) into v_definition;
  if v_definition is null then
    raise exception 'shopkeeper_in_process_batches signature is missing';
  end if;
  if position('when v_sort_by = ''placed'' then 1 when c.overdue_priority' in lower(v_definition)) = 0 then
    raise exception 'default placed ordering still lets overdue priority lead';
  end if;
  if position('when v_sort_by = ''placed'' then coalesce(c.transfer_acknowledged_at, c.placed_at) end desc' in lower(v_definition)) = 0 then
    raise exception 'default placed ordering does not use operational activity';
  end if;
  if position('c.order_batch_id desc' in lower(v_definition)) = 0 then
    raise exception 'deterministic batch tie-breaker is missing';
  end if;
  if position('limit v_page_size' in lower(v_definition)) = 0 or position('offset v_offset' in lower(v_definition)) = 0 then
    raise exception 'pagination contract changed';
  end if;
  raise notice 'default operational ordering validation passed';
end;
$$;
