begin;

-- Patch the staging allocator in place so branch checks, transfer guards, and
-- the existing MIC-GARMENT QR format remain intact.
do $migration$
declare
  definition text := pg_get_functiondef('public.ensure_service_order_garment_piece_tags(uuid)'::regprocedure);
  allocation_marker text := '    WITH source_pieces AS (';
  old_seed text := $old$+ coalesce((select max(existing_piece.piece_sequence)
                          from public.garment_piece_tags existing_piece
                          where existing_piece.order_batch_id = v_batch.id), 0) AS sp_piece_sequence$old$;
  new_seed text := $new$+ greatest(
                coalesce((select max(existing_piece.piece_sequence)
                          from public.garment_piece_tags existing_piece
                          where existing_piece.order_batch_id = v_batch.id), 0),
                coalesce((select max(case when suffix.value ~ '^[0-9]{1,9}$'
                                          then suffix.value::integer end)
                          from public.garment_piece_tags existing_code
                          cross join lateral (values (
                            substring(existing_code.tag_code from length(v_order.order_number) + 2)
                          )) suffix(value)
                          where starts_with(existing_code.tag_code, v_order.order_number || '-')), 0)
              ) AS sp_piece_sequence$new$;
  old_padding text := 'lpad(mp.sp_piece_sequence::text, 3, ''0'')';
  new_padding text := 'lpad(mp.sp_piece_sequence::text, greatest(3, length(mp.sp_piece_sequence::text)), ''0'')';
  old_void_guard text := '         AND gpt.tag_status <> ''active''';
  new_void_guard text := E'         AND gpt.tag_status <> ''active''\n         AND gpt.void_reason IS DISTINCT FROM ''Garment piece removed from order''';
begin
  if position(new_seed in definition) > 0 then return; end if;

  if position(allocation_marker in definition) = 0 or position(old_seed in definition) = 0
    or position(old_padding in definition) = 0 or position(old_void_guard in definition) = 0 then
    raise exception 'Unexpected garment tag allocator definition; review before applying';
  end if;

  definition := replace(definition, allocation_marker,
    E'    PERFORM pg_advisory_xact_lock(hashtextextended(''garment-tag-code:'' || v_order.order_number, 0));\n\n'
    || allocation_marker);
  definition := replace(definition, old_seed, new_seed);
  definition := replace(definition, old_padding, new_padding);
  definition := replace(definition, old_void_guard, new_void_guard);
  execute definition;
end
$migration$;

commit;
