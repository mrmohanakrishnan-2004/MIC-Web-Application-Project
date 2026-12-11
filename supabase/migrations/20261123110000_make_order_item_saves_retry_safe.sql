begin;

create table public.order_item_save_requests (
  actor_id uuid not null,
  request_id uuid not null,
  batch_id uuid not null references public.order_batches(id) on delete cascade,
  arguments jsonb not null,
  result jsonb not null,
  primary key (actor_id, request_id)
);

alter table public.order_item_save_requests enable row level security;
revoke all on public.order_item_save_requests from public, anon, authenticated;

create or replace function public.add_order_item_once(
  p_request_id uuid,
  p_batch_id uuid,
  p_service_id uuid,
  p_garment_item_id uuid,
  p_custom_item_name text,
  p_quantity integer,
  p_base_unit_price numeric,
  p_stain_count integer,
  p_bag_count integer,
  p_notes text,
  p_price_override_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  request_arguments jsonb := jsonb_build_array(
    p_batch_id, p_service_id, p_garment_item_id, p_custom_item_name, p_quantity,
    p_base_unit_price, p_stain_count, p_bag_count, p_notes, p_price_override_reason
  );
  previous public.order_item_save_requests%rowtype;
  saved_item jsonb;
begin
  if actor is null or not exists (
    select 1 from public.employees where auth_user_id = actor and is_active
  ) then
    raise exception 'Active employee required' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'Order item request ID is required' using errcode = '22023';
  end if;

  -- Serialize duplicate requests until the item and its response commit together.
  perform pg_advisory_xact_lock(hashtextextended('order-item-save:' || actor::text || ':' || p_request_id::text, 0));

  select * into previous
  from public.order_item_save_requests
  where actor_id = actor and request_id = p_request_id;

  if found then
    if previous.arguments is distinct from request_arguments then
      raise exception 'This item was already saved with different details. Reopen the draft before changing it.'
        using errcode = '22023';
    end if;

    select previous.result || jsonb_build_object(
      'item_quantity', i.quantity,
      'batch_total_pieces', b.total_pieces,
      'batch_base_subtotal', b.base_subtotal,
      'batch_express_charge_total', b.express_charge_total,
      'batch_grand_total', b.grand_total
    )
    into saved_item
    from public.order_items i
    join public.orders o on o.id = i.order_id
    join public.order_batches b on b.id = o.order_batch_id
    where i.id = (previous.result ->> 'order_item_id')::uuid and b.id = previous.batch_id;

    if not found then
      raise exception 'This saved item is no longer in the draft. Reopen the draft before continuing.'
        using errcode = '22023';
    end if;
    return saved_item;
  end if;

  select to_jsonb(item) into strict saved_item
  from public.add_order_item(
    p_batch_id, p_service_id, p_garment_item_id, p_custom_item_name, p_quantity,
    p_base_unit_price, p_stain_count, p_bag_count, p_notes, p_price_override_reason
  ) item;

  insert into public.order_item_save_requests (actor_id, request_id, batch_id, arguments, result)
  values (actor, p_request_id, p_batch_id, request_arguments, saved_item);

  return saved_item;
end;
$function$;

revoke all on function public.add_order_item_once(uuid, uuid, uuid, uuid, text, integer, numeric, integer, integer, text, text) from public, anon;
grant execute on function public.add_order_item_once(uuid, uuid, uuid, uuid, text, integer, numeric, integer, integer, text, text) to authenticated;

commit;
