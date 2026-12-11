-- Keep Operations Manager global search responsive on large current and historical datasets.
-- The RPC intentionally supports contains searches across order, batch, customer, and
-- phone fields; trigram indexes prevent those predicates from forcing full-table scans.

create extension if not exists pg_trgm;

create index if not exists orders_order_number_trgm_idx
  on public.orders using gin (order_number gin_trgm_ops);

create index if not exists order_batches_batch_number_trgm_idx
  on public.order_batches using gin (batch_number gin_trgm_ops);

create index if not exists customers_customer_name_trgm_idx
  on public.customers using gin (customer_name gin_trgm_ops);

create index if not exists customers_mobile_trgm_idx
  on public.customers using gin (mobile gin_trgm_ops);

create index if not exists customers_alternate_mobile_trgm_idx
  on public.customers using gin (alternate_mobile gin_trgm_ops);

create index if not exists customers_normalized_mobile_trgm_idx
  on public.customers using gin (normalized_mobile gin_trgm_ops);

create index if not exists customers_alternate_mobile_normalized_trgm_idx
  on public.customers using gin (alternate_mobile_normalized gin_trgm_ops);
