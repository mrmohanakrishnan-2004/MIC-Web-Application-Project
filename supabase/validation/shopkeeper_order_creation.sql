select
  c.column_name,
  c.data_type,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name = 'orders'
  and c.column_name in (
    'order_number',
    'branch_id',
    'customer_id',
    'created_by_employee_id',
    'total_dress_count',
    'subtotal',
    'discount_amount',
    'total_amount',
    'paid_amount',
    'balance_amount',
    'current_stage',
    'status',
    'delivery_type',
    'expected_delivery_at',
    'expected_delivery_time',
    'source_type',
    'priority',
    'stain_count',
    'notes'
  )
order by c.column_name;

select
  c.column_name,
  c.data_type,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name = 'order_items'
  and c.column_name in (
    'order_id',
    'garment_item_id',
    'service_id',
    'item_name',
    'service_name',
    'quantity',
    'unit_price',
    'line_total',
    'is_custom_item',
    'custom_notes'
  )
order by c.column_name;

select
  c.column_name,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name = 'branches'
  and c.column_name = 'order_prefix';

select
  t.relname as table_name,
  t.relrowsecurity as rls_enabled,
  t.relforcerowsecurity as rls_forced
from pg_class t
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in ('orders','order_items','services','garment_items','service_prices','operation_stages','order_stage_history','sorting_tagging_queue','branch_order_counters');

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('orders','order_items','services','garment_items','service_prices','operation_stages','order_stage_history','sorting_tagging_queue','branch_order_counters')
order by tablename, policyname;

select
  grantee,
  table_name,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('orders','order_items','services','garment_items','service_prices','operation_stages','order_stage_history','sorting_tagging_queue','branch_order_counters')
order by table_name, grantee, privilege_type;

select
  routine_name,
  routine_type
from information_schema.routines
where specific_schema = 'public'
  and routine_name in (
    'next_branch_order_number',
    'shopkeeper_active_services',
    'shopkeeper_garments_by_category',
    'shopkeeper_branch_service_prices',
    'create_shopkeeper_order',
    'fetch_order_by_number'
  )
order by routine_name;

select
  id,
  name,
  code,
  display_order,
  is_active
from public.operation_stages
order by display_order;

select
  order_number,
  branch_id,
  customer_id,
  total_dress_count,
  total_amount,
  current_stage,
  status
from public.orders
where created_at >= now() - interval '7 days'
order by created_at desc
limit 20;

select
  order_number,
  count(*) as duplicate_count
from public.orders
where order_number is not null
group by order_number
having count(*) > 1;

select
  o.order_number,
  o.total_dress_count,
  coalesce(sum(oi.quantity), 0) as item_quantity_total
from public.orders o
left join public.order_items oi on oi.order_id = o.id
where o.created_at >= now() - interval '7 days'
group by o.order_number, o.total_dress_count
having o.total_dress_count <> coalesce(sum(oi.quantity), 0);
