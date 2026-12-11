-- Read-only checks for tagged Operations Manager structural edits.

begin;

with target_function as (
  select pg_get_functiondef(p.oid) as definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_update_confirmed_order_batch_structural'
    and p.pronargs = 4
),
triggers as (
  select tgname, pg_get_triggerdef(oid) as definition
  from pg_trigger
  where tgrelid = 'public.order_items'::regclass
    and not tgisinternal
)
select test_name, passed, details
from (
  select
    'tagged_guard_removed' as test_name,
    not coalesce((select definition like '%tagged garment records cannot be structurally edited%' from target_function), false) as passed,
    'structural edit RPC no longer rejects all active tags' as details
  union all
  select
    'tag_void_trigger_present',
    exists(select 1 from triggers where tgname = 'void_tags_for_removed_garment_pieces'),
    'removed quantity pieces are voided'
  union all
  select
    'tag_sync_trigger_present',
    exists(select 1 from triggers where tgname = 'sync_tag_counts_after_garment_edit'),
    'new pieces are tagged and active piece totals are refreshed'
) checks
order by test_name;

rollback;
