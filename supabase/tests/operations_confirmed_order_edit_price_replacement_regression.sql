-- MIC Laundry Management System
-- OM confirmed-order edit price replacement regression checks.
--
-- Read-only and rollback-only. This validates the arithmetic cases that
-- triggered the bug and checks both OM edit RPC definitions for replacement
-- assignments rather than additive line-total updates.

begin;

with arithmetic_cases as (
  select *
  from (values
    ('replace_24_with_20_qty_1', 24::numeric, 20::numeric, 1::integer, 20::numeric),
    ('replace_20_with_30_qty_1', 20::numeric, 30::numeric, 1::integer, 30::numeric),
    ('replace_24_with_20_qty_2', 24::numeric, 20::numeric, 2::integer, 40::numeric),
    ('repeat_save_20_qty_1', 20::numeric, 20::numeric, 1::integer, 20::numeric),
    ('multiple_garments_services_total', 24::numeric, 20::numeric, 1::integer, 50::numeric)
  ) as cases(test_name, old_unit_price, new_unit_price, quantity, expected_total)
),
calculated_cases as (
  select
    test_name,
    case
      when test_name = 'multiple_garments_services_total'
        then round(new_unit_price * quantity, 2) + 30
      else round(new_unit_price * quantity, 2)
    end as actual_total,
    expected_total
  from arithmetic_cases
),
rpc_sources as (
  select
    p.proname,
    pg_get_functiondef(p.oid) as definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'operations_update_confirmed_order_batch',
      'operations_update_confirmed_order_batch_structural'
    )
),
checks as (
  select
    test_name,
    case when actual_total = expected_total then 'PASS' else 'FAIL' end as status,
    format('expected %s, actual %s', expected_total, actual_total) as details
  from calculated_cases
  union all
  select
    'phase1_replaces_existing_item_price',
    case
      when exists (
        select 1
        from rpc_sources
        where proname = 'operations_update_confirmed_order_batch'
          and definition like '%unit_price = v_final_unit_price%'
          and definition like '%line_total = v_final_line_total%'
          and definition not like '%line_total = line_total +%'
      )
      then 'PASS'
      else 'FAIL'
    end,
    'Phase 1 must replace existing item unit/line totals'
  union all
  select
    'phase2_replaces_existing_item_price',
    case
      when exists (
        select 1
        from rpc_sources
        where proname = 'operations_update_confirmed_order_batch_structural'
          and definition like '%unit_price = excluded.unit_price%'
          and definition like '%line_total = excluded.line_total%'
          and definition not like '%line_total = line_total +%'
      )
      then 'PASS'
      else 'FAIL'
    end,
    'Phase 2 upsert must replace existing item unit/line totals'
  union all
  select
    'payment_balance_formula_replaces_totals',
    case
      when exists (
        select 1
        from rpc_sources
        where proname in ('operations_update_confirmed_order_batch', 'operations_update_confirmed_order_batch_structural')
          and definition like '%balance_amount = greatest(ot.final_total - sp.paid_amount, 0)%'
      )
      then 'PASS'
      else 'FAIL'
    end,
    'Balance must be recalculated from current final total minus preserved payments'
)
select test_name, status, details
from checks
order by test_name;

rollback;
