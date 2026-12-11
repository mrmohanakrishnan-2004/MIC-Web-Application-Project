-- Shopkeeper Phase 1: global customer IDs, duplicate prevention, and secure search.

do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'customer_code'
  ) then
    alter table public.customers add column customer_code text;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'normalized_mobile'
  ) then
    alter table public.customers add column normalized_mobile text;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'alternate_mobile_normalized'
  ) then
    alter table public.customers add column alternate_mobile_normalized text;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'customers'
      and column_name = 'landmark'
  ) then
    alter table public.customers add column landmark text;
  end if;
end $$;

create sequence if not exists public.customer_code_seq start with 1 increment by 1;

create or replace function public.normalize_indian_mobile(p_mobile text)
returns text
language plpgsql
immutable
as $$
declare
  digits text;
begin
  digits := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  if digits = '' then
    return null;
  end if;
  if length(digits) = 11 and left(digits, 1) = '0' then
    digits := right(digits, 10);
  elsif length(digits) = 12 and left(digits, 2) = '91' then
    digits := right(digits, 10);
  elsif length(digits) = 13 and left(digits, 3) = '091' then
    digits := right(digits, 10);
  end if;
  if length(digits) <> 10 then
    return null;
  end if;
  return digits;
end;
$$;

create or replace function public.next_customer_code()
returns text
language sql
stable
as $$
  select 'CUS-' || lpad(nextval('public.customer_code_seq')::text, 6, '0');
$$;

create or replace function public.register_shopkeeper_customer(
  p_customer_name text,
  p_mobile text,
  p_alternate_mobile text default null,
  p_email text default null,
  p_address_line_1 text default null,
  p_address_line_2 text default null,
  p_area text default null,
  p_city text default null,
  p_state text default null,
  p_postal_code text default null,
  p_landmark text default null,
  p_notes text default null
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
  v_alternate text;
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

  v_mobile := public.normalize_indian_mobile(p_mobile);
  v_alternate := public.normalize_indian_mobile(p_alternate_mobile);

  if v_mobile is null then
    raise exception 'Invalid mobile number';
  end if;

  if p_customer_name is null or length(btrim(p_customer_name)) < 2 then
    raise exception 'Customer name is required';
  end if;

  if v_alternate is not null and v_alternate = v_mobile then
    raise exception 'Alternate mobile cannot match the primary mobile';
  end if;

  if p_email is not null and btrim(p_email) <> '' and p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
    raise exception 'Invalid email address';
  end if;

  if p_postal_code is not null and btrim(p_postal_code) <> '' and p_postal_code !~ '^\d{6}$' then
    raise exception 'Invalid postal code';
  end if;

  select id into v_existing_id
  from public.customers
  where normalized_mobile = v_mobile
  limit 1;

  if v_existing_id is not null then
    raise exception 'Customer already exists';
  end if;

  insert into public.customers (
    customer_code,
    customer_name,
    mobile,
    normalized_mobile,
    alternate_mobile,
    alternate_mobile_normalized,
    email,
    address_line1,
    address_line2,
    area,
    city,
    state,
    postal_code,
    landmark,
    notes
  ) values (
    public.next_customer_code(),
    btrim(p_customer_name),
    v_mobile,
    v_mobile,
    nullif(btrim(p_alternate_mobile), ''),
    v_alternate,
    nullif(btrim(p_email), ''),
    nullif(btrim(p_address_line_1), ''),
    nullif(btrim(p_address_line_2), ''),
    nullif(btrim(p_area), ''),
    nullif(btrim(p_city), ''),
    nullif(btrim(p_state), ''),
    nullif(btrim(p_postal_code), ''),
    nullif(btrim(p_landmark), ''),
    nullif(btrim(p_notes), '')
  )
  returning * into v_customer;

  return v_customer;
end;
$$;

create or replace function public.search_shopkeeper_customers(
  p_mobile text default null,
  p_customer_code text default null,
  p_customer_name text default null
)
returns table (
  id uuid,
  customer_code text,
  customer_name text,
  mobile text,
  alternate_mobile text,
  email text,
  address_summary text,
  last_visit_at timestamptz,
  total_orders bigint,
  pending_balance numeric
)
language sql
security definer
set search_path = public
as $$
  with normalized_input as (
    select
      public.normalize_indian_mobile(p_mobile) as mobile,
      nullif(btrim(p_customer_code), '') as customer_code,
      nullif(btrim(p_customer_name), '') as customer_name
  )
  select
    c.id,
    c.customer_code,
    c.customer_name,
    c.mobile,
    c.alternate_mobile,
    c.email,
    concat_ws(', ', c.address_line1, c.address_line2, c.area, c.city, c.state, c.postal_code, c.landmark) as address_summary,
    null::timestamptz as last_visit_at,
    0::bigint as total_orders,
    0::numeric as pending_balance
  from public.customers c
  cross join normalized_input i
  where (
    i.mobile is not null and c.normalized_mobile = i.mobile
  ) or (
    i.customer_code is not null and (
      c.customer_code = i.customer_code or c.customer_code ilike i.customer_code || '%'
    )
  ) or (
    i.customer_name is not null and length(i.customer_name) >= 2 and c.customer_name ilike '%' || i.customer_name || '%'
  )
  order by c.customer_name
  limit 20;
$$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'customers'
      and policyname = 'customers_read_authenticated'
  ) then
    create policy customers_read_authenticated
    on public.customers
    for select
    to authenticated
    using (auth.uid() is not null);
  end if;
end $$;

grant usage on schema public to authenticated;
grant select on table public.customers to authenticated;
grant execute on function public.normalize_indian_mobile(text) to authenticated;
grant execute on function public.next_customer_code() to authenticated;
grant execute on function public.register_shopkeeper_customer(text, text, text, text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.search_shopkeeper_customers(text, text, text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_indexes where schemaname='public' and tablename='customers' and indexname='customers_customer_code_key'
  ) then
    create unique index customers_customer_code_key on public.customers(customer_code);
  end if;
  if not exists (
    select 1 from pg_indexes where schemaname='public' and tablename='customers' and indexname='customers_normalized_mobile_idx'
  ) then
    create unique index customers_normalized_mobile_idx on public.customers(normalized_mobile);
  end if;
  if not exists (
    select 1 from pg_indexes where schemaname='public' and tablename='customers' and indexname='customers_customer_name_search_idx'
  ) then
    create index customers_customer_name_search_idx on public.customers(lower(customer_name));
  end if;
end $$;

