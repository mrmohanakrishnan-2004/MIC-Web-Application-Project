-- Minimal browser-access fix for Operations Manager dashboard views.
-- This migration deliberately preserves all existing RLS settings, policies, table grants,
-- functions, and write permissions. The existing operational-table policies remain authoritative.

grant usage on schema public to authenticated;

-- Dashboard data is never available to the anonymous browser role.
revoke all on table public.operations_active_orders_view from anon;
revoke all on table public.operations_staff_workload_view from anon;
revoke all on table public.operation_stage_summary_view from anon;
revoke all on table public.sorting_tagging_dashboard_view from anon;

-- The views already exist in the Operations Manager migration. Granting SELECT is the
-- minimum required change for the regular authenticated Supabase browser client.
grant select on table public.operations_active_orders_view to authenticated;
grant select on table public.operations_staff_workload_view to authenticated;
grant select on table public.operation_stage_summary_view to authenticated;
grant select on table public.sorting_tagging_dashboard_view to authenticated;

-- Do not set security_invoker here. The existing core-table RLS and grants have not been
-- fully audited, and changing view security could require new underlying-table privileges
-- or alter established module behaviour.
