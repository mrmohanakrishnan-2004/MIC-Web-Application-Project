-- =========================================================
-- SERVICES TABLE
-- Examples:
-- Washing
-- Washing + Ironing
-- Ironing
-- Dry Cleaning
-- =========================================================

create table public.services (
    id uuid primary key default gen_random_uuid(),

    service_code text not null unique,
    service_name text not null unique,

    is_active boolean not null default true,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- =========================================================
-- GARMENT ITEMS TABLE
-- Examples:
-- Shirt, Pant, Saree, Coat, Bedsheet
-- Price is not stored here because each service
-- can have a different price.
-- =========================================================

create table public.garment_items (
    id uuid primary key default gen_random_uuid(),

    item_code text not null unique,
    item_name text not null,

    category text not null check (
        category in (
            'men',
            'women',
            'kids',
            'household'
        )
    ),

    display_order integer not null default 0,

    is_active boolean not null default true,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    unique (item_name, category)
);

-- =========================================================
-- SERVICE PRICES TABLE
-- Stores the default price for each garment and service.
--
-- Example:
-- Shirt + Washing = ₹50
-- Shirt + Washing + Ironing = ₹70
-- Shirt + Ironing = ₹20
-- Shirt + Dry Cleaning = ₹120
--
-- The receptionist can still change the price while
-- creating an order. That changed price will be stored
-- later in order_items.unit_price.
-- =========================================================

create table public.service_prices (
    id uuid primary key default gen_random_uuid(),

    branch_id uuid not null
        references public.branches(id)
        on delete cascade,

    garment_item_id uuid not null
        references public.garment_items(id)
        on delete cascade,

    service_id uuid not null
        references public.services(id)
        on delete cascade,

    price numeric(10, 2) not null
        check (price >= 0),

    is_active boolean not null default true,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    unique (
        branch_id,
        garment_item_id,
        service_id
    )
);

-- =========================================================
-- ORDERS TABLE
-- Stores the main customer order.
--
-- Entering the order number or scanning the QR code
-- will show this same order.
-- =========================================================

create table public.orders (
    id uuid primary key default gen_random_uuid(),

    order_number text not null unique,

    branch_id uuid not null
        references public.branches(id),

    customer_id uuid not null
        references public.customers(id),

    created_by_employee_id uuid
        references public.employees(id)
        on delete set null,

    total_dress_count integer not null default 0
        check (total_dress_count >= 0),

    subtotal numeric(10, 2) not null default 0
        check (subtotal >= 0),

    discount_amount numeric(10, 2) not null default 0
        check (discount_amount >= 0),

    total_amount numeric(10, 2) not null default 0
        check (total_amount >= 0),

    paid_amount numeric(10, 2) not null default 0
        check (paid_amount >= 0),

    balance_amount numeric(10, 2) not null default 0
        check (balance_amount >= 0),

    current_stage text not null default 'received'
        check (
            current_stage in (
                'received',
                'washing',
                'drying',
                'dry_cleaning',
                'ironing',
                'packing',
                'ready',
                'delivered',
                'cancelled'
            )
        ),

    status text not null default 'active'
        check (
            status in (
                'draft',
                'active',
                'ready',
                'delivered',
                'cancelled'
            )
        ),

    delivery_type text not null default 'self_pickup'
        check (
            delivery_type in (
                'self_pickup',
                'home_delivery'
            )
        ),

    expected_delivery_at timestamptz,
    delivered_at timestamptz,

    notes text,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- =========================================================
-- ORDER ITEMS TABLE
-- Stores every dress selected in an order.
--
-- Supports:
-- 1. Predefined garments
-- 2. Custom garments
-- 3. Different service for each garment
-- 4. Price change during order taking
-- =========================================================

create table public.order_items (
    id uuid primary key default gen_random_uuid(),

    order_id uuid not null
        references public.orders(id)
        on delete cascade,

    garment_item_id uuid
        references public.garment_items(id)
        on delete set null,

    service_id uuid
        references public.services(id)
        on delete set null,

    item_name text not null,
    service_name text not null,

    quantity integer not null
        check (quantity > 0),

    unit_price numeric(10, 2) not null
        check (unit_price >= 0),

    line_total numeric(10, 2) not null
        check (line_total >= 0),

    is_custom_item boolean not null default false,

    custom_notes text,

    created_at timestamptz not null default now()
);-- =========================================================
-- PAYMENTS TABLE
-- Stores advance, partial, final and refund payments.
-- =========================================================

create table public.payments (
    id uuid primary key default gen_random_uuid(),

    payment_number text not null unique,

    order_id uuid not null
        references public.orders(id)
        on delete cascade,

    received_by_employee_id uuid
        references public.employees(id)
        on delete set null,

    amount numeric(10, 2) not null
        check (amount > 0),

    payment_type text not null default 'advance'
        check (
            payment_type in (
                'advance',
                'partial',
                'final',
                'refund'
            )
        ),

    payment_method text not null
        check (
            payment_method in (
                'cash',
                'upi',
                'card',
                'bank_transfer'
            )
        ),

    reference_number text,
    notes text,

    paid_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

-- =========================================================
-- INDEXES
-- Helps the application search and load data faster.
-- =========================================================

create index orders_customer_id_idx
on public.orders(customer_id);

create index orders_branch_id_idx
on public.orders(branch_id);

create index orders_current_stage_idx
on public.orders(current_stage);

create index orders_created_at_idx
on public.orders(created_at desc);

create index order_items_order_id_idx
on public.order_items(order_id);

create index payments_order_id_idx
on public.payments(order_id);

create index service_prices_lookup_idx
on public.service_prices(
    branch_id,
    garment_item_id,
    service_id
);

-- =========================================================
-- UPDATED_AT TRIGGERS
-- Uses the function created in the first migration:
-- public.update_updated_at_column()
-- =========================================================

create trigger services_update_updated_at
before update on public.services
for each row
execute function public.update_updated_at_column();

create trigger garment_items_update_updated_at
before update on public.garment_items
for each row
execute function public.update_updated_at_column();

create trigger service_prices_update_updated_at
before update on public.service_prices
for each row
execute function public.update_updated_at_column();

create trigger orders_update_updated_at
before update on public.orders
for each row
execute function public.update_updated_at_column();