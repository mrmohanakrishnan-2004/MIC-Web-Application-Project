-- MIC Laundry Management System
-- Align customer registration RPC permissions with Staging.
-- No customer, order, or payment records are modified.

BEGIN;

DO $$
DECLARE
    v_function oid;
BEGIN
    v_function := to_regprocedure(
        'public.register_shopkeeper_customer(text,text,text,text,text,text,text,text,text,text,text,text)'
    );

    IF v_function IS NULL THEN
        RAISE EXCEPTION 'Customer registration function is missing';
    END IF;

    IF NOT pg_get_functiondef(v_function) LIKE
        '%role in (''shopkeeper'', ''operations_manager'', ''owner'', ''admin'')%'
    THEN
        RAISE EXCEPTION 'Operations Manager authorization is missing';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION
    public.register_shopkeeper_customer(
        text, text, text, text, text, text,
        text, text, text, text, text, text
    )
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.register_shopkeeper_customer(
        text, text, text, text, text, text,
        text, text, text, text, text, text
    )
FROM anon;

REVOKE ALL ON FUNCTION
    public.register_shopkeeper_customer(
        text, text, text, text, text, text,
        text, text, text, text, text, text
    )
FROM service_role;

GRANT EXECUTE ON FUNCTION
    public.register_shopkeeper_customer(
        text, text, text, text, text, text,
        text, text, text, text, text, text
    )
TO authenticated;

COMMIT;