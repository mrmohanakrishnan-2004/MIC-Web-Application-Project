-- =========================================================
-- MIC Laundry Management System
-- Option B Structure Migration
--
-- One customer visit = one order_batches row.
-- One customer visit can create multiple independent
-- operational orders in public.orders.
--
-- STRUCTURE ONLY:
-- - No RPCs
-- - No functions
-- - No procedures
-- - No triggers
-- - No views
-- - No seed/test data
-- =========================================================

-- =========================================================
-- 1. CUSTOMER VISIT / ORDER BATCHES
-- =========================================================
--
-- Delivery/source compatibility:
-- - Standard delivery_type values:
--   'customer_pickup', 'home_delivery'
-- - Business "Customer Pickup" maps to delivery_type = 'customer_pickup'.
-- - Business "Home Delivery" maps to delivery_type = 'home_delivery'.
-- - Movement between the processing branch and the originating branch
--   is an internal branch-transfer workflow and is not stored as a
--   separate customer delivery_type.
-- - The existing source_type = 'branch' value is retained only for
--   compatibility with existing branch-origin/source workflows.

alter table public.orders
  drop constraint if exists orders_delivery_type_check;

update public.orders
set delivery_type = 'customer_pickup'
where delivery_type = 'self_pickup';

alter table public.orders
  add constraint orders_delivery_type_check
  check (delivery_type in ('customer_pickup', 'home_delivery'));

create table if not exists public.order_batches (
  id uuid primary key default gen_random_uuid(),

  batch_number text unique,

  customer_id uuid not null
    references public.customers(id)
    on delete restrict,

  branch_id uuid not null
    references public.branches(id)
    on delete restrict,

  created_by_employee_id uuid
    references public.employees(id)
    on delete set null,

  order_date date not null default current_date,

  source_type text not null default 'walk_in'
    check (source_type in ('walk_in', 'home_pickup')),

  delivery_type text not null default 'customer_pickup'
    check (delivery_type in ('customer_pickup', 'home_delivery')),

  expected_delivery_at timestamptz,
  expected_delivery_time time,

  is_express boolean not null default false,

  total_pieces integer not null default 0
    check (total_pieces >= 0),

  base_subtotal numeric(12, 2) not null default 0
    check (base_subtotal >= 0),

  express_charge_total numeric(12, 2) not null default 0
    check (express_charge_total >= 0),

  grand_total numeric(12, 2) not null default 0
    check (grand_total >= 0),

  notes text,

  status text not null default 'draft'
    check (status in ('draft', 'confirmed', 'partially_completed', 'completed', 'cancelled')),

  confirmed_at timestamptz,
  cancelled_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.order_batches is
  'Parent customer visit record. Under Option B, one batch can contain multiple independent operational orders.';

comment on column public.order_batches.notes is
  'Internal employee notes for the customer visit. Not customer-facing.';

comment on column public.order_batches.is_express is
  'Summary/default express flag for the customer visit. Each child operational order keeps its own authoritative orders.is_express value.';

-- =========================================================
-- 2. EXISTING ORDERS TABLE - ADD OPTION B STRUCTURE
-- =========================================================

alter table public.orders
  add column if not exists order_batch_id uuid
    references public.order_batches(id)
    on delete set null,
  add column if not exists service_id uuid
    references public.services(id)
    on delete restrict,
  add column if not exists service_code_snapshot text,
  add column if not exists service_name_snapshot text,
  add column if not exists service_order_sequence bigint
    check (service_order_sequence is null or service_order_sequence > 0),
  add column if not exists bag_count integer not null default 1
    check (bag_count > 0),
  add column if not exists is_express boolean not null default false,
  add column if not exists base_subtotal numeric(12, 2) not null default 0
    check (base_subtotal >= 0),
  add column if not exists express_charge_total numeric(12, 2) not null default 0
    check (express_charge_total >= 0),
  add column if not exists final_total numeric(12, 2) not null default 0
    check (final_total >= 0),
  add column if not exists confirmed_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists edited_at timestamptz,
  add column if not exists last_edited_by uuid
    references public.employees(id)
    on delete set null,
  add column if not exists order_edit_version integer not null default 1
    check (order_edit_version > 0),
  add column if not exists order_locked_at timestamptz,
  add column if not exists order_locked_by uuid
    references public.employees(id)
    on delete set null;

comment on column public.orders.order_batch_id is
  'Links an operational service order to its parent customer visit batch.';

comment on column public.orders.service_id is
  'Primary service for this operational order under Option B.';

comment on column public.orders.service_code_snapshot is
  'Service code captured at order creation time for historical stability.';

comment on column public.orders.service_name_snapshot is
  'Service name captured at order creation time for historical stability.';

comment on column public.orders.bag_count is
  'Number of physical bags for this independent operational service order.';

comment on column public.orders.is_express is
  'Authoritative express delivery pricing flag for this independent operational order. Child orders in the same batch are not forced to share the same express setting.';

comment on column public.orders.base_subtotal is
  'Base amount before express delivery charge.';

comment on column public.orders.express_charge_total is
  'Express delivery charge amount for this operational order.';

comment on column public.orders.final_total is
  'Final amount after base subtotal and express charge.';

-- =========================================================
-- 3. EXISTING ORDER ITEMS TABLE - ADD OPTION B STRUCTURE
-- =========================================================

alter table public.order_items
  add column if not exists base_unit_price numeric(12, 2)
    check (base_unit_price is null or base_unit_price >= 0),
  add column if not exists express_charge_unit numeric(12, 2) not null default 0
    check (express_charge_unit >= 0),
  add column if not exists final_unit_price numeric(12, 2)
    check (final_unit_price is null or final_unit_price >= 0),
  add column if not exists base_line_total numeric(12, 2)
    check (base_line_total is null or base_line_total >= 0),
  add column if not exists express_charge_total numeric(12, 2) not null default 0
    check (express_charge_total >= 0),
  add column if not exists final_line_total numeric(12, 2)
    check (final_line_total is null or final_line_total >= 0),
  add column if not exists stain_count integer not null default 0
    check (stain_count >= 0),
  add column if not exists price_source text not null default 'catalogue'
    check (price_source in ('catalogue', 'manual_override', 'custom')),
  add column if not exists price_override_reason text,
  add column if not exists price_edited_by uuid
    references public.employees(id)
    on delete set null,
  add column if not exists price_edited_at timestamptz;

comment on column public.order_items.base_unit_price is
  'Base unit price before express delivery charge.';

comment on column public.order_items.express_charge_unit is
  'Per-piece express delivery charge.';

comment on column public.order_items.final_unit_price is
  'Final unit price after express delivery charge.';

comment on column public.order_items.stain_count is
  'Garment-line stain count. Does not affect piece count.';

comment on column public.order_items.price_source is
  'Indicates whether the price came from catalogue pricing, manual override, or custom item entry.';

-- =========================================================
-- 4. BRANCH + SERVICE ORDER COUNTERS
-- =========================================================

create table if not exists public.branch_service_order_counters (
  branch_id uuid not null
    references public.branches(id)
    on delete cascade,

  service_id uuid not null
    references public.services(id)
    on delete cascade,

  next_sequence bigint not null default 1
    check (next_sequence > 0),

  updated_at timestamptz not null default now(),

  primary key (branch_id, service_id)
);

comment on table public.branch_service_order_counters is
  'Permanent branch + service order number counters for service-specific Order IDs such as TN-DC0001.';

comment on column public.branch_service_order_counters.next_sequence is
  'Next permanent sequence number for this branch and service. It must never reset daily, monthly, or yearly. Frontend writes are blocked; only a future security-definer order-number function should mutate counters.';

comment on column public.branch_service_order_counters.branch_id is
  'Uses existing branches.order_prefix as the branch order code source; no duplicate branch code column is introduced in this migration.';

comment on column public.branch_service_order_counters.service_id is
  'Uses existing services.service_code as the service order code source; no duplicate service code column is introduced in this migration.';

-- =========================================================
-- 5. INDEXES
-- =========================================================

create index if not exists order_batches_customer_id_idx
  on public.order_batches(customer_id);

create index if not exists order_batches_branch_id_idx
  on public.order_batches(branch_id);

create index if not exists order_batches_created_by_employee_id_idx
  on public.order_batches(created_by_employee_id);

create index if not exists order_batches_order_date_idx
  on public.order_batches(order_date desc);

create index if not exists order_batches_status_idx
  on public.order_batches(status);

create index if not exists orders_order_batch_id_idx
  on public.orders(order_batch_id);

create index if not exists orders_service_id_idx
  on public.orders(service_id);

create index if not exists orders_batch_service_idx
  on public.orders(order_batch_id, service_id);

create unique index if not exists orders_branch_service_sequence_unique_idx
  on public.orders(branch_id, service_id, service_order_sequence)
  where service_id is not null
    and service_order_sequence is not null;

create index if not exists order_items_stain_count_idx
  on public.order_items(stain_count)
  where stain_count > 0;

create index if not exists branch_service_order_counters_service_id_idx
  on public.branch_service_order_counters(service_id);

create index if not exists branch_service_order_counters_updated_at_idx
  on public.branch_service_order_counters(updated_at desc);

-- =========================================================
-- 6. RLS FOR NEW TABLES ONLY
-- =========================================================

alter table public.order_batches enable row level security;
alter table public.branch_service_order_counters enable row level security;

grant select on table public.order_batches to authenticated;
grant select on table public.branch_service_order_counters to authenticated;

comment on table public.branch_service_order_counters is
  'Permanent branch + service order number counters for service-specific Order IDs such as TN-DC0001. Authenticated users receive SELECT only; INSERT and UPDATE are intentionally reserved for a future security-definer order-number function.';

comment on table public.order_batches is
  'Parent customer visit record. Under Option B, one batch can contain multiple independent operational orders. Direct authenticated writes are intentionally not granted; future atomic RPCs should insert and update batches.';

create policy order_batches_select_authenticated_staff
on public.order_batches
for select
to authenticated
using (
  exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
      and (
        e.role in ('owner', 'admin', 'operations_manager')
        or e.branch_id = order_batches.branch_id
      )
  )
);

create policy branch_service_order_counters_select_owner_admin_operations
on public.branch_service_order_counters
for select
to authenticated
using (
  exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
      and e.role in ('owner', 'admin', 'operations_manager')
  )
);
