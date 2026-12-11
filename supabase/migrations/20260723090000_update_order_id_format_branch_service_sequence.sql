-- =========================================================
-- MIC Laundry Management System
-- Production Order ID format update
--
-- New format:
-- <BRANCH>-<SERVICE><4-DIGIT-SEQUENCE>
--
-- Examples:
-- TN-I0001
-- TN-WI0002
-- TN-DC0003
-- TN-SP0004
-- TN-SR0005
--
-- This preserves:
-- - one public.order_batches row per customer visit
-- - one public.orders row per selected service under the same order_batch_id
-- - the existing public.branch_service_order_counters atomic counter table
-- - the existing public.orders.order_number unique constraint
-- - the existing branch/service/sequence unique protection
-- Customer IDs/customer_code remain unchanged and internal only.
-- =========================================================

create or replace function public.next_branch_service_order_number(
  p_branch_id uuid,
  p_service_id uuid
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_branch_prefix text;
  v_service_code text;
  v_visible_service_code text;
  v_sequence bigint;
begin
  if p_branch_id is null then
    raise exception 'branch id required'
      using errcode = '22023';
  end if;

  if p_service_id is null then
    raise exception 'service id required'
      using errcode = '22023';
  end if;

  select upper(btrim(b.order_prefix))
  into v_branch_prefix
  from public.branches b
  where b.id = p_branch_id
    and b.is_active = true;

  if not found then
    raise exception 'active branch not found'
      using errcode = 'P0001';
  end if;

  if v_branch_prefix is null or v_branch_prefix = '' then
    raise exception 'order prefix is not configured for branch %', p_branch_id
      using errcode = 'P0001';
  end if;

  select upper(btrim(s.service_code))
  into v_service_code
  from public.services s
  where s.id = p_service_id
    and s.is_active = true;

  if not found then
    raise exception 'active service not found'
      using errcode = 'P0001';
  end if;

  if v_service_code is null or v_service_code = '' then
    raise exception 'service code is not configured for service %', p_service_id
      using errcode = 'P0001';
  end if;

  -- Convert existing durable service master codes to the approved visible
  -- short service code. The service_id remains the permanent counter key, so
  -- each branch + service sequence is independent and concurrency-safe.
  v_visible_service_code := case
    when v_service_code = 'IRON' then 'I'
    when v_service_code = 'LAUNDRY_IRON' then 'WI'
    when v_service_code = 'DRY_CLEAN' then 'DC'
    when v_service_code = 'SAREE_PREPLEAT' then 'SP'
    when v_service_code = 'SPOT_REMOVE' then 'SR'
    else v_service_code
  end;

  insert into public.branch_service_order_counters (
    branch_id,
    service_id,
    next_sequence
  )
  values (
    p_branch_id,
    p_service_id,
    2
  )
  on conflict (branch_id, service_id)
  do update
    set next_sequence = public.branch_service_order_counters.next_sequence + 1,
        updated_at = now()
  returning next_sequence - 1
  into v_sequence;

  return v_branch_prefix || '-' || v_visible_service_code || lpad(v_sequence::text, 4, '0');
end;
$$;

revoke all on function public.next_branch_service_order_number(uuid, uuid) from public;
revoke all on function public.next_branch_service_order_number(uuid, uuid) from anon;
revoke all on function public.next_branch_service_order_number(uuid, uuid) from authenticated;

comment on function public.next_branch_service_order_number(uuid, uuid) is
  'Internal SECURITY DEFINER helper for production service-specific Order IDs in <BRANCH>-<SERVICE><4-DIGIT-SEQUENCE> format, e.g. TN-WI0001. It atomically increments public.branch_service_order_counters by branch_id + service_id and is intentionally not executable directly by frontend roles.';
