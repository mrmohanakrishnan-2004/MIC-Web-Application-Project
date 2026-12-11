create table public.branches (
    id uuid primary key default gen_random_uuid(),
    branch_code text not null unique,
    branch_name text not null,
    address text,
    phone text,
    is_main_branch boolean not null default false,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.employees (
    id uuid primary key default gen_random_uuid(),

    employee_code text not null unique,
    employee_name text not null,

    username text not null unique,

    auth_user_id uuid unique
        references auth.users(id)
        on delete set null,

    mobile text,
    email text,

    role text not null check (
        role in (
            'owner',
            'admin',
            'operations_manager',
            'shopkeeper',
            'delivery_person',
            'washing_staff',
            'ironing_staff'
        )
    ),

    branch_id uuid references public.branches(id),

    is_active boolean not null default true,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- =========================================================
-- CUSTOMERS TABLE
-- Customer name and mobile number are mandatory.
-- All other details are optional.
-- =========================================================

create table public.customers (
    id uuid primary key default gen_random_uuid(),

    customer_name text not null,
    mobile text not null,

    alternate_mobile text,
    email text,

    address_line1 text,
    address_line2 text,
    area text,
    city text,
    state text,
    postal_code text,

    preferred_branch_id uuid
        references public.branches(id)
        on delete set null,

    notes text,

    is_active boolean not null default true,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Helps the software search customers quickly by mobile number.
create index customers_mobile_idx
on public.customers(mobile);

-- Helps the software search customers by name without
-- considering uppercase or lowercase letters.
create index customers_name_idx
on public.customers(lower(customer_name));

-- Automatically updates the updated_at column
-- whenever a row is modified.

create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

-- =========================================================
-- UPDATED_AT TRIGGERS
-- Automatically updates updated_at whenever a record changes.
-- =========================================================

create trigger branches_update_updated_at
before update on public.branches
for each row
execute function public.update_updated_at_column();

create trigger employees_update_updated_at
before update on public.employees
for each row
execute function public.update_updated_at_column();

create trigger customers_update_updated_at
before update on public.customers
for each row
execute function public.update_updated_at_column();