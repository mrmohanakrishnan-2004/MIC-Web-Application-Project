-- Remove the temporary special mutation block for provenance-marked Fabklean
-- historical orders.
--
-- Historical provenance remains intact in public.order_import_provenance.
-- After this migration, Fabklean historical orders are governed by the same
-- existing MIC RPC/RLS/workflow authorization as normal MIC orders.

drop trigger if exists protect_fabklean_historical_order_batches on public.order_batches;
drop trigger if exists protect_fabklean_historical_orders on public.orders;
drop trigger if exists protect_fabklean_historical_order_items on public.order_items;
drop trigger if exists protect_fabklean_historical_payments on public.payments;
drop trigger if exists protect_fabklean_historical_order_stage_history on public.order_stage_history;
drop trigger if exists protect_fabklean_historical_staff_assignments on public.staff_assignments;
drop trigger if exists protect_fabklean_historical_staff_reassignment_audit on public.staff_reassignment_audit;
drop trigger if exists protect_fabklean_historical_order_handovers on public.order_handovers;
drop trigger if exists protect_fabklean_historical_order_bag_tags on public.order_bag_tags;
drop trigger if exists protect_fabklean_historical_garment_piece_tags on public.garment_piece_tags;

drop function if exists public.guard_fabklean_historical_order_batch_write();
drop function if exists public.guard_fabklean_historical_order_write();
drop function if exists public.guard_fabklean_historical_order_item_write();
drop function if exists public.guard_fabklean_historical_payment_write();
drop function if exists public.guard_fabklean_historical_order_related_write();
drop function if exists public.guard_fabklean_historical_handover_write();
drop function if exists public.guard_fabklean_historical_batch_tag_write();
drop function if exists public.guard_fabklean_historical_garment_piece_tag_write();
drop function if exists public.reject_shopkeeper_om_fabklean_historical_mutation(uuid);
drop function if exists public.is_protected_fabklean_historical_batch(uuid);
