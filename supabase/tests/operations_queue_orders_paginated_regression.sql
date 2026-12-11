begin;

-- SYNTHETIC LOGIC REGRESSION for:
--   20261010100000_operations_queue_orders_paginated.sql
--
-- This rollback-only script does not call or require the pagination RPC.
-- It validates the intended queue filter, ordering, pagination, and total_count
-- semantics against generated fixture rows only. Use the functional rollback
-- test for live Staging RPC execution.

with recursive fixture as (
  select
    gs as row_number,
    ('00000000-0000-0000-0000-' || lpad(gs::text, 12, '0'))::uuid as order_id,
    case when gs % 2 = 0
      then '11111111-1111-1111-1111-111111111111'::uuid
      else '22222222-2222-2222-2222-222222222222'::uuid
    end as current_location_branch_id,
    case when gs in (501, 502) then true else false end as is_express,
    case when gs = 502 then true else false end as is_delayed,
    case when gs % 3 = 0 then 'waiting_for_washing'
         when gs % 3 = 1 then 'washing'
         else 'ironing'
    end as current_stage,
    case when gs % 5 = 0 then 'urgent' else 'normal' end as priority,
    case when gs = 10
      then '2026-10-10 01:00:00+05:30'::timestamptz
      when gs = 13
      then '2026-10-09 23:59:59+05:30'::timestamptz
      else '2026-10-09 10:00:00+05:30'::timestamptz
    end as stage_started_at,
    case when gs = 11
      then '2026-10-10 12:00:00+05:30'::timestamptz
      when gs = 13
      then '2026-10-11 00:00:00+05:30'::timestamptz
      else '2026-10-09 10:00:00+05:30'::timestamptz
    end as confirmed_at,
    case when gs = 12
      then '2026-10-10 23:59:59+05:30'::timestamptz
      when gs = 13
      then '2026-10-11 00:00:00+05:30'::timestamptz
      else '2026-10-09 10:00:00+05:30'::timestamptz
    end as expected_delivery_at,
    ('2026-10-10 10:00:00+05:30'::timestamptz + (gs || ' minutes')::interval) as sort_timestamp,
    'ORD-' || lpad(gs::text, 4, '0') as order_number,
    case when gs = 44 then 'Needle Search Customer' else 'Queue Customer ' || gs::text end as customer_name
  from generate_series(1, 525) gs
),
filtered as (
  select *
  from fixture
  where current_stage in ('sorting', 'tagging', 'waiting_for_washing', 'washing', 'drying', 'waiting_for_ironing', 'ironing', 'quality_check', 'packing')
),
ordered as (
  select
    *,
    count(*) over() as total_count,
    row_number() over (
      order by
        case when is_delayed and is_express then 0 when is_express then 1 else 2 end,
        sort_timestamp desc nulls last,
        order_number desc,
        order_id desc
    ) as rn
  from filtered
),
page_one as (
  select *
  from ordered
  where rn between 1 and 25
),
page_two as (
  select *
  from ordered
  where rn between 26 and 50
),
page_boundary as (
  select
    (select rn from page_one order by rn desc limit 1) as last_page_one_rn,
    (select rn from page_two order by rn asc limit 1) as first_page_two_rn,
    (select order_id from page_one order by rn desc limit 1) as last_page_one_order_id,
    (select order_id from page_two order by rn asc limit 1) as first_page_two_order_id
),
today_filtered as (
  select *
  from fixture
  where (stage_started_at >= '2026-10-10 00:00:00+05:30'::timestamptz and stage_started_at < '2026-10-11 00:00:00+05:30'::timestamptz)
     or (confirmed_at >= '2026-10-10 00:00:00+05:30'::timestamptz and confirmed_at < '2026-10-11 00:00:00+05:30'::timestamptz)
     or (expected_delivery_at >= '2026-10-10 00:00:00+05:30'::timestamptz and expected_delivery_at < '2026-10-11 00:00:00+05:30'::timestamptz)
),
branch_filtered as (
  select
    *,
    count(*) over() as total_count
  from filtered
  where current_location_branch_id = '11111111-1111-1111-1111-111111111111'::uuid
),
search_filtered as (
  select
    *,
    count(*) over() as total_count
  from filtered
  where order_number ilike '%ORD-0044%'
     or customer_name ilike '%ORD-0044%'
),
customer_search_filtered as (
  select
    *,
    count(*) over() as total_count
  from filtered
  where order_number ilike '%Needle%'
     or customer_name ilike '%Needle%'
),
priority_filtered as (
  select
    *,
    count(*) over() as total_count
  from filtered
  where priority = 'urgent'
),
assertions(test_name, passed, details) as (
  values
    ('synthetic_fixture_row_count_is_525', (
      select count(*) = 525 from fixture
    ), (select 'expected=525 actual=' || count(*)::text from fixture)),
    ('in_process_fixture_has_more_than_500_rows', (
      select count(*) = 525 from filtered
    ), (select 'expected=525 actual=' || count(*)::text from filtered)),
    ('more_than_500_total_count_preserved', (
      select count(*) = 25 and max(total_count) = 525 from page_one
    ), (select 'expected page_size=25,total_count=525 actual page_size=' || count(*)::text || ',total_count=' || coalesce(max(total_count)::text, 'null') from page_one)),
    ('page_size_is_25', (
      select count(*) = 25 from page_one
    ), (select 'expected=25 actual=' || count(*)::text from page_one)),
    ('no_duplicates_across_pages', (
      select count(*) = 0
      from page_one p1
      join page_two p2 on p2.order_id = p1.order_id
    ), (
      select 'duplicate_count=' || count(*)::text
      from page_one p1
      join page_two p2 on p2.order_id = p1.order_id
    )),
    ('page_boundary_is_contiguous_and_unique', (
      select last_page_one_rn = 25
        and first_page_two_rn = 26
        and last_page_one_order_id <> first_page_two_order_id
      from page_boundary
    ), (
      select 'last_page_one_rn=' || coalesce(last_page_one_rn::text, 'null')
        || ',first_page_two_rn=' || coalesce(first_page_two_rn::text, 'null')
        || ',same_order=' || coalesce((last_page_one_order_id = first_page_two_order_id)::text, 'null')
      from page_boundary
    )),
    ('delayed_express_sorts_first', (
      select order_number = 'ORD-0502' from page_one where rn = 1
    ), (
      select 'expected=ORD-0502 actual=' || coalesce(order_number, 'null')
      from page_one where rn = 1
    )),
    ('express_beyond_500_is_not_lost', (
      select bool_or(order_number = 'ORD-0501') from page_one
    ), (
      select 'expected_contains=ORD-0501 actual_contains=' || coalesce(bool_or(order_number = 'ORD-0501')::text, 'null')
      from page_one
    )),
    ('stable_ordering_uses_order_id_tiebreaker', (
      select count(*) = count(distinct order_id) from ordered
    ), 'synthetic ordering includes order_id as the final tie-breaker and all ordered IDs are unique'),
    ('branch_filter_uses_current_location', (
      select count(*) = 262 and max(total_count) = 262 from branch_filtered
    ), (select 'expected=262 actual=' || count(*)::text || ',total_count=' || coalesce(max(total_count)::text, 'null') from branch_filtered)),
    ('order_number_search_filter_matches_order', (
      select count(*) = 1 and max(total_count) = 1 from search_filtered
    ), (select 'expected=1 actual=' || count(*)::text || ',total_count=' || coalesce(max(total_count)::text, 'null') from search_filtered)),
    ('customer_search_filter_matches_name', (
      select count(*) = 1 and max(total_count) = 1 from customer_search_filtered
    ), (select 'expected=1 actual=' || count(*)::text || ',total_count=' || coalesce(max(total_count)::text, 'null') from customer_search_filtered)),
    ('priority_filter_total_count_is_accurate', (
      select count(*) = 105 and max(total_count) = 105 from priority_filtered
    ), (select 'expected=105 actual=' || count(*)::text || ',total_count=' || coalesce(max(total_count)::text, 'null') from priority_filtered)),
    ('today_stage_started_at_condition_matches_independently', (
      select count(*) = 1 from today_filtered where row_number = 10
    ), (select 'expected row 10 count=1 actual=' || count(*)::text from today_filtered where row_number = 10)),
    ('today_confirmed_at_condition_matches_independently', (
      select count(*) = 1 from today_filtered where row_number = 11
    ), (select 'expected row 11 count=1 actual=' || count(*)::text from today_filtered where row_number = 11)),
    ('today_expected_delivery_at_condition_matches_independently', (
      select count(*) = 1 from today_filtered where row_number = 12
    ), (select 'expected row 12 count=1 actual=' || count(*)::text from today_filtered where row_number = 12)),
    ('today_excludes_orders_outside_all_boundaries', (
      select count(*) = 0 from today_filtered where row_number = 13
    ), (select 'expected row 13 count=0 actual=' || count(*)::text from today_filtered where row_number = 13)),
    ('today_total_count_after_filtering_is_accurate', (
      select count(*) = 3 from today_filtered
    ), (select 'expected=3 actual=' || count(*)::text from today_filtered)
    )
),
final_results as (
  select
    test_name,
    case when passed then 'PASS' else 'FAIL' end as status,
    details
  from assertions
)
select
  test_name,
  status,
  details
from final_results
order by test_name;

rollback;
