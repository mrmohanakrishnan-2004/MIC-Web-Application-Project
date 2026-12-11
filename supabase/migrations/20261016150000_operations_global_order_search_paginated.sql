-- MIC Laundry Management System
-- Operations Manager Global Order Search
-- Migration: 20261016150000
--
-- Creates the global order search RPC.
-- Does not modify existing customers, orders, or payments.

BEGIN;

CREATE OR REPLACE FUNCTION public.operations_global_order_search_paginated(
    p_search text,
    p_page integer DEFAULT 1,
    p_page_size integer DEFAULT 30
)
RETURNS TABLE(
    result_type text,
    is_historical boolean,
    order_id uuid,
    order_batch_id uuid,
    order_number text,
    batch_number text,
    customer_name text,
    customer_mobile text,
    customer_alternate_mobile text,
    branch_id uuid,
    branch_name text,
    service_code text,
    service_name text,
    current_stage text,
    order_status text,
    batch_status text,
    total_pieces integer,
    grand_total numeric,
    total_paid numeric,
    balance_amount numeric,
    order_date date,
    created_at timestamptz,
    total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_employee public.employees;
    v_search text := nullif(btrim(p_search), '');
    v_digits text;
    v_is_phone_search boolean;
    v_page integer := greatest(coalesce(p_page, 1), 1);
    v_page_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'authentication required'
            USING errcode = '28000';
    END IF;

    IF v_search IS NULL OR char_length(v_search) < 2 THEN
        RAISE EXCEPTION 'global order search requires at least two characters'
            USING errcode = '22023';
    END IF;

    v_digits := nullif(
        regexp_replace(v_search, '[^0-9]', '', 'g'),
        ''
    );

    v_is_phone_search :=
        v_search ~ '^[0-9[:space:]+()/-]+$';

    SELECT *
    INTO v_employee
    FROM public.employees
    WHERE auth_user_id = auth.uid()
      AND is_active = true
    LIMIT 1;

    IF NOT FOUND
       OR v_employee.role NOT IN (
           'operations_manager',
           'owner',
           'admin'
       )
    THEN
        RAISE EXCEPTION 'unauthorized role'
            USING errcode = '42501';
    END IF;

    RETURN QUERY
    WITH matched_orders AS (
        SELECT
            CASE
                WHEN o.order_number = v_search
                  OR ob.batch_number = v_search
                    THEN 0

                WHEN o.order_number ILIKE v_search || '%'
                  OR ob.batch_number ILIKE v_search || '%'
                    THEN 1

                WHEN c.customer_name ILIKE v_search || '%'
                    THEN 2

                ELSE 3
            END AS match_rank,

            (ip.order_batch_id IS NOT NULL) AS is_historical,

            o.id AS order_id,
            ob.id AS order_batch_id,
            o.order_number,
            ob.batch_number,

            c.customer_name,
            c.mobile AS customer_mobile,
            c.alternate_mobile AS customer_alternate_mobile,

            ob.branch_id,
            b.branch_name,

            o.service_code_snapshot AS service_code,
            o.service_name_snapshot AS service_name,

            o.current_stage,
            o.status AS order_status,
            ob.status AS batch_status,

            coalesce(
                nullif(o.total_dress_count, 0),
                ob.total_pieces,
                0
            )::integer AS total_pieces,

            coalesce(
                ob.grand_total,
                o.total_amount,
                0
            )::numeric AS grand_total,

            coalesce(
                ob.total_paid,
                o.paid_amount,
                0
            )::numeric AS total_paid,

            coalesce(
                ob.balance_amount,
                o.balance_amount,
                0
            )::numeric AS balance_amount,

            ob.order_date,
            ob.created_at

        FROM public.orders o

        JOIN public.order_batches ob
            ON ob.id = o.order_batch_id

        JOIN public.customers c
            ON c.id = ob.customer_id

        JOIN public.branches b
            ON b.id = ob.branch_id

        LEFT JOIN public.order_import_provenance ip
            ON ip.order_batch_id = ob.id
           AND ip.source_system = 'fabklean'
           AND ip.import_batch = 'fabklean-history-20260908'

        WHERE
            o.order_number ILIKE '%' || v_search || '%'

            OR ob.batch_number ILIKE '%' || v_search || '%'

            OR c.customer_name ILIKE '%' || v_search || '%'

            OR (
                v_is_phone_search
                AND v_digits IS NOT NULL
                AND (
                    regexp_replace(
                        coalesce(c.mobile, ''),
                        '[^0-9]',
                        '',
                        'g'
                    ) LIKE '%' || v_digits || '%'

                    OR regexp_replace(
                        coalesce(c.alternate_mobile, ''),
                        '[^0-9]',
                        '',
                        'g'
                    ) LIKE '%' || v_digits || '%'

                    OR regexp_replace(
                        coalesce(c.normalized_mobile, ''),
                        '[^0-9]',
                        '',
                        'g'
                    ) LIKE '%' || v_digits || '%'

                    OR regexp_replace(
                        coalesce(c.alternate_mobile_normalized, ''),
                        '[^0-9]',
                        '',
                        'g'
                    ) LIKE '%' || v_digits || '%'
                )
            )
    ),

    paged AS (
        SELECT
            m.*,
            count(*) OVER () AS result_count
        FROM matched_orders m
        ORDER BY
            match_rank,
            is_historical,
            order_date DESC NULLS LAST,
            created_at DESC,
            order_number,
            order_id
        LIMIT v_page_size
        OFFSET (v_page - 1) * v_page_size
    )

    SELECT
        CASE
            WHEN p.is_historical THEN 'historical'
            ELSE 'current'
        END,

        p.is_historical,
        p.order_id,
        p.order_batch_id,
        p.order_number,
        p.batch_number,
        p.customer_name,
        p.customer_mobile,
        p.customer_alternate_mobile,
        p.branch_id,
        p.branch_name,
        p.service_code,
        p.service_name,
        p.current_stage,
        p.order_status,
        p.batch_status,
        p.total_pieces,
        p.grand_total,
        p.total_paid,
        p.balance_amount,
        p.order_date,
        p.created_at,
        p.result_count

    FROM paged p

    ORDER BY
        p.match_rank,
        p.is_historical,
        p.order_date DESC NULLS LAST,
        p.created_at DESC,
        p.order_number,
        p.order_id;
END;
$function$;

-- Restrict API access.
REVOKE ALL ON FUNCTION
    public.operations_global_order_search_paginated(
        text, integer, integer
    )
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.operations_global_order_search_paginated(
        text, integer, integer
    )
FROM anon;

REVOKE ALL ON FUNCTION
    public.operations_global_order_search_paginated(
        text, integer, integer
    )
FROM service_role;

GRANT EXECUTE ON FUNCTION
    public.operations_global_order_search_paginated(
        text, integer, integer
    )
TO authenticated;

COMMIT;