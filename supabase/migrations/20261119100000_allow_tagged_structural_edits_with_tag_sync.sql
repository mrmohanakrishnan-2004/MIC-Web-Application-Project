-- Allow Operations Manager garment-count edits on already-tagged orders.
-- Existing tags are preserved, removed pieces are voided by the preceding
-- 20261118170000 trigger, and missing tags are generated after the item write.

begin;

do $$
declare
  function_definition text;
  guard_start integer;
  guard_end integer;
  tagged_guard_marker text := E'\n  if exists (\n    select 1\n    from public.garment_piece_tags';
  next_guard_marker text := E'\n  if exists (\n    select 1\n    from public.order_bag_tags';
begin
  select pg_get_functiondef(p.oid)
    into function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_update_confirmed_order_batch_structural'
    and p.pronargs = 4;

  if function_definition is null then
    raise exception 'operations structural edit function is not installed';
  end if;

  guard_start := strpos(function_definition, tagged_guard_marker);
  if guard_start = 0 then
    raise exception 'tagged garment guard was not found in structural edit function';
  end if;

  guard_end := strpos(substring(function_definition from guard_start + 1), next_guard_marker);
  if guard_end = 0 then
    raise exception 'bag tag guard marker was not found after tagged garment guard';
  end if;

  function_definition := left(function_definition, guard_start - 1)
    || substring(function_definition from guard_start + guard_end);
  execute function_definition;
end $$;

create or replace function public.sync_tag_counts_after_garment_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.garment_piece_tags tag
    where tag.order_id = new.order_id
      and tag.tag_status = 'active'
  ) then
    perform public.ensure_service_order_garment_piece_tags(new.order_id);

    update public.garment_piece_tags tag
    set piece_total = new_item.quantity,
        updated_at = now()
    from public.order_items new_item
    where new_item.id = tag.order_item_id
      and tag.order_id = new.order_id
      and new_item.id = new.id
      and tag.tag_status = 'active';
  end if;

  return new;
end;
$$;

revoke all on function public.sync_tag_counts_after_garment_edit() from public, anon, authenticated;

drop trigger if exists sync_tag_counts_after_garment_edit on public.order_items;
create trigger sync_tag_counts_after_garment_edit
after insert or update of quantity on public.order_items
for each row execute function public.sync_tag_counts_after_garment_edit();

commit;
