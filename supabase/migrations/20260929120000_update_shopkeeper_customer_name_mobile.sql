-- MIC Laundry Management System
-- Allow authorized shopkeepers to safely correct an existing customer's
-- name and primary mobile number without creating duplicate customers.

begin;

create or replace function public.update_shopkeeper_customer(
  p_customer_id uuid,
  p_customer_name text,
  p_mobile text
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee public.employees;
  v_customer public.customers;
  v_mobile text;
  v_existing_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_employee
  from public.employees
  where auth_user_id = auth.uid()
    and is_active = true
    and role in ('shopkeeper', 'owner', 'admin')
  limit 1;

  if not found then
    raise exception 'Employee profile not authorized';
  end if;

  if p_customer_id is null then
    raise exception 'Customer id is required' using errcode = '22023';
  end if;

  if p_customer_name is null or length(btrim(p_customer_name)) < 2 then
    raise exception 'Customer name is required';
  end if;

  v_mobile := public.normalize_indian_mobile(p_mobile);

  if v_mobile is null then
    raise exception 'Invalid mobile number';
  end if;

  select id
  into v_existing_id
  from public.customers
  where normalized_mobile = v_mobile
    and id <> p_customer_id
  limit 1;

  if v_existing_id is not null then
    raise exception 'Another customer already uses this mobile number';
  end if;

  update public.customers
  set
    customer_name = btrim(p_customer_name),
    mobile = v_mobile,
    normalized_mobile = v_mobile
  where id = p_customer_id
  returning * into v_customer;

  if not found then
    raise exception 'Customer not found';
  end if;

  return v_customer;
end;
$$;

revoke execute on function public.update_shopkeeper_customer(uuid, text, text) from public;
revoke execute on function public.update_shopkeeper_customer(uuid, text, text) from anon;
grant execute on function public.update_shopkeeper_customer(uuid, text, text) to authenticated;

commit;
