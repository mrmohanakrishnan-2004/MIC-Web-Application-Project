-- =========================================================
-- MIC Laundry Management System
-- Phase 2 - Module 1
--
-- Purpose:
-- Adds the minimum item-level pricing audit fields required to
-- distinguish system-calculated pricing from the final charged
-- selling price.
--
-- This migration is additive only.
-- It does not recreate tables, change RLS, or modify existing RPCs.
-- =========================================================

alter table public.order_items
  add column if not exists express_charge_rate numeric(8, 4)
    check (express_charge_rate is null or express_charge_rate >= 0),
  add column if not exists system_calculated_unit_price numeric(12, 2)
    check (system_calculated_unit_price is null or system_calculated_unit_price >= 0);

comment on column public.order_items.express_charge_rate is
  'Express percentage/rate used when the item was priced. Example: 0.5000 means 50%. Null for non-express items.';

comment on column public.order_items.system_calculated_unit_price is
  'System suggested unit price before any manual final-price override. Normally base_unit_price + express_charge_unit.';

-- Rollback, if this migration must be reverted manually:
--
-- alter table public.order_items
--   drop column if exists system_calculated_unit_price,
--   drop column if exists express_charge_rate;
