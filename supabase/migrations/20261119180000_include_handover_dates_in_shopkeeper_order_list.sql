-- Carry handover dates through the existing authorized order-list response.
-- Keep the function signature, branch filters and grants unchanged.
do $migration$
declare
  target regprocedure := to_regprocedure(
    'public.shopkeeper_in_process_batches(text,date,date,text,uuid,text,text,uuid,boolean,boolean,text,text,integer,integer)'
  );
  original text;
  patched text;
  expected_pair constant text := '''expectedDeliveryTime'', o.expected_delivery_time';
begin
  if target is null then
    raise exception 'Shopkeeper order-list function is missing';
  end if;

  original := pg_get_functiondef(target);
  if strpos(original, '''actualDeliveryDate'', o.actual_delivery_date') > 0
    and strpos(original, '''deliveredAt'', o.delivered_at') > 0 then
    return;
  end if;

  patched := regexp_replace(
    original,
    '(o\.expected_delivery_time,)(\s+o\.created_at,)',
    E'\\1\n      o.actual_delivery_date,\n      o.delivered_at,\\2'
  );
  if patched = original or strpos(patched, expected_pair) = 0 then
    raise exception 'Shopkeeper order-list function format does not match the delivery-date migration';
  end if;

  patched := replace(
    patched,
    expected_pair,
    expected_pair || E',\n            ''actualDeliveryDate'', o.actual_delivery_date,\n            ''deliveredAt'', o.delivered_at'
  );
  execute patched;
end;
$migration$;
