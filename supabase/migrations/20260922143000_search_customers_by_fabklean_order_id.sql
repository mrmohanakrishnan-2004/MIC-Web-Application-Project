-- =========================================================
-- MIC Laundry Management System
-- Search customers by old Fabklean historical Order ID.
--
-- Extends public.search_shopkeeper_customers(text, text, text) without
-- changing its signature or return shape. Old TN order IDs are lookup-only:
-- they resolve the existing customer linked through order_import_provenance.
-- =========================================================

begin;

create or replace function public.search_shopkeeper_customers(
  p_mobile text default null,
  p_customer_code text default null,
  p_customer_name text default null
)
returns table (
  id uuid,
  customer_code text,
  customer_name text,
  mobile text,
  alternate_mobile text,
  email text,
  address_summary text,
  last_visit_at timestamptz,
  total_orders bigint,
  pending_balance numeric
)
language sql
security definer
set search_path = public
as $$
  with normalized_input as (
    select
      public.normalize_indian_mobile(p_mobile) as mobile,
      nullif(btrim(p_customer_code), '') as customer_code,
      nullif(btrim(p_customer_name), '') as customer_name,
      case
        when upper(nullif(btrim(p_customer_name), '')) ~ '^TN-[0-9]+$'
          then upper(nullif(btrim(p_customer_name), ''))
        else null
      end as fabklean_order_id
  ),
  matched_customers as (
    select c.*
    from public.customers c
    cross join normalized_input i
    where (
      i.mobile is not null and c.normalized_mobile = i.mobile
    ) or (
      i.customer_code is not null and (
        c.customer_code = i.customer_code or c.customer_code ilike i.customer_code || '%'
      )
    ) or (
      i.customer_name is not null and length(i.customer_name) >= 2 and c.customer_name ilike '%' || i.customer_name || '%'
    )

    union

    select c.*
    from normalized_input i
    join public.order_import_provenance ip
      on i.fabklean_order_id is not null
     and ip.source_system = 'fabklean'
     and upper(ip.source_order_id) = i.fabklean_order_id
    join public.order_batches ob on ob.id = ip.order_batch_id
    join public.customers c on c.id = ob.customer_id
  ),
  distinct_customers as (
    select distinct on (mc.id)
      mc.*
    from matched_customers mc
    order by mc.id, mc.customer_name
  )
  select
    c.id,
    c.customer_code,
    c.customer_name,
    c.mobile,
    c.alternate_mobile,
    c.email,
    concat_ws(', ', c.address_line1, c.address_line2, c.area, c.city, c.state, c.postal_code, c.landmark) as address_summary,
    null::timestamptz as last_visit_at,
    0::bigint as total_orders,
    0::numeric as pending_balance
  from distinct_customers c
  order by c.customer_name
  limit 20;
$$;

grant execute on function public.search_shopkeeper_customers(text, text, text) to authenticated;

commit;
