begin;

create or replace function public.void_tags_for_removed_garment_pieces()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  remaining_pieces integer := 0;
begin
  if tg_op = 'UPDATE' then
    if new.quantity >= old.quantity then
      return new;
    end if;
    remaining_pieces := greatest(new.quantity, 0);
  end if;

  update public.garment_piece_tags as tag
  set tag_status = 'void',
      voided_at = now(),
      updated_at = now(),
      voided_by_employee_id = (
        select employee.id from public.employees as employee
        where employee.auth_user_id = auth.uid()
        limit 1
      ),
      void_reason = 'Garment piece removed from order'
  where tag.order_id = old.order_id
    and tag.source_order_item_id = old.id
    and tag.tag_status = 'active'
    and tag.piece_number > remaining_pieces;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.void_tags_for_removed_garment_pieces() from public, anon, authenticated;

create or replace trigger void_tags_for_removed_garment_pieces
before delete or update of quantity on public.order_items
for each row execute function public.void_tags_for_removed_garment_pieces();

-- Repair tags left active by edits made before the trigger was installed.
-- Imported batches are excluded because their source item links can differ.
update public.garment_piece_tags as tag
set tag_status = 'void',
    voided_at = now(),
    updated_at = now(),
    void_reason = 'Garment piece removed from order'
where tag.tag_status = 'active'
  and tag.source_order_item_id is not null
  and not exists (
    select 1 from public.order_import_provenance as provenance
    where provenance.order_batch_id = tag.order_batch_id
  )
  and not exists (
    select 1 from public.order_items as item
    where item.id = tag.source_order_item_id
      and item.order_id = tag.order_id
      and item.quantity >= tag.piece_number
  );

commit;
