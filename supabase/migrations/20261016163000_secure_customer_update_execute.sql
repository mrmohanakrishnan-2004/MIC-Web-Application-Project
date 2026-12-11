-- MIC Laundry Management System
-- Align Shopkeeper Customer Update RPC permissions with Staging.
-- Does not modify customer, order, or payment records.

BEGIN;

DO $$
BEGIN
    IF to_regprocedure(
        'public.update_shopkeeper_customer(uuid,text,text)'
    ) IS NULL THEN
        RAISE EXCEPTION
            'update_shopkeeper_customer function is missing';
    END IF;

    IF md5(
        pg_get_functiondef(
            'public.update_shopkeeper_customer(uuid,text,text)'::regprocedure
        )
    ) <> 'b593f1ca4cc2a6fc183ff85a0bfc74ad' THEN
        RAISE EXCEPTION
            'Unexpected function definition; review before changing permissions';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION
    public.update_shopkeeper_customer(uuid, text, text)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.update_shopkeeper_customer(uuid, text, text)
FROM anon;

REVOKE ALL ON FUNCTION
    public.update_shopkeeper_customer(uuid, text, text)
FROM service_role;

GRANT EXECUTE ON FUNCTION
    public.update_shopkeeper_customer(uuid, text, text)
TO authenticated;

COMMIT;
