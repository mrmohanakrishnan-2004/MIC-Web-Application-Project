-- =========================================================
-- MIC Laundry Management System
-- Read-only validation for branch + service Order ID architecture
--
-- Run after applying:
-- supabase/migrations/20260723090000_update_order_id_format_branch_service_sequence.sql
--
-- This file uses SELECT statements only.
-- =========================================================

-- 1. Confirm the generator exists and keeps frontend roles from direct EXECUTE.
select
  p.oid::regprocedure as function_signature,
  l.lanname as language_name,
  p.prosecdef as is_security_definer,
  coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=public, pg_temp%' as has_safe_search_path,
  has_function_privilege('public', p.oid, 'execute') as public_can_execute,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_language l on l.oid = p.prolang
where n.nspname = 'public'
  and p.proname = 'next_branch_service_order_number'
  and pg_get_function_identity_arguments(p.oid) = 'p_branch_id uuid, p_service_id uuid';

-- 2. Confirm the function definition contains the approved visible format pieces.
select
  position('v_visible_service_code' in pg_get_functiondef(p.oid)) > 0 as maps_visible_service_codes,
  position('lpad(v_sequence::text, 4, ''0'')' in pg_get_functiondef(p.oid)) > 0 as uses_four_digit_padding,
  position('v_branch_prefix || ''-'' || v_visible_service_code || lpad' in pg_get_functiondef(p.oid)) > 0 as uses_branch_service_sequence_format,
  position('v_visible_service_code || ''-'' || lpad' in pg_get_functiondef(p.oid)) = 0 as has_no_hyphen_between_service_and_sequence,
  position('branch_service_order_counters' in pg_get_functiondef(p.oid)) > 0 as uses_branch_service_counter_table,
  position('on conflict (branch_id, service_id)' in lower(pg_get_functiondef(p.oid))) > 0 as uses_atomic_counter_upsert
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'next_branch_service_order_number'
  and pg_get_function_identity_arguments(p.oid) = 'p_branch_id uuid, p_service_id uuid';

-- 3. Confirm required counter/index architecture exists.
select
  to_regclass('public.branch_service_order_counters') is not null as has_branch_service_counter_table,
  to_regclass('public.orders') is not null as has_orders_table,
  to_regclass('public.order_batches') is not null as has_order_batches_table,
  to_regclass('public.orders_batch_service_unique_idx') is not null as has_one_order_per_batch_service_index,
  to_regclass('public.orders_branch_service_sequence_unique_idx') is not null as has_unique_branch_service_sequence_index;

-- 4. Show each active branch + approved service and the next sequence currently reserved.
-- This does not increment counters.
select
  b.branch_name,
  b.order_prefix as branch_order_prefix,
  s.service_name,
  s.service_code,
  case
    when upper(btrim(s.service_code)) = 'IRON' then 'I'
    when upper(btrim(s.service_code)) = 'LAUNDRY_IRON' then 'WI'
    when upper(btrim(s.service_code)) = 'DRY_CLEAN' then 'DC'
    when upper(btrim(s.service_code)) = 'SAREE_PREPLEAT' then 'SP'
    when upper(btrim(s.service_code)) = 'SPOT_REMOVE' then 'SR'
    else upper(btrim(s.service_code))
  end as visible_service_code,
  coalesce(c.next_sequence, 1) as next_sequence_without_increment,
  upper(btrim(b.order_prefix)) || '-' ||
    case
      when upper(btrim(s.service_code)) = 'IRON' then 'I'
      when upper(btrim(s.service_code)) = 'LAUNDRY_IRON' then 'WI'
      when upper(btrim(s.service_code)) = 'DRY_CLEAN' then 'DC'
      when upper(btrim(s.service_code)) = 'SAREE_PREPLEAT' then 'SP'
      when upper(btrim(s.service_code)) = 'SPOT_REMOVE' then 'SR'
      else upper(btrim(s.service_code))
    end ||
    lpad(coalesce(c.next_sequence, 1)::text, 4, '0') as next_order_id_preview
from public.branches b
cross join public.services s
left join public.branch_service_order_counters c
  on c.branch_id = b.id
 and c.service_id = s.id
where b.is_active = true
  and s.is_active = true
  and upper(btrim(s.service_code)) in ('IRON', 'LAUNDRY_IRON', 'DRY_CLEAN', 'SAREE_PREPLEAT', 'SPOT_REMOVE')
order by b.order_prefix, s.service_code;

-- 5. Confirm existing generated orders remain unique by order_number.
select
  order_number,
  count(*) as duplicate_count
from public.orders
where order_number is not null
group by order_number
having count(*) > 1;

-- 6. Confirm each service order can be resolved back to its parent batch.
select
  o.order_number,
  o.order_batch_id,
  ob.customer_id,
  ob.branch_id,
  o.service_id,
  o.service_code_snapshot,
  o.service_order_sequence
from public.orders o
join public.order_batches ob on ob.id = o.order_batch_id
where o.order_batch_id is not null
order by o.created_at desc
limit 25;
