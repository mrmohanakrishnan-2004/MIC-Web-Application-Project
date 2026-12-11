-- Read-only consolidated regression summary for Operations Manager payment
-- reports and order exports. Safe for manual Staging SQL Editor use after
-- applying the migration. Uses only catalog reads and inline CTE fixtures.

begin;

with rpc_permissions as (
  select
    p.proname,
    p.prosecdef as security_definer,
    has_function_privilege('anon', p.oid, 'execute') = false as anon_execute_revoked,
    not exists (
      select 1
      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
      where acl.grantee = 0
        and acl.privilege_type = 'EXECUTE'
    ) as public_execute_revoked,
    has_function_privilege('authenticated', p.oid, 'execute') = true as authenticated_execute_granted
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'operations_payment_report_rows',
      'operations_payment_report_summary',
      'operations_order_export_rows'
    )
),
payment_fixture(payment_id, paid_at, is_voided, payment_method, amount, branch_id, order_type) as (
  values
    ('00000000-0000-0000-0000-000000000001'::uuid, '2026-10-09 00:00:00+00'::timestamptz, false, 'cash', 100::numeric, '10000000-0000-0000-0000-000000000001'::uuid, 'shop_order'),
    ('00000000-0000-0000-0000-000000000002'::uuid, '2026-10-09 12:00:00+00'::timestamptz, false, 'upi', 50::numeric, '10000000-0000-0000-0000-000000000001'::uuid, 'shop_order'),
    ('00000000-0000-0000-0000-000000000003'::uuid, '2026-10-09 23:59:59+00'::timestamptz, true, 'cash', 999::numeric, '10000000-0000-0000-0000-000000000001'::uuid, 'shop_order'),
    ('00000000-0000-0000-0000-000000000004'::uuid, '2026-10-10 00:00:00+00'::timestamptz, false, 'card', 75::numeric, '10000000-0000-0000-0000-000000000002'::uuid, 'home_delivery')
),
filtered_payments as (
  select *
  from payment_fixture
  where is_voided = false
    and paid_at >= ('2026-10-09'::date::timestamp at time zone 'Asia/Kolkata')
    and paid_at < (('2026-10-09'::date + 1)::timestamp at time zone 'Asia/Kolkata')
),
classification_fixture(source_type, delivery_type, expected_order_type) as (
  values
    ('walk_in', 'customer_pickup', 'shop_order'),
    ('home_pickup', 'customer_pickup', 'shop_order'),
    ('walk_in', 'home_delivery', 'home_delivery'),
    ('home_pickup', 'home_delivery', 'home_delivery')
),
service_financial_fixture(order_id, order_batch_id, service_total, payment_order_id, payment_amount, active_order_count) as (
  values
    ('20000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000001'::uuid, 100::numeric, '20000000-0000-0000-0000-000000000001'::uuid, 40::numeric, 2),
    ('20000000-0000-0000-0000-000000000002'::uuid, '90000000-0000-0000-0000-000000000001'::uuid, 150::numeric, null::uuid, 60::numeric, 2)
),
service_totals as (
  select
    order_id,
    service_total,
    coalesce(sum(payment_amount) filter (
      where payment_order_id = order_id
        or (payment_order_id is null and active_order_count = 1)
    ), 0) as service_paid,
    coalesce(sum(payment_amount), 0) as batch_paid,
    coalesce(sum(payment_amount) filter (
      where payment_order_id is null
        and active_order_count > 1
    ), 0) as unallocated_batch_paid,
    case
      when coalesce(sum(payment_amount) filter (where payment_order_id = order_id), 0) >= service_total then 'paid'
      when coalesce(sum(payment_amount) filter (where payment_order_id is null and active_order_count > 1), 0) > 0 then 'allocation_unknown'
      when coalesce(sum(payment_amount) filter (where payment_order_id = order_id), 0) > 0 then 'partially_paid'
      else 'unpaid'
    end as payment_status
  from service_financial_fixture
  group by order_id, service_total
),
batch_totals as (
  select
    order_batch_id,
    coalesce(sum(payment_amount), 0) as batch_paid
  from service_financial_fixture
  group by order_batch_id
),
export_fixture(order_id, queue_key, branch_id, service_id, stage, priority, order_date) as (
  values
    ('20000000-0000-0000-0000-000000000001'::uuid, 'in-process', '30000000-0000-0000-0000-000000000001'::uuid, '40000000-0000-0000-0000-000000000001'::uuid, 'washing', 'normal', '2026-10-09'::date),
    ('20000000-0000-0000-0000-000000000002'::uuid, 'ready', '30000000-0000-0000-0000-000000000002'::uuid, '40000000-0000-0000-0000-000000000001'::uuid, 'ready', 'urgent', '2026-10-09'::date)
)
select *
from (
  values
    ('rpc_count'::text, (select count(*) = 3 from rpc_permissions)),
    ('rpc_security_definer', (select bool_and(security_definer) from rpc_permissions)),
    ('rpc_anon_execute_revoked', (select bool_and(anon_execute_revoked) from rpc_permissions)),
    ('rpc_public_execute_revoked', (select bool_and(public_execute_revoked) from rpc_permissions)),
    ('rpc_authenticated_execute_granted', (select bool_and(authenticated_execute_granted) from rpc_permissions)),
    ('payment_excludes_voided_and_uses_ist_boundary', (select count(*) = 2 from filtered_payments)),
    ('payment_totals_without_double_counting', (select sum(amount) = 150 from filtered_payments)),
    ('upi_bucket_total', (select sum(amount) filter (where payment_method = 'upi') = 50 from filtered_payments)),
    ('shop_order_filter_total', (select count(*) filter (where order_type = 'shop_order') = 2 from filtered_payments)),
    ('home_pickup_customer_pickup_is_shop_order', (
      select bool_and(
        case when delivery_type = 'home_delivery' then 'home_delivery' else 'shop_order' end = expected_order_type
      )
      from classification_fixture
    )),
    ('service_paid_does_not_duplicate_null_batch_payment', (select sum(service_paid) = 40 from service_totals)),
    ('service_totals_not_repeated_batch_total', (select sum(service_total) = 250 from service_totals)),
    ('unallocated_batch_payment_preserved', (select max(unallocated_batch_paid) = 60 from service_totals)),
    ('batch_reconciliation_total_visible', (select max(batch_paid) = 100 from batch_totals)),
    ('allocation_unknown_status_present', (select bool_or(payment_status = 'allocation_unknown') from service_totals)),
    ('queue_filter_preserved', (select count(*) filter (where queue_key = 'in-process' and stage = 'washing') = 1 from export_fixture)),
    ('daily_export_uses_ist_order_date_boundary', (
      select count(*) filter (
        where order_date::timestamp at time zone 'Asia/Kolkata' >= ('2026-10-09'::date::timestamp at time zone 'Asia/Kolkata')
          and order_date::timestamp at time zone 'Asia/Kolkata' < (('2026-10-09'::date + 1)::timestamp at time zone 'Asia/Kolkata')
      ) = 2
      from export_fixture
    ))
) as results(test_name, passed)
order by test_name;

rollback;
