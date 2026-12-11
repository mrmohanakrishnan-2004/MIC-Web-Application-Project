-- =========================================================
-- MIC Laundry Management System
-- Fix customer_code sequence drift safely.
--
-- Production audit showed public.customer_code_seq can lag behind existing
-- public.customers.customer_code values. This migration advances the sequence
-- to at least the highest valid CUS-[digits] code and marks the function using
-- nextval() as VOLATILE.
-- =========================================================

begin;

do $$
declare
  v_max_customer_code_number bigint;
  v_sequence_last_value bigint;
  v_target_value bigint;
begin
  select coalesce(
    max(substring(customer_code from '^CUS-([0-9]+)$')::bigint),
    0
  )
  into v_max_customer_code_number
  from public.customers
  where customer_code ~ '^CUS-[0-9]+$';

  select last_value
  into v_sequence_last_value
  from public.customer_code_seq;

  v_target_value := greatest(v_max_customer_code_number, v_sequence_last_value);

  perform setval('public.customer_code_seq'::regclass, v_target_value, true);
end;
$$;

create or replace function public.next_customer_code()
returns text
language sql
volatile
as $$
  select 'CUS-' || lpad(nextval('public.customer_code_seq')::text, 6, '0');
$$;

grant execute on function public.next_customer_code() to authenticated;

commit;
