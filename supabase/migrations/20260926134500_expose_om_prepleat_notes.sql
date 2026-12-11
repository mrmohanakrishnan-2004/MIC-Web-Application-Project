begin;

create or replace view public.operations_manager_orders_view as
WITH main_branch AS (
    SELECT branches.id
    FROM branches
    WHERE branches.is_main_branch = true
      AND branches.is_active = true
    ORDER BY (
        CASE
            WHEN branches.branch_code = 'TN'::text THEN 0
            ELSE 1
        END
    ), branches.branch_name
    LIMIT 1
),
base_orders AS (
    SELECT
        o.id AS order_id,
        o.order_batch_id,
        o.order_number,
        o.customer_id,
        c_1.customer_name,
        c_1.mobile AS customer_mobile,
        ob.notes AS notes,
        o.branch_id AS origin_branch_id,
        b.branch_code AS origin_branch_code,
        b.branch_name AS origin_branch_name,
        o.branch_id = mb_1.id AS is_main_branch_order,
        COALESCE(o.service_id, item_service.service_id) AS service_id,
        COALESCE(
            s.service_code,
            item_service.service_code,
            o.service_code_snapshot
        ) AS service_code,
        COALESCE(
            s.service_name,
            item_service.service_name,
            o.service_name_snapshot
        ) AS service_name,
        COALESCE(o.total_dress_count, 0) AS total_garments,
        o.current_stage AS current_stage_code,
        o.status AS order_status,
        o.priority,
        o.express_charge_total,
        COALESCE(o.confirmed_at, ob.confirmed_at) AS confirmed_at,
        o.expected_delivery_at,
        o.delivered_at,
        o.created_at,
        ob.confirmed_at AS batch_confirmed_at,
        ob.status AS batch_status,
        ob.delivery_type,
        lt.id AS transfer_id,
        lt.order_batch_id AS latest_transfer_order_batch_id,
        lt.from_branch_id AS latest_transfer_from_branch_id,
        lt.to_branch_id AS latest_transfer_to_branch_id,
        lt.transfer_status AS latest_transfer_status,
        lt.requested_at AS latest_transfer_requested_at,
        lt.approved_at AS latest_transfer_approved_at,
        lt.handed_over_at AS latest_transfer_handed_over_at,
        lt.acknowledged_at AS latest_transfer_acknowledged_at,
        lt.cancelled_at AS latest_transfer_cancelled_at,
        lt.recorded_by AS handover_recorded_by,
        stage.stage_id,
        stage.stage_name,
        stage.stage_started_at,
        stage.expected_duration_minutes,
        stage.minutes_in_current_stage,
        stage.is_waiting_too_long,
        assigned.staff_id AS assigned_staff_id,
        assigned.employee_name AS assigned_staff_name,
        assigned.employee_mobile AS assigned_staff_mobile,
        contact.id AS responsible_employee_id,
        contact.employee_name AS responsible_employee_name,
        contact.mobile AS responsible_employee_mobile,
        COALESCE(alerts.open_alert_count, 0::bigint)::integer AS open_alert_count,
        COALESCE(alerts.has_count_mismatch, false) AS has_count_mismatch,
        COALESCE(alerts.has_missing_garment, false) AS has_missing_garment
    FROM orders o
    LEFT JOIN order_batches ob
        ON ob.id = o.order_batch_id
    JOIN customers c_1
        ON c_1.id = o.customer_id
    JOIN branches b
        ON b.id = COALESCE(ob.branch_id, o.branch_id)
    CROSS JOIN main_branch mb_1
    LEFT JOIN services s
        ON s.id = o.service_id
    LEFT JOIN LATERAL (
        SELECT
            oi.service_id,
            s2.service_code,
            s2.service_name
        FROM order_items oi
        LEFT JOIN services s2
            ON s2.id = oi.service_id
        WHERE oi.order_id = o.id
          AND oi.service_id IS NOT NULL
        ORDER BY oi.created_at, oi.id
        LIMIT 1
    ) item_service ON true
    LEFT JOIN LATERAL (
        SELECT
            oh.id,
            oh.order_batch_id,
            oh.from_branch_id,
            oh.to_branch_id,
            oh.transfer_status,
            oh.requested_at,
            oh.approved_at,
            oh.handed_over_at,
            oh.acknowledged_at,
            oh.cancelled_at,
            oh.recorded_by
        FROM order_handovers oh
        WHERE oh.order_batch_id = o.order_batch_id
          AND oh.from_branch_id IS NOT NULL
          AND oh.to_branch_id IS NOT NULL
          AND oh.transfer_status IS NOT NULL
        ORDER BY
            oh.requested_at DESC NULLS LAST,
            oh.created_at DESC,
            oh.id DESC
        LIMIT 1
    ) lt ON true
    LEFT JOIN LATERAL (
        SELECT
            osh.stage_id,
            os.name AS stage_name,
            osh.started_at AS stage_started_at,
            os.expected_duration_minutes,
            GREATEST(
                0::numeric,
                EXTRACT(epoch FROM now() - osh.started_at) / 60::numeric
            )::integer AS minutes_in_current_stage,
            now() > (
                osh.started_at
                + os.expected_duration_minutes::double precision
                * '00:01:00'::interval
            ) AS is_waiting_too_long
        FROM order_stage_history osh
        JOIN operation_stages os
            ON os.id = osh.stage_id
        WHERE osh.order_id = o.id
          AND osh.completed_at IS NULL
        ORDER BY osh.started_at DESC
        LIMIT 1
    ) stage ON true
    LEFT JOIN LATERAL (
        SELECT
            sa.staff_id,
            e.employee_name,
            e.mobile AS employee_mobile
        FROM staff_assignments sa
        JOIN employees e
            ON e.id = sa.staff_id
        WHERE sa.order_id = o.id
          AND stage.stage_id IS NOT NULL
          AND sa.stage_id = stage.stage_id
          AND sa.assignment_status = 'active'::text
        ORDER BY sa.assigned_at DESC, sa.id DESC
        LIMIT 1
    ) assigned ON true
    LEFT JOIN LATERAL (
        SELECT
            e.id,
            e.employee_name,
            e.mobile
        FROM employees e
        WHERE e.branch_id = COALESCE(ob.branch_id, o.branch_id)
          AND e.is_active = true
          AND (
              e.role = ANY (
                  ARRAY[
                      'admin'::text,
                      'shopkeeper'::text,
                      'operations_manager'::text
                  ]
              )
          )
        ORDER BY (
            CASE e.role
                WHEN 'admin'::text THEN 1
                WHEN 'shopkeeper'::text THEN 2
                WHEN 'operations_manager'::text THEN 3
                ELSE 4
            END
        ), e.employee_name
        LIMIT 1
    ) contact ON true
    LEFT JOIN LATERAL (
        SELECT
            count(*) FILTER (
                WHERE ga.status <> 'resolved'::text
            ) AS open_alert_count,
            bool_or(
                ga.alert_type = 'count_mismatch'::text
                AND ga.status <> 'resolved'::text
            ) AS has_count_mismatch,
            bool_or(
                ga.alert_type = 'missing_garment'::text
                AND ga.status <> 'resolved'::text
            ) AS has_missing_garment
        FROM garment_alerts ga
        WHERE ga.order_id = o.id
    ) alerts ON true
    WHERE COALESCE(ob.status, o.status) <> 'cancelled'::text
      AND o.cancelled_at IS NULL
      AND (
          o.status = ANY (
              ARRAY[
                  'confirmed'::text,
                  'active'::text,
                  'ready'::text
              ]
          )
      )
),
classified AS (
    SELECT
        bo.order_id,
        bo.order_batch_id,
        bo.order_number,
        bo.customer_id,
        bo.customer_name,
        bo.customer_mobile,
        bo.notes,
        bo.origin_branch_id,
        bo.origin_branch_code,
        bo.origin_branch_name,
        bo.is_main_branch_order,
        bo.service_id,
        bo.service_code,
        bo.service_name,
        bo.total_garments,
        bo.current_stage_code,
        bo.order_status,
        bo.priority,
        bo.express_charge_total,
        bo.confirmed_at,
        bo.expected_delivery_at,
        bo.delivered_at,
        bo.created_at,
        bo.batch_confirmed_at,
        bo.batch_status,
        bo.delivery_type,
        bo.transfer_id,
        bo.latest_transfer_order_batch_id,
        bo.latest_transfer_from_branch_id,
        bo.latest_transfer_to_branch_id,
        bo.latest_transfer_status,
        bo.latest_transfer_requested_at,
        bo.latest_transfer_approved_at,
        bo.latest_transfer_handed_over_at,
        bo.latest_transfer_acknowledged_at,
        bo.latest_transfer_cancelled_at,
        bo.handover_recorded_by,
        bo.stage_id,
        bo.stage_name,
        bo.stage_started_at,
        bo.expected_duration_minutes,
        bo.minutes_in_current_stage,
        bo.is_waiting_too_long,
        bo.assigned_staff_id,
        bo.assigned_staff_name,
        bo.assigned_staff_mobile,
        bo.responsible_employee_id,
        bo.responsible_employee_name,
        bo.responsible_employee_mobile,
        bo.open_alert_count,
        bo.has_count_mismatch,
        bo.has_missing_garment,
        CASE
            WHEN bo.latest_transfer_status = ANY (
                ARRAY[
                    'requested'::text,
                    'awaiting_dispatch'::text,
                    'in_transit'::text
                ]
            )
            THEN bo.latest_transfer_status
            ELSE NULL::text
        END AS transfer_status,
        CASE
            WHEN bo.latest_transfer_status = 'requested'::text
                THEN COALESCE(
                    bo.latest_transfer_requested_at,
                    bo.confirmed_at,
                    bo.batch_confirmed_at,
                    bo.created_at
                )
            WHEN bo.latest_transfer_status = 'awaiting_dispatch'::text
                THEN COALESCE(
                    bo.latest_transfer_approved_at,
                    bo.latest_transfer_requested_at,
                    bo.confirmed_at,
                    bo.batch_confirmed_at,
                    bo.created_at
                )
            WHEN bo.latest_transfer_status = 'in_transit'::text
                THEN COALESCE(
                    bo.latest_transfer_handed_over_at,
                    bo.latest_transfer_approved_at,
                    bo.latest_transfer_requested_at,
                    bo.confirmed_at,
                    bo.batch_confirmed_at,
                    bo.created_at
                )
            ELSE NULL::timestamp with time zone
        END AS transfer_reference_at
    FROM base_orders bo
)
SELECT
    c.order_id,
    c.order_batch_id,
    c.order_number,
    c.customer_id,
    c.customer_name,
    c.origin_branch_id AS branch_id,
    c.origin_branch_code AS branch_code,
    c.origin_branch_name AS branch_name,
    c.is_main_branch_order,
    c.service_id,
    c.service_code,
    c.service_name,
    c.total_garments,
    c.current_stage_code AS current_stage,
    c.order_status,
    c.confirmed_at,
    c.latest_transfer_handed_over_at AS handed_over_at,
    c.latest_transfer_acknowledged_at AS acknowledged_at,
    c.transfer_status,
    c.transfer_reference_at,
    CASE
        WHEN c.transfer_status = ANY (
            ARRAY[
                'requested'::text,
                'awaiting_dispatch'::text,
                'in_transit'::text
            ]
        )
        THEN GREATEST(
            0::numeric,
            EXTRACT(epoch FROM now() - c.transfer_reference_at) / 60::numeric
        )::integer
        ELSE COALESCE(
            c.minutes_in_current_stage,
            GREATEST(
                0::numeric,
                EXTRACT(
                    epoch FROM now()
                    - COALESCE(
                        c.stage_started_at,
                        c.transfer_reference_at
                    )
                ) / 60::numeric
            )::integer
        )
    END AS elapsed_minutes,
    CASE
        WHEN (
            c.transfer_status = ANY (
                ARRAY[
                    'requested'::text,
                    'awaiting_dispatch'::text,
                    'in_transit'::text
                ]
            )
        )
        AND c.transfer_reference_at < (now() - '24:00:00'::interval)
        THEN true
        ELSE false
    END AS is_transfer_overdue,
    CASE
        WHEN c.transfer_status = 'requested'::text
             AND c.transfer_reference_at < (now() - '24:00:00'::interval)
            THEN 'Overdue — Requested Transfer'::text
        WHEN c.transfer_status = 'awaiting_dispatch'::text
             AND c.transfer_reference_at < (now() - '24:00:00'::interval)
            THEN 'Overdue — Awaiting Dispatch'::text
        WHEN c.transfer_status = 'in_transit'::text
             AND c.transfer_reference_at < (now() - '24:00:00'::interval)
            THEN 'Overdue — In Transit'::text
        ELSE NULL::text
    END AS overdue_reason,
    c.expected_delivery_at,
    CASE
        WHEN (
            c.transfer_status = ANY (
                ARRAY[
                    'requested'::text,
                    'awaiting_dispatch'::text,
                    'in_transit'::text
                ]
            )
        )
        AND c.transfer_reference_at < (now() - '24:00:00'::interval)
        THEN true
        ELSE
            c.expected_delivery_at IS NOT NULL
            AND c.expected_delivery_at < now()
            AND (
                c.order_status <> ALL (
                    ARRAY[
                        'delivered'::text,
                        'cancelled'::text
                    ]
                )
            )
    END AS is_delayed,
    CASE
        WHEN c.transfer_status = ANY (
            ARRAY[
                'requested'::text,
                'awaiting_dispatch'::text,
                'in_transit'::text
            ]
        )
        THEN 'urgent'::text
        ELSE COALESCE(c.priority, 'normal'::text)
    END AS priority,
    CASE
        WHEN c.transfer_status = ANY (
            ARRAY[
                'requested'::text,
                'awaiting_dispatch'::text,
                'in_transit'::text
            ]
        )
        THEN NULL::uuid
        ELSE c.stage_id
    END AS stage_id,
    CASE
        WHEN c.transfer_status = 'requested'::text
            THEN 'Requested Transfer'::text
        WHEN c.transfer_status = 'awaiting_dispatch'::text
            THEN 'Awaiting Dispatch from Branch'::text
        WHEN c.transfer_status = 'in_transit'::text
            THEN 'In Transit to Destination'::text
        ELSE COALESCE(
            c.stage_name,
            initcap(
                COALESCE(
                    c.current_stage_code,
                    c.order_status,
                    c.batch_status
                )
            )
        )
    END AS current_stage_name,
    CASE
        WHEN c.transfer_status = ANY (
            ARRAY[
                'requested'::text,
                'awaiting_dispatch'::text,
                'in_transit'::text
            ]
        )
        THEN c.transfer_reference_at
        ELSE c.stage_started_at
    END AS stage_started_at,
    CASE
        WHEN c.transfer_status = ANY (
            ARRAY[
                'requested'::text,
                'awaiting_dispatch'::text,
                'in_transit'::text
            ]
        )
        THEN 0
        ELSE COALESCE(c.expected_duration_minutes, 0)
    END AS expected_duration_minutes,
    CASE
        WHEN c.transfer_status = ANY (
            ARRAY[
                'requested'::text,
                'awaiting_dispatch'::text,
                'in_transit'::text
            ]
        )
        THEN c.transfer_reference_at < (now() - '24:00:00'::interval)
        ELSE COALESCE(c.is_waiting_too_long, false)
    END AS is_waiting_too_long,
    COALESCE(
        c.assigned_staff_id,
        c.responsible_employee_id
    ) AS assigned_staff_id,
    COALESCE(
        c.assigned_staff_name,
        c.responsible_employee_name
    ) AS assigned_staff_name,
    COALESCE(
        c.assigned_staff_mobile,
        c.responsible_employee_mobile
    ) AS assigned_staff_mobile,
    c.responsible_employee_id,
    c.responsible_employee_name,
    c.responsible_employee_mobile,
    c.open_alert_count,
    c.has_count_mismatch,
    c.has_missing_garment,
    c.delivery_type,
    c.express_charge_total,
    CASE
        WHEN COALESCE(c.express_charge_total, 0::numeric) > 0::numeric
            THEN true
        ELSE false
    END AS is_express,
    branch_transfer_current_location_branch_id(
        c.order_batch_id
    ) AS current_location_branch_id,
    c.customer_mobile,
    c.notes
FROM classified c
CROSS JOIN main_branch mb;

create temporary table _om_dashboard_previews_execute_grants as
select
  acl.grantee,
  acl.grantor,
  acl.is_grantable
from pg_proc p
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
where p.oid = 'public.operations_manager_dashboard_previews(uuid,text,text,text,text,text)'::regprocedure
  and acl.privilege_type = 'EXECUTE';

drop function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text);
CREATE FUNCTION public.operations_manager_dashboard_previews(p_branch_id uuid DEFAULT NULL::uuid, p_date_scope text DEFAULT 'all'::text, p_service text DEFAULT NULL::text, p_stage text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_search text DEFAULT NULL::text)
 RETURNS TABLE(order_id uuid, order_batch_id uuid, order_number text, customer_id uuid, customer_name text, customer_mobile text, branch_id uuid, branch_code text, branch_name text, current_location_branch_id uuid, service_id uuid, service_code text, service_name text, confirmed_at timestamp with time zone, handed_over_at timestamp with time zone, acknowledged_at timestamp with time zone, delivery_type text, is_express boolean, express_charge_total numeric, transfer_status text, transfer_reference_at timestamp with time zone, current_stage text, current_stage_name text, elapsed_minutes integer, is_transfer_overdue boolean, total_garments integer, stage_started_at timestamp with time zone, expected_duration_minutes integer, is_waiting_too_long boolean, assigned_staff_id uuid, assigned_staff_name text, responsible_employee_name text, expected_delivery_at timestamp with time zone, is_delayed boolean, priority text, notes text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with local_clock as (
  select (now() at time zone 'Asia/Kolkata')::date as local_day
),
base_orders as materialized (
  select
    o.id as order_id,
    o.order_batch_id,
    o.order_number,
    o.customer_id,
    c.customer_name,
    c.mobile as customer_mobile,
    ob.notes as notes,
    coalesce(ob.branch_id, o.branch_id) as branch_id,
    b.branch_code,
    b.branch_name,
    coalesce(o.service_id, item_service.service_id) as service_id,
    coalesce(s.service_code, item_service.service_code, o.service_code_snapshot) as service_code,
    coalesce(s.service_name, item_service.service_name, o.service_name_snapshot) as service_name,
    coalesce(o.confirmed_at, ob.confirmed_at) as confirmed_at,
    o.created_at,
    ob.delivery_type,
    o.express_charge_total,
    coalesce(o.total_dress_count, 0)::integer as total_garments,
    o.expected_delivery_at,
    o.priority as source_priority,
    o.current_stage as current_stage_code,
    o.status as order_status,
    ob.status as batch_status,
    coalesce(o.confirmed_at, ob.confirmed_at) as batch_confirmed_at
  from public.orders o
  left join public.order_batches ob
    on ob.id = o.order_batch_id
  join public.customers c
    on c.id = o.customer_id
  join public.branches b
    on b.id = coalesce(ob.branch_id, o.branch_id)
  left join public.services s
    on s.id = o.service_id
  left join lateral (
    select
      oi.service_id,
      s2.service_code,
      s2.service_name
    from public.order_items oi
    left join public.services s2
      on s2.id = oi.service_id
    where oi.order_id = o.id
      and oi.service_id is not null
    order by oi.created_at, oi.id
    limit 1
  ) item_service on true
  where coalesce(ob.status, o.status) <> 'cancelled'
    and o.cancelled_at is null
    and o.status in ('confirmed', 'active', 'ready')
    and (
      p_service is null
      or p_service = ''
      or position(
        lower(p_service) in lower(
          coalesce(o.service_id::text, '') || ' ' ||
          coalesce(s.service_code, item_service.service_code, o.service_code_snapshot, '') || ' ' ||
          coalesce(s.service_name, item_service.service_name, o.service_name_snapshot, '')
        )
      ) > 0
    )
    and (p_priority is null or p_priority = '' or o.priority = p_priority)
    and (
      p_search is null
      or p_search = ''
      or position(lower(p_search) in lower(coalesce(o.order_number, '') || ' ' || coalesce(c.customer_name, ''))) > 0
    )
),
stage_orders as materialized (
  select
    bo.*,
    stage.stage_id as raw_stage_id,
    stage.stage_name,
    stage.stage_started_at as raw_stage_started_at,
    stage.expected_duration_minutes as raw_expected_duration_minutes,
    stage.minutes_in_current_stage,
    stage.is_waiting_too_long as raw_is_waiting_too_long,
    assigned.staff_id as assigned_staff_id,
    assigned.employee_name as assigned_staff_name,
    contact.id as responsible_employee_id,
    contact.employee_name as responsible_employee_name
  from base_orders bo
  left join lateral (
    select
      osh.stage_id,
      os.name as stage_name,
      osh.started_at as stage_started_at,
      os.expected_duration_minutes,
      greatest(0, extract(epoch from now() - osh.started_at) / 60)::int as minutes_in_current_stage,
      (
        now() > osh.started_at + os.expected_duration_minutes * interval '1 minute'
      ) as is_waiting_too_long
    from public.order_stage_history osh
    join public.operation_stages os
      on os.id = osh.stage_id
    where osh.order_id = bo.order_id
      and osh.completed_at is null
    order by osh.started_at desc
    limit 1
  ) stage on true
  left join lateral (
    select
      sa.staff_id,
      e.employee_name
    from public.staff_assignments sa
    join public.employees e
      on e.id = sa.staff_id
    where sa.order_id = bo.order_id
      and stage.stage_id is not null
      and sa.stage_id = stage.stage_id
      and sa.assignment_status = 'active'
    order by sa.assigned_at desc, sa.id desc
    limit 1
  ) assigned on true
  left join lateral (
    select
      e.id,
      e.employee_name
    from public.employees e
    where e.branch_id = bo.branch_id
      and e.is_active = true
      and e.role in ('admin', 'shopkeeper', 'operations_manager')
    order by
      case e.role
        when 'admin' then 1
        when 'shopkeeper' then 2
        when 'operations_manager' then 3
        else 4
      end,
      e.employee_name
    limit 1
  ) contact on true
),
transfer_orders as materialized (
  select
    so.*,
    lt.id as latest_transfer_id,
    lt.order_batch_id as latest_transfer_order_batch_id,
    lt.from_branch_id as latest_transfer_from_branch_id,
    lt.to_branch_id as latest_transfer_to_branch_id,
    lt.transfer_status as latest_transfer_status,
    lt.requested_at as latest_transfer_requested_at,
    lt.approved_at as latest_transfer_approved_at,
    lt.handed_over_at as latest_transfer_handed_over_at,
    lt.acknowledged_at as latest_transfer_acknowledged_at,
    lt.cancelled_at as latest_transfer_cancelled_at
  from stage_orders so
  left join lateral (
    select
      oh.id,
      oh.order_batch_id,
      oh.from_branch_id,
      oh.to_branch_id,
      oh.transfer_status,
      oh.requested_at,
      oh.approved_at,
      oh.handed_over_at,
      oh.acknowledged_at,
      oh.cancelled_at
    from public.order_handovers oh
    where oh.order_batch_id = so.order_batch_id
      and oh.from_branch_id is not null
      and oh.to_branch_id is not null
      and oh.transfer_status is not null
    order by
      oh.requested_at desc nulls last,
      oh.created_at desc,
      oh.id desc
    limit 1
  ) lt on true
),
classified as materialized (
  select
    t.*,
    lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) as normalized_stage,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then t.latest_transfer_status
      else null
    end as transfer_status,
    case
      when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
      when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
      when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
      else null
    end as transfer_reference_at,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then
        greatest(0, extract(epoch from now() - coalesce(
          case
            when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            else null
          end,
          t.confirmed_at
        )) / 60)::int
      else coalesce(
        t.minutes_in_current_stage,
        greatest(0, extract(epoch from now() - coalesce(
          t.raw_stage_started_at,
          t.confirmed_at,
          t.batch_confirmed_at,
          t.latest_transfer_requested_at,
          t.latest_transfer_approved_at,
          t.latest_transfer_handed_over_at,
          t.latest_transfer_acknowledged_at,
          t.expected_delivery_at,
          t.created_at
        )) / 60)::int
      )
    end as elapsed_minutes,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit')
        and coalesce(
          case
            when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            else null
          end,
          t.confirmed_at
        ) < now() - interval '24 hours' then true
      else false
    end as is_transfer_overdue,
    case
      when t.latest_transfer_status = 'requested'
        and coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at) < now() - interval '24 hours' then 'Overdue — Requested Transfer'
      when t.latest_transfer_status = 'awaiting_dispatch'
        and coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at) < now() - interval '24 hours' then 'Overdue — Awaiting Dispatch'
      when t.latest_transfer_status = 'in_transit'
        and coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at) < now() - interval '24 hours' then 'Overdue — In Transit'
      else null
    end as overdue_reason,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit')
        and coalesce(
          case
            when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
            else null
          end,
          t.confirmed_at
        ) < now() - interval '24 hours' then true
      else (
        t.expected_delivery_at is not null
        and t.expected_delivery_at < now()
        and t.order_status not in ('delivered', 'cancelled')
      )
    end as is_delayed,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then 'urgent'
      else coalesce(t.source_priority, 'normal')
    end as priority,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then null
      else t.raw_stage_id
    end as stage_id,
    case
      when t.latest_transfer_status = 'requested' then 'Requested Transfer'
      when t.latest_transfer_status = 'awaiting_dispatch' then 'Awaiting Dispatch from Branch'
      when t.latest_transfer_status = 'in_transit' then 'In Transit to Destination'
      else coalesce(t.stage_name, initcap(coalesce(t.current_stage_code, t.order_status, t.batch_status)))
    end as current_stage_name,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then coalesce(
        case
          when t.latest_transfer_status = 'requested' then t.latest_transfer_requested_at
          when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at)
          when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at)
          else null
        end,
        t.confirmed_at,
        t.batch_confirmed_at,
        t.created_at
      )
      else t.raw_stage_started_at
    end as stage_started_at,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then 0
      else coalesce(t.raw_expected_duration_minutes, 0)
    end as expected_duration_minutes,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then
        (
          coalesce(
            case
              when t.latest_transfer_status = 'requested' then coalesce(t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
              when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
              when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at, t.confirmed_at, t.batch_confirmed_at, t.created_at)
              else null
            end,
            t.confirmed_at
          ) < now() - interval '24 hours'
        )
      else coalesce(t.raw_is_waiting_too_long, false)
    end as is_waiting_too_long,
    case
      when coalesce(t.express_charge_total, 0) > 0 then true
      else false
    end as is_express,
    case
      when t.latest_transfer_status in ('requested', 'awaiting_dispatch', 'in_transit') then
        coalesce(
          case
            when t.latest_transfer_status = 'requested' then t.latest_transfer_requested_at
            when t.latest_transfer_status = 'awaiting_dispatch' then coalesce(t.latest_transfer_approved_at, t.latest_transfer_requested_at)
            when t.latest_transfer_status = 'in_transit' then coalesce(t.latest_transfer_handed_over_at, t.latest_transfer_approved_at, t.latest_transfer_requested_at)
            else null
          end,
          t.confirmed_at,
          t.batch_confirmed_at,
          t.created_at
        )
      else coalesce(
        t.raw_stage_started_at,
        t.confirmed_at,
        t.batch_confirmed_at,
        t.latest_transfer_requested_at,
        t.latest_transfer_approved_at,
        t.latest_transfer_handed_over_at,
        t.latest_transfer_acknowledged_at,
        t.expected_delivery_at,
        t.created_at
      )
    end as sort_timestamp,
    case
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) in ('confirmed', 'active', 'received') then 'received'
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%waiting for washing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%washing%' then 'waiting-washing'
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%waiting for ironing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ironing%' then 'waiting-ironing'
      when lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ready%'
        or t.current_stage_code = 'ready' then 'ready'
      when (
        lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%sorting%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%tagging%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%waiting for washing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%washing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%drying%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%waiting for ironing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ironing%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%quality check%'
        or lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%packing%'
        or t.latest_transfer_status in ('in_transit', 'overdue_not_received')
      ) and not (
        lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) in ('confirmed', 'active', 'received')
      )
      and not (
        lower(regexp_replace(coalesce(nullif(t.current_stage_code, ''), t.stage_name, ''), '[_-]+', ' ', 'g')) like '%ready%'
        or t.current_stage_code = 'ready'
      ) then 'in-process'
      else null
    end as queue_key
  from transfer_orders t
),
cheap_scoped as materialized (
  select
    c.*
  from classified c
  cross join local_clock lc
  where (p_stage is null
    or p_stage = ''
    or lower(regexp_replace(coalesce(nullif(c.current_stage_code, ''), c.stage_name, ''), '[_-]+', ' ', 'g'))
      = lower(regexp_replace(p_stage, '[_-]+', ' ', 'g')))
    and (
      p_date_scope is distinct from 'today'
      or (
        c.sort_timestamp is not null
        and (c.sort_timestamp at time zone 'Asia/Kolkata')::date = lc.local_day
      )
    )
),
candidate_batch_ids as materialized (
  select distinct cs.order_batch_id
  from cheap_scoped cs
  where p_branch_id is not null
),
candidate_batch_locations as materialized (
  select
    bi.order_batch_id,
    public.branch_transfer_current_location_branch_id(bi.order_batch_id) as current_location_branch_id
  from candidate_batch_ids bi
),
located_candidates as materialized (
  select
    cs.*,
    bl.current_location_branch_id
  from cheap_scoped cs
  left join candidate_batch_locations bl
    on bl.order_batch_id = cs.order_batch_id
),
scoped as materialized (
  select
    lc.*
  from located_candidates lc
  where p_branch_id is null
    or lc.current_location_branch_id = p_branch_id
),
queue_limits as (
  select *
  from (
    values
      ('received'::text, 1::integer, 8::integer),
      ('in-process'::text, 2::integer, 8::integer),
      ('waiting-washing'::text, 3::integer, 5::integer),
      ('waiting-ironing'::text, 4::integer, 5::integer),
      ('ready'::text, 5::integer, 5::integer)
  ) as q(queue_key, queue_priority, max_rows)
),
ranked as (
  select
    c.*,
    ql.queue_priority,
    ql.max_rows,
    row_number() over (
      partition by ql.queue_key
      order by
        case when c.is_express then 0 else 1 end,
        c.sort_timestamp asc nulls last,
        c.order_number asc
    ) as queue_rank
  from scoped c
  join queue_limits ql
    on ql.queue_key = c.queue_key
),
limited as (
  select *
  from ranked
  where queue_rank <= max_rows
),
limited_batch_ids as materialized (
  select distinct l.order_batch_id
  from limited l
  where p_branch_id is null
),
limited_batch_locations as materialized (
  select
    bi.order_batch_id,
    public.branch_transfer_current_location_branch_id(bi.order_batch_id) as current_location_branch_id
  from limited_batch_ids bi
),
located_limited as materialized (
  select
    l.*,
    case
      when p_branch_id is null
        then bl.current_location_branch_id
      else l.current_location_branch_id
    end as resolved_current_location_branch_id
  from limited l
  left join limited_batch_locations bl
    on bl.order_batch_id = l.order_batch_id
)
select
  order_id,
  order_batch_id,
  order_number,
  customer_id,
  customer_name,
  customer_mobile,
  branch_id,
  branch_code,
  branch_name,
  resolved_current_location_branch_id as current_location_branch_id,
  service_id,
  service_code,
  service_name,
  confirmed_at,
  latest_transfer_handed_over_at as handed_over_at,
  latest_transfer_acknowledged_at as acknowledged_at,
  delivery_type,
  is_express,
  express_charge_total,
  transfer_status,
  transfer_reference_at,
  current_stage_code as current_stage,
  current_stage_name,
  elapsed_minutes,
  is_transfer_overdue,
  total_garments,
  stage_started_at,
  expected_duration_minutes,
  is_waiting_too_long,
  assigned_staff_id,
  assigned_staff_name,
  responsible_employee_name,
  expected_delivery_at,
  is_delayed,
  priority,
  notes
from located_limited
order by
  queue_priority,
  case when is_express then 0 else 1 end,
  sort_timestamp asc nulls last,
  order_number asc;
$function$;

do $$
declare
  v_grant record;
begin
  for v_grant in
    select grantee, is_grantable
    from _om_dashboard_previews_execute_grants
    where grantee <> 0
  loop
    execute format(
      'grant execute on function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text) to %s%s',
      quote_ident((select rolname from pg_roles where oid = v_grant.grantee)),
      case when v_grant.is_grantable then ' with grant option' else '' end
    );
  end loop;

  if exists (
    select 1
    from _om_dashboard_previews_execute_grants
    where grantee = 0
  ) then
    execute 'grant execute on function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text) to public';
  else
    execute 'revoke execute on function public.operations_manager_dashboard_previews(uuid,text,text,text,text,text) from public';
  end if;
end
$$;

drop table _om_dashboard_previews_execute_grants;

commit;
