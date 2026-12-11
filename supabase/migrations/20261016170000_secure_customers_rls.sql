-- MIC Laundry Management System
-- Align customer table access with verified Staging configuration.
-- No customer, order, or payment records are modified.

BEGIN;

-- Enable row-level security.
ALTER TABLE public.customers
ENABLE ROW LEVEL SECURITY;

-- Replace only the expected customer read policy.
DROP POLICY IF EXISTS customers_read_authenticated
ON public.customers;

CREATE POLICY customers_read_authenticated
ON public.customers
FOR SELECT
TO authenticated
USING (auth.uid() IS NOT NULL);

-- Align ordinary authenticated table permissions with Staging.
GRANT SELECT ON public.customers TO authenticated;

REVOKE INSERT, UPDATE, DELETE
ON public.customers
FROM authenticated;

-- Do not allow anonymous direct access.
REVOKE ALL ON public.customers FROM anon;

-- Preserve service_role access.
-- Its backend privileges are not changed by this migration.

COMMIT;
