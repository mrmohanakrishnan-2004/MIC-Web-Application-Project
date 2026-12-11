
begin;

drop function if exists public.operations_order_batch_for_edit_v2(uuid);

create or replace function public.operations_order_batch_for_edit_v2(
  p_batch_id uuid
)
returns table (
  order_batch_id uuid,
  operational_order_id uuid,
  operational_order_number text,
  is_service_order_row boolean,
  is_historical boolean,
  is_express boolean,
  placed_at timestamptz,
  batch_updated_at timestamptz,
  order_date date,
  bag_count integer,
  customer_name text,
  customer_mobile text,
  customer_address text,
  branch_id uuid,
  branch_name text,
  origin_branch_id uuid,
  current_location_branch_id uuid,
  current_location_branch_name text,
  delivery_type text,
  expected_delivery_at timestamptz,
  expected_delivery_time time,
  notes text,
  overall_stage text,
  batch_status text,
  payment_status text,
  total_paid numeric,
  balance_amount numeric,
  grand_total numeric,
  total_pieces integer,
  order_ids text[],
  services jsonb,
  service_orders jsonb
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees%rowtype;
begin
  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true;

  if not found
     or v_employee.role not in (
       'operations_manager',
       'owner',
       'admin'
     )
  then
    raise exception 'operations order edit access denied'
      using errcode = '42501';
  end if;

  return query

  with batch_base as (
    select
      ob.*,
      c.customer_name as resolved_customer_name,
      c.mobile as resolved_customer_mobile,

      concat_ws(
        ', ',
        nullif(c.address_line1, ''),
        nullif(c.address_line2, ''),
        nullif(c.area, ''),
        nullif(c.city, ''),
        nullif(c.state, ''),
        nullif(c.postal_code, '')
      ) as resolved_customer_address,

      b.branch_name as resolved_branch_name,

      coalesce(
        public.branch_transfer_current_location_branch_id(ob.id),
        ob.branch_id
      ) as resolved_current_location_branch_id

    from public.order_batches ob

    join public.customers c
      on c.id = ob.customer_id

    join public.branches b
      on b.id = ob.branch_id

    where ob.id = p_batch_id
      and ob.cancelled_at is null
  ),

  authorized_batch as (
    select
      bb.*,
      clb.branch_name as resolved_current_location_branch_name

    from batch_base bb

    join public.branches clb
      on clb.id = bb.resolved_current_location_branch_id

    where clb.is_active = true
  ),

  order_rows as (
    select
      o.*,

      s.service_code as resolved_service_code,
      s.service_name as resolved_service_name,

      coalesce(
        item_stats.piece_count,
        0
      )::integer as resolved_piece_count,

      coalesce(
        item_stats.service_total,
        0
      )::numeric(12, 2) as resolved_item_service_total,

      coalesce(
        item_stats.items,
        '[]'::jsonb
      ) as resolved_items

    from public.orders o

    left join public.services s
      on s.id = o.service_id

    left join lateral (
      select
        coalesce(
          sum(oi.quantity),
          0
        )::integer as piece_count,

        coalesce(
          sum(
            coalesce(
              oi.final_line_total,
              oi.line_total,
              0
            )
          ),
          0
        )::numeric(12, 2) as service_total,

        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'itemId', oi.id,
              'garmentItemId', oi.garment_item_id,
              'serviceId', oi.service_id,

              'customItemName',
                case
                  when coalesce(oi.is_custom_item, false)
                    then oi.item_name
                  else null
                end,

              'garmentName', oi.item_name,
              'quantity', oi.quantity,

              'unitPrice',
                coalesce(
                  oi.final_unit_price,
                  oi.unit_price,
                  0
                ),

              'lineTotal',
                coalesce(
                  oi.line_total,
                  0
                ),

              'amount',
                coalesce(
                  oi.final_line_total,
                  oi.line_total,
                  0
                ),

              'stainCount',
                coalesce(oi.stain_count, 0),

              'notes', oi.custom_notes,

              'isCustomItem',
                coalesce(oi.is_custom_item, false),

              'priceSource', oi.price_source,

              'baseUnitPrice',
                coalesce(
                  oi.base_unit_price,
                  oi.unit_price,
                  0
                ),

              'expressChargeUnit',
                coalesce(
                  oi.express_charge_unit,
                  0
                ),

              'expressChargeRate',
                oi.express_charge_rate,

              'systemCalculatedUnitPrice',
                coalesce(
                  oi.system_calculated_unit_price,
                  oi.final_unit_price,
                  oi.unit_price,
                  0
                ),

              'finalUnitPrice',
                coalesce(
                  oi.final_unit_price,
                  oi.unit_price,
                  0
                ),

              'baseLineTotal',
                coalesce(
                  oi.base_line_total,
                  oi.line_total,
                  0
                ),

              'expressChargeTotal',
                coalesce(
                  oi.express_charge_total,
                  0
                ),

              'finalLineTotal',
                coalesce(
                  oi.final_line_total,
                  oi.line_total,
                  0
                ),

              'priceOverrideReason',
                oi.price_override_reason
            )
            order by
              oi.created_at,
              oi.item_name,
              oi.id
          ),
          '[]'::jsonb
        ) as items

      from public.order_items oi

      where oi.order_id = o.id

    ) item_stats on true

    where o.order_batch_id = p_batch_id
      and coalesce(o.status, '') <> 'cancelled'
      and coalesce(o.current_stage, '') <> 'cancelled'
  ),

  order_services as (
    select

      jsonb_agg(
        jsonb_build_object(
          'orderId', ors.id,
          'orderNumber', ors.order_number,

          'serviceId', ors.service_id,

          'serviceCode',
            ors.resolved_service_code,

          'serviceName',
            coalesce(
              ors.resolved_service_name,
              'Service'
            ),

          'currentStage', ors.current_stage,
          'status', ors.status,
          'orderEditVersion', ors.order_edit_version,
          'totalDressCount', ors.total_dress_count,
          'baseSubtotal', ors.base_subtotal,
          'expressChargeTotal', ors.express_charge_total,
          'finalTotal', ors.final_total,
          'paidAmount', ors.paid_amount,
          'balanceAmount', ors.balance_amount,

          'pieceCount',
            ors.resolved_piece_count,

          'subtotal',
            case
              when coalesce(ors.final_total, 0) > 0
                then ors.final_total

              when coalesce(ors.total_amount, 0) > 0
                then ors.total_amount

              else ors.resolved_item_service_total
            end,

          'priority', ors.priority,

          'expectedDeliveryAt',
            ors.expected_delivery_at,

          'expectedDeliveryTime',
            ors.expected_delivery_time,

          'items',
            ors.resolved_items
        )

        order by
          ors.created_at,
          ors.order_number,
          ors.id
      ) as aggregated_services,

      array_agg(
        ors.order_number
        order by
          ors.created_at,
          ors.order_number,
          ors.id
      ) as aggregated_order_numbers,

      coalesce(
        sum(ors.resolved_piece_count),
        0
      )::integer as aggregated_total_pieces,

      coalesce(
        sum(
          case
            when coalesce(ors.final_total, 0) > 0
              then ors.final_total

            when coalesce(ors.total_amount, 0) > 0
              then ors.total_amount

            else ors.resolved_item_service_total
          end
        ),
        0
      )::numeric(12, 2) as aggregated_service_total,

      min(
        coalesce(
          ors.confirmed_at,
          ors.created_at
        )
      ) as aggregated_placed_at,

      min(ors.expected_delivery_at)
        as aggregated_expected_delivery_at,

      min(ors.expected_delivery_time)
        as aggregated_expected_delivery_time,

      case
        when count(*) = 0
          then 'In Process'

        when bool_and(
          coalesce(
            ors.current_stage,
            ors.status,
            ''
          ) in ('delivered', 'completed')
        )
          then 'Delivered'

        when bool_and(
          coalesce(
            ors.current_stage,
            ors.status,
            ''
          ) = 'ready'
        )
          then 'Ready'

        when count(
          distinct coalesce(
            ors.current_stage,
            ors.status,
            ''
          )
        ) > 1
          then 'Mixed Stages'

        else initcap(
          replace(
            coalesce(
              min(ors.current_stage),
              min(ors.status),
              'in_process'
            ),
            '_',
            ' '
          )
        )
      end as aggregated_overall_stage

    from order_rows ors
  )

  select
    ab.id,
    null::uuid,
    null::text,
    false,
    false,

    coalesce(ab.is_express, false),

    coalesce(
      os.aggregated_placed_at,
      ab.confirmed_at,
      ab.created_at
    ),

    ab.updated_at,

    coalesce(
      ab.order_date,
      (
        coalesce(
          os.aggregated_placed_at,
          ab.confirmed_at,
          ab.created_at
        ) at time zone 'Asia/Kolkata'
      )::date
    ),

    greatest(
      coalesce(ab.bag_count, 1),
      1
    )::integer,

    ab.resolved_customer_name,
    ab.resolved_customer_mobile,

    coalesce(
      ab.resolved_customer_address,
      ''
    ),

    ab.branch_id,
    ab.resolved_branch_name,
    ab.branch_id,

    ab.resolved_current_location_branch_id,
    ab.resolved_current_location_branch_name,

    coalesce(ab.delivery_type, ''),

    coalesce(
      os.aggregated_expected_delivery_at,
      ab.expected_delivery_at
    ),

    coalesce(
      os.aggregated_expected_delivery_time,
      ab.expected_delivery_time
    ),

    ab.notes,

    coalesce(
      os.aggregated_overall_stage,
      initcap(
        replace(
          coalesce(ab.status, 'in_process'),
          '_',
          ' '
        )
      )
    ),

    coalesce(ab.status, ''),

    coalesce(
      ab.payment_status,
      'unpaid'
    ),

    coalesce(
      ab.total_paid,
      0
    )::numeric(12, 2),

    coalesce(
      ab.balance_amount,
      greatest(
        coalesce(
          ab.grand_total,
          os.aggregated_service_total,
          0
        ) - coalesce(ab.total_paid, 0),
        0
      )
    )::numeric(12, 2),

    coalesce(
      ab.grand_total,
      os.aggregated_service_total,
      0
    )::numeric(12, 2),

    coalesce(
      os.aggregated_total_pieces,
      0
    )::integer,

    coalesce(
      os.aggregated_order_numbers,
      array[]::text[]
    ),

    coalesce(
      os.aggregated_services,
      '[]'::jsonb
    ),

    coalesce(
      os.aggregated_services,
      '[]'::jsonb
    )

  from authorized_batch ab
  cross join order_services os;

end;
$$;

revoke all
on function public.operations_order_batch_for_edit_v2(uuid)
from public;

revoke all
on function public.operations_order_batch_for_edit_v2(uuid)
from anon;

grant execute
on function public.operations_order_batch_for_edit_v2(uuid)
to authenticated;

comment on function public.operations_order_batch_for_edit_v2(uuid)
is 'Read-only Operations Manager order-batch edit hydration payload. Mutation permissions remain enforced by existing order edit RPCs.';

commit;
