
-- MIC Laundry Management System
-- Fail closed for Operations Manager Phase 2 structural edits when batch-level
-- payments cannot be safely attributed to service orders.
--
-- Staging may already have public.operations_update_confirmed_order_batch_structural
-- installed. Patch the currently installed function body only by inserting the
-- multi-service unallocated-payment guard after editable service orders are
-- identified and before any writes. This preserves the installed waiting-stage
-- correction, created_by actor-column correction, SECURITY DEFINER, search_path,
-- return type, grants, and signature.

do $$
declare
  v_signature constant text := 'public.operations_update_confirmed_order_batch_structural(uuid,jsonb,jsonb,jsonb)';
  v_source text;
  v_patched text;
  v_anchor text := $anchor$  if cardinality(v_existing_order_ids) = 0 then
    raise exception 'order batch has no editable service orders' using errcode = 'P0001';
  end if;
$anchor$;
  v_guard text := $guard$
  if cardinality(v_existing_order_ids) > 1
     and exists (
       select 1
       from public.payments p
       where p.order_batch_id = v_batch.id
         and p.order_id is null
         and p.is_voided = false
     ) then
    raise exception 'structural edits are blocked for multi-service batches with unallocated payments'
      using errcode = '22023';
  end if;
$guard$;
  v_anchor_count integer;
begin
  if to_regclass('public.payments') is null then
    raise exception 'required table missing: public.payments';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'payments'
      and column_name in ('order_batch_id', 'order_id', 'is_voided')
    group by table_schema, table_name
    having count(*) = 3
  ) then
    raise exception 'required payment columns missing';
  end if;

  select pg_get_functiondef(p.oid)
  into v_source
  from pg_proc p
  where p.oid = v_signature::regprocedure;

  if v_source is null then
    raise exception 'required function missing: %', v_signature;
  end if;

  if position('structural edits are blocked for multi-service batches with unallocated payments' in v_source) > 0 then
    if position('p.order_id is null' in v_source) = 0
       or position('cardinality(v_existing_order_ids) > 1' in v_source) = 0 then
      raise exception 'partial unallocated-payment structural edit guard already present';
    end if;
    return;
  end if;

  v_anchor_count := (
    length(v_source) - length(replace(v_source, v_anchor, ''))
  ) / greatest(length(v_anchor), 1);

  if v_anchor_count <> 1 then
    raise exception 'expected structural-edit guard anchor count invalid: %', v_anchor_count;
  end if;

  v_patched := replace(v_source, v_anchor, v_anchor || v_guard);

  if position('structural edits are blocked for multi-service batches with unallocated payments' in v_patched) = 0
     or position('p.order_id is null' in v_patched) = 0
     or position('cardinality(v_existing_order_ids) > 1' in v_patched) = 0 then
    raise exception 'unallocated-payment structural edit guard verification failed';
  end if;

  execute v_patched;
end;
$$;

comment on function public.operations_update_confirmed_order_batch_structural(uuid, jsonb, jsonb, jsonb)
  is 'Operations Manager Phase 2 confirmed-order structural edits. Blocks multi-service structural edits when unallocated batch payments are present; preserves payment rows, service order ids/order numbers where possible, and rejects unsafe tagged/transferred/processed edits.';
