-- Default latest/placed ordering must show newly active work before old
-- overdue backlog. Explicit sort modes retain their existing overdue priority.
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

  if position('when v_sort_by = ''placed'' then 1 when c.overdue_priority' in lower(v_definition)) > 0 then
    return;
  end if;

  v_updated := replace(
    v_definition,
    'case when c.overdue_priority then 0 else 1 end asc,',
    'case when v_sort_by = ''placed'' then 1 when c.overdue_priority then 0 else 1 end asc,'
  );
  v_updated := replace(
    v_updated,
    'case when c.overdue_priority then c.overdue_days end desc nulls last,',
    'case when v_sort_by = ''placed'' then null when c.overdue_priority then c.overdue_days end desc nulls last,'
  );
  v_updated := replace(
    v_updated,
    E'c.placed_at desc\n  limit v_page_size',
    E'c.placed_at desc,\n    c.order_batch_id desc\n  limit v_page_size'
  );

  if v_updated = v_definition then
    raise exception 'overdue/default sort expressions were not found';
  end if;

  execute v_updated;
end;
$$;
