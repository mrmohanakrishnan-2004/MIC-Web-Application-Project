-- MIC Laundry Management System
-- Correct Operations Manager Phase 2 structural edit stage-history actor column.
--
-- Staging may already have public.operations_update_confirmed_order_batch_structural
-- installed with an insert into public.order_stage_history(..., started_by).
-- The live order_stage_history schema uses created_by. Patch only that column
-- name in the existing function body, preserving the currently installed
-- structural-edit logic, including any later waiting-stage corrections.

do $$
declare
  v_signature constant text := 'public.operations_update_confirmed_order_batch_structural(uuid,jsonb,jsonb,jsonb)';
  v_source text;
  v_patched text;
begin
  if to_regclass('public.order_stage_history') is null then
    raise exception 'required table missing: public.order_stage_history';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'order_stage_history'
      and column_name = 'created_by'
  ) then
    raise exception 'required column missing: public.order_stage_history.created_by';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'order_stage_history'
      and column_name = 'started_by'
  ) then
    raise exception 'unexpected column exists: public.order_stage_history.started_by';
  end if;

  select pg_get_functiondef(p.oid)
  into v_source
  from pg_proc p
  where p.oid = v_signature::regprocedure;

  if v_source is null then
    raise exception 'required function missing: %', v_signature;
  end if;

  if position('order_stage_history(order_id, stage_id, started_at, notes, started_by)' in v_source) = 0 then
    if position('order_stage_history(order_id, stage_id, started_at, notes, created_by)' in v_source) > 0 then
      return;
    end if;

    raise exception 'expected order_stage_history actor-column insert not found in %', v_signature;
  end if;

  v_patched := replace(
    v_source,
    'order_stage_history(order_id, stage_id, started_at, notes, started_by)',
    'order_stage_history(order_id, stage_id, started_at, notes, created_by)'
  );

  if position('order_stage_history(order_id, stage_id, started_at, notes, started_by)' in v_patched) > 0
     or position('order_stage_history(order_id, stage_id, started_at, notes, created_by)' in v_patched) = 0 then
    raise exception 'stage-history actor-column patch verification failed';
  end if;

  execute v_patched;
end;
$$;

comment on function public.operations_update_confirmed_order_batch_structural(uuid, jsonb, jsonb, jsonb)
  is 'Operations Manager Phase 2 confirmed-order structural edits. Corrects new-service stage-history actor column to order_stage_history.created_by while preserving existing structural edit logic.';
