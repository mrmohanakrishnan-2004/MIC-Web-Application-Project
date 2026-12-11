-- =========================================================
-- MIC Laundry Management System
-- Fix service-order garment tag legacy sequence conflicts.
--
-- Older batch-level tag generation can leave active tags whose stable
-- tag_code/piece_sequence no longer match the fresh service-order row_number()
-- sequence. Preserve those existing tag identities, reuse tags by physical
-- garment identity, and allocate new missing tags with unused batch-wide
-- piece_sequence values.
-- =========================================================

begin;

create or replace function public.ensure_service_order_garment_piece_tags(
  p_order_id uuid
)
returns table(
  id uuid,
  order_batch_id uuid,
  order_id uuid,
  order_item_id uuid,
  source_order_item_id text,
  tag_code text,
  qr_payload text,
  piece_sequence integer,
  piece_number integer,
  piece_total integer,
  order_number text,
  order_date date,
  customer_id uuid,
  customer_name text,
  customer_mobile text,
  branch_id uuid,
  branch_name text,
  garment_name text,
  service_id uuid,
  service_code text,
  service_name text,
  current_stage text,
  tag_status text,
  created_by_employee_id uuid,
  voided_at timestamptz,
  voided_by_employee_id uuid,
  void_reason text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_employee_branch public.branches;
  v_order public.orders;
  v_batch public.order_batches;
  v_location_branch_id uuid;
begin
  if p_order_id is null then
    raise exception 'order id required'
      using errcode = '22023';
  end if;

  v_auth_user_id := auth.uid();

  if v_auth_user_id is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
  limit 1;

  if not found then
    raise exception 'employee profile not found'
      using errcode = 'P0001';
  end if;

  if not v_employee.is_active then
    raise exception 'inactive employee'
      using errcode = 'P0001';
  end if;

  if v_employee.role not in ('owner', 'admin', 'shopkeeper', 'operations_manager') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if v_employee.branch_id is null then
    raise exception 'employee branch missing'
      using errcode = 'P0001';
  end if;

  select b.*
  into v_employee_branch
  from public.branches b
  where b.id = v_employee.branch_id
  limit 1;

  if not found then
    raise exception 'employee branch not found'
      using errcode = 'P0001';
  end if;

  if not v_employee_branch.is_active then
    raise exception 'employee branch inactive'
      using errcode = 'P0001';
  end if;

  select o.*
  into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'service order not found'
      using errcode = 'P0001';
  end if;

  if v_order.order_batch_id is null then
    raise exception 'service order batch missing'
      using errcode = 'P0001';
  end if;

  select ob.*
  into v_batch
  from public.order_batches ob
  where ob.id = v_order.order_batch_id
  for update;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0001';
  end if;

  v_location_branch_id := public.branch_transfer_current_location_branch_id(v_batch.id);

  if v_employee.role = 'shopkeeper'
     and v_location_branch_id is distinct from v_employee.branch_id then
    raise exception 'branch access denied'
      using errcode = '42501';
  end if;

  if v_batch.status not in ('confirmed', 'partially_completed')
     or v_batch.cancelled_at is not null
     or v_order.status = 'cancelled'
     or v_order.cancelled_at is not null then
    raise exception 'service order is not taggable'
      using errcode = 'P0001';
  end if;

  -- Batch-wide piece_sequence is unique, so allocation must serialize across
  -- sibling service orders in the same batch, not just this selected order.
  perform pg_advisory_xact_lock(
    hashtextextended('garment-tags-batch:' || v_batch.id::text, 0)
  );

  update public.garment_piece_tags gpt
  set
    batch_status = v_batch.status,
    updated_at = now()
  where gpt.order_id = p_order_id
    and gpt.tag_status = 'active'
    and gpt.batch_status is distinct from v_batch.status;

  with source_pieces as (
    select
      oi.id as sp_order_item_id,
      gs.generated_piece_number as sp_piece_number,
      oi.quantity::integer as sp_piece_total,
      row_number() over (
        order by oi.created_at, oi.item_name, oi.id, gs.generated_piece_number
      )::integer as sp_source_order
    from public.order_items oi
    cross join lateral generate_series(1, greatest(oi.quantity, 0)) as gs(generated_piece_number)
    where oi.order_id = p_order_id
      and oi.quantity > 0
  ),
  missing_pieces as (
    select
      sp.sp_order_item_id,
      sp.sp_piece_number,
      sp.sp_piece_total,
      row_number() over (
        order by sp.sp_source_order, sp.sp_order_item_id, sp.sp_piece_number
      )::integer as missing_rank
    from source_pieces sp
    where not exists (
      select 1
      from public.garment_piece_tags existing
      where existing.order_id = p_order_id
        and existing.order_item_id = sp.sp_order_item_id
        and existing.piece_number = sp.sp_piece_number
        and existing.tag_status = 'active'
    )
  ),
  missing_count as (
    select count(*)::integer as total_missing
    from missing_pieces
  ),
  sequence_seed as (
    select coalesce(max(gpt.piece_sequence), 0)::integer as max_piece_sequence
    from public.garment_piece_tags gpt
    where gpt.order_batch_id = v_batch.id
  ),
  candidate_sequences as (
    select
      candidate_sequence::integer as piece_sequence,
      row_number() over (order by candidate_sequence)::integer as candidate_rank
    from sequence_seed seed
    cross join missing_count mc
    cross join lateral generate_series(
      seed.max_piece_sequence + 1,
      seed.max_piece_sequence + greatest(mc.total_missing * 3, mc.total_missing + 1000)
    ) as gs(candidate_sequence)
    where mc.total_missing > 0
      and not exists (
        select 1
        from public.garment_piece_tags existing_sequence
        where existing_sequence.order_batch_id = v_batch.id
          and existing_sequence.piece_sequence = gs.candidate_sequence
      )
      and not exists (
        select 1
        from public.garment_piece_tags existing_code
        where existing_code.tag_code = v_order.order_number || '-' || lpad(gs.candidate_sequence::text, 3, '0')
      )
  ),
  pieces_to_insert as (
    select
      mp.sp_order_item_id,
      mp.sp_piece_number,
      mp.sp_piece_total,
      cs.piece_sequence
    from missing_pieces mp
    join candidate_sequences cs on cs.candidate_rank = mp.missing_rank
  )
  insert into public.garment_piece_tags as target_tag (
    order_batch_id,
    order_id,
    batch_status,
    order_item_id,
    source_order_item_id,
    tag_code,
    qr_payload,
    piece_sequence,
    piece_number,
    piece_total,
    order_number,
    order_date,
    customer_id,
    customer_name,
    customer_mobile,
    branch_id,
    branch_name,
    garment_name,
    service_id,
    service_code,
    service_name,
    current_stage,
    tag_status,
    created_by_employee_id,
    created_at,
    updated_at
  )
  select
    v_batch.id,
    v_order.id,
    v_batch.status,
    oi.id,
    oi.id,
    v_order.order_number || '-' || lpad(pi.piece_sequence::text, 3, '0'),
    v_order.order_number || '-' || lpad(pi.piece_sequence::text, 3, '0'),
    pi.piece_sequence,
    pi.sp_piece_number,
    pi.sp_piece_total,
    v_order.order_number,
    v_batch.order_date,
    c.id,
    coalesce(c.customer_name, ''),
    c.mobile,
    v_batch.branch_id,
    coalesce(b.branch_name, ''),
    oi.item_name,
    v_order.service_id,
    v_order.service_code_snapshot,
    coalesce(v_order.service_name_snapshot, oi.service_name, 'Service'),
    v_order.current_stage,
    'active',
    v_employee.id,
    now(),
    now()
  from pieces_to_insert pi
  join public.order_items oi on oi.id = pi.sp_order_item_id
  left join public.customers c on c.id = v_batch.customer_id
  left join public.branches b on b.id = v_batch.branch_id;

  return query
  select
    gpt.id::uuid,
    gpt.order_batch_id::uuid,
    gpt.order_id::uuid,
    gpt.order_item_id::uuid,
    gpt.source_order_item_id::text,
    gpt.tag_code::text,
    gpt.qr_payload::text,
    gpt.piece_sequence::integer,
    gpt.piece_number::integer,
    gpt.piece_total::integer,
    gpt.order_number::text,
    gpt.order_date::date,
    gpt.customer_id::uuid,
    gpt.customer_name::text,
    gpt.customer_mobile::text,
    gpt.branch_id::uuid,
    gpt.branch_name::text,
    gpt.garment_name::text,
    gpt.service_id::uuid,
    gpt.service_code::text,
    gpt.service_name::text,
    gpt.current_stage::text,
    gpt.tag_status::text,
    gpt.created_by_employee_id::uuid,
    gpt.voided_at::timestamptz,
    gpt.voided_by_employee_id::uuid,
    gpt.void_reason::text,
    gpt.created_at::timestamptz,
    gpt.updated_at::timestamptz
  from public.garment_piece_tags gpt
  where gpt.order_id = p_order_id
    and gpt.tag_status = 'active'
  order by gpt.piece_sequence, gpt.piece_number, gpt.created_at, gpt.id;
end;
$function$;

revoke execute on function public.ensure_service_order_garment_piece_tags(uuid) from public;
revoke execute on function public.ensure_service_order_garment_piece_tags(uuid) from anon;
grant execute on function public.ensure_service_order_garment_piece_tags(uuid) to authenticated;

commit;
