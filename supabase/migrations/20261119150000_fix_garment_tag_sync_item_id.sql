begin;

create or replace function public.sync_tag_counts_after_garment_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.garment_piece_tags tag
    where tag.order_id = new.order_id and tag.tag_status = 'active'
  ) then
    perform public.ensure_service_order_garment_piece_tags(new.order_id);

    update public.garment_piece_tags tag
    set piece_total = new.quantity,
        updated_at = now()
    where tag.order_id = new.order_id
      and tag.order_item_id = new.id
      and tag.tag_status = 'active';
  end if;

  return new;
end;
$$;

revoke all on function public.sync_tag_counts_after_garment_edit() from public, anon, authenticated;

commit;
