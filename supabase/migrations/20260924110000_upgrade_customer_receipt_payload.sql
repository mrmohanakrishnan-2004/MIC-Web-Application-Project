-- =========================================================
-- MIC Laundry Management System
-- Customer receipt payload upgrade for Fabklean-style bill.
--
-- Keeps the existing token architecture and public SECURITY DEFINER receipt
-- endpoint, while returning additional customer-safe bill fields.
-- =========================================================

begin;

create or replace function public.get_customer_receipt_by_token(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_token text := lower(nullif(btrim(coalesce(p_token, '')), ''));
  v_batch_id uuid;
  v_receipt jsonb;
begin
  if v_token is null or char_length(v_token) < 48 then
    return null;
  end if;

  select crl.order_batch_id
  into v_batch_id
  from public.customer_receipt_links crl
  where crl.token = v_token
    and crl.revoked_at is null
  limit 1;

  if v_batch_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'companyName', 'Madras Ironing Company',
    'orderBatchId', ob.id,
    'orderReference', coalesce(order_refs.order_numbers, 'Order'),
    'orderDate', ob.order_date,
    'placedAt', ob.created_at,
    'expectedDeliveryAt', ob.expected_delivery_at,
    'expectedDeliveryTime', ob.expected_delivery_time,
    'deliveryType', ob.delivery_type,
    'branchName', coalesce(b.branch_name, ''),
    'branchCode', b.branch_code,
    'branchPhone', b.phone,
    'branchAddress', b.address,
    'customerName', coalesce(c.customer_name, ''),
    'customerMobile', c.mobile,
    'customerAddress', nullif(concat_ws(', ',
      nullif(btrim(coalesce(c.address_line1, '')), ''),
      nullif(btrim(coalesce(c.address_line2, '')), ''),
      nullif(btrim(coalesce(c.area, '')), ''),
      nullif(btrim(coalesce(c.landmark, '')), ''),
      nullif(btrim(coalesce(c.city, '')), ''),
      nullif(btrim(coalesce(c.state, '')), ''),
      nullif(btrim(coalesce(c.postal_code, '')), '')
    ), ''),
    'bookedBy', e.employee_name,
    'notes', nullif(btrim(coalesce(ob.notes, '')), ''),
    'isExpress', coalesce(ob.is_express, false),
    'baseSubtotal', coalesce(ob.base_subtotal, 0),
    'expressChargeTotal', coalesce(ob.express_charge_total, 0),
    'orderStatus', coalesce(order_status.customer_order_status, 'in_process'),
    'totalPieces', coalesce(ob.total_pieces, 0),
    'bagCount', coalesce(ob.bag_count, 1),
    'grandTotal', coalesce(ob.grand_total, 0),
    'totalPaid', coalesce(ob.total_paid, 0),
    'balanceAmount', coalesce(ob.balance_amount, 0),
    'paymentStatus', coalesce(ob.payment_status, 'unpaid'),
    'services', coalesce(services.services_json, '[]'::jsonb)
  )
  into v_receipt
  from public.order_batches ob
  left join public.branches b on b.id = ob.branch_id
  left join public.customers c on c.id = ob.customer_id
  left join public.employees e on e.id = ob.created_by_employee_id
  left join lateral (
    select string_agg(o.order_number, ', ' order by o.created_at, o.order_number) as order_numbers
    from public.orders o
    where o.order_batch_id = ob.id
      and coalesce(o.status, '') <> 'cancelled'
  ) order_refs on true
  left join lateral (
    select case
      when count(*) = 0 then 'draft'
      when bool_and(coalesce(o.status, '') = 'delivered' or coalesce(o.current_stage, '') = 'delivered') then 'delivered'
      when bool_and(coalesce(o.status, '') in ('ready', 'delivered') or coalesce(o.current_stage, '') in ('ready', 'delivered')) then 'ready'
      when coalesce(ob.status, '') = 'draft'
           and bool_and(coalesce(o.status, '') = 'draft' or coalesce(o.current_stage, '') = 'received') then 'draft'
      else 'in_process'
    end as customer_order_status
    from public.orders o
    where o.order_batch_id = ob.id
      and coalesce(o.status, '') <> 'cancelled'
  ) order_status on true
  left join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'orderId', o.id,
        'orderNumber', o.order_number,
        'serviceName', coalesce(o.service_name_snapshot, 'Service'),
        'serviceCode', o.service_code_snapshot,
        'currentStage', o.current_stage,
        'pieceCount', coalesce(o.total_dress_count, 0),
        'subtotal', coalesce(o.final_total, o.total_amount, 0),
        'items', coalesce(items.items_json, '[]'::jsonb)
      )
      order by o.created_at, o.order_number
    ) as services_json
    from public.orders o
    left join lateral (
      select jsonb_agg(
        jsonb_build_object(
          'garmentName', oi.item_name,
          'quantity', oi.quantity,
          'unitPrice', coalesce(oi.final_unit_price, oi.unit_price, 0),
          'amount', coalesce(oi.final_line_total, oi.line_total, 0)
        )
        order by oi.created_at, oi.item_name
      ) as items_json
      from public.order_items oi
      where oi.order_id = o.id
    ) items on true
    where o.order_batch_id = ob.id
      and coalesce(o.status, '') <> 'cancelled'
  ) services on true
  where ob.id = v_batch_id;

  return v_receipt;
end;
$$;

revoke all on function public.get_customer_receipt_by_token(text) from public, anon, authenticated;
grant execute on function public.get_customer_receipt_by_token(text) to anon, authenticated;

commit;
