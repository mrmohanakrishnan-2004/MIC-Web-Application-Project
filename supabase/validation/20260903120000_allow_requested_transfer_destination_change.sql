select
  n.nspname as schema_name,
  p.proname,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  p.prosecdef as security_definer,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'branch_transfer_change_destination'
  and pg_get_function_identity_arguments(p.oid) = 'p_order_handover_id uuid, p_to_branch_id uuid';
