BEGIN;

DO $migration$
DECLARE
    v_function_oid oid;
    v_definition text;
    v_old_condition text :=
        'and role in (''shopkeeper'', ''owner'', ''admin'')';
    v_new_condition text :=
        'and role in (''shopkeeper'', ''operations_manager'', ''owner'', ''admin'')';
BEGIN
    v_function_oid := to_regprocedure(
        'public.register_shopkeeper_customer(text,text,text,text,text,text,text,text,text,text,text,text)'
    );

    IF v_function_oid IS NULL THEN
        RAISE EXCEPTION 'Customer registration function not found';
    END IF;

    SELECT pg_get_functiondef(v_function_oid)
    INTO v_definition;

    IF strpos(v_definition, v_new_condition) > 0 THEN
        RAISE NOTICE 'Operations Manager authorization already present';

    ELSIF strpos(v_definition, v_old_condition) > 0 THEN
        v_definition := replace(
            v_definition,
            v_old_condition,
            v_new_condition
        );

        EXECUTE v_definition;

        RAISE NOTICE 'Operations Manager authorization added';

    ELSE
        RAISE EXCEPTION
            'Unexpected function definition; manual review required';
    END IF;
END;
$migration$;

COMMIT;