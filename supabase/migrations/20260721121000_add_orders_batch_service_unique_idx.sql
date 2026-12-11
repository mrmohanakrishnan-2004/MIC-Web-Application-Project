-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- Ensure each order batch has at most one operational order
-- per service.
--
-- This index already exists in the remote Supabase database,
-- but no local migration currently defines it.
-- =========================================================

create unique index if not exists orders_batch_service_unique_idx
on public.orders (order_batch_id, service_id)
where order_batch_id is not null
  and service_id is not null;

-- =========================================================
-- Read-only validation example
-- =========================================================

-- select
--   schemaname,
--   tablename,
--   indexname,
--   indexdef
-- from pg_indexes
-- where schemaname = 'public'
--   and tablename = 'orders'
--   and indexname = 'orders_batch_service_unique_idx';

-- Rollback, if this migration must be reverted manually:
-- drop index if exists public.orders_batch_service_unique_idx;
