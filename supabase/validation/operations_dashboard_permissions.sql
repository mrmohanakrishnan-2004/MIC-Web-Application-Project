-- Run in Supabase SQL Editor before and after the minimal permissions migration.
select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('branches','customers','orders','employees','operation_stages','order_stage_history','staff_assignments','garment_alerts','order_handovers','sorting_tagging_queue','staff_shift_status','staff_stage_skills','staff_reassignment_audit') order by c.relname;
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' and tablename in ('branches','customers','orders','employees','operation_stages','order_stage_history','staff_assignments','garment_alerts','order_handovers','sorting_tagging_queue','staff_shift_status','staff_stage_skills','staff_reassignment_audit') order by tablename, policyname;
select table_name from information_schema.views where table_schema = 'public' and table_name in ('operations_staff_workload_view','operations_active_orders_view','operation_stage_summary_view','sorting_tagging_dashboard_view') order by table_name;
select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in ('operations_staff_workload_view','operations_active_orders_view','operation_stage_summary_view','sorting_tagging_dashboard_view') order by table_name, grantee;
select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in ('operation_stages','order_stage_history','staff_assignments','garment_alerts','order_handovers','sorting_tagging_queue','staff_shift_status','staff_stage_skills','staff_reassignment_audit') order by table_name, grantee, privilege_type;
-- Execute the following with a real authenticated JWT for each role to confirm mapping and access.
select employee_code, employee_name, role, branch_id from public.employees where auth_user_id = auth.uid();
select * from public.operations_staff_workload_view limit 5;
select * from public.operations_active_orders_view limit 5;
-- Write permission audit: inspect existing policies/grants above, then test only in a non-production order.
