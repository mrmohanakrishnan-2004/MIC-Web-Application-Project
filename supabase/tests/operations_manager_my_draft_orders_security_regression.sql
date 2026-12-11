-- Read-only regression checks for 20261008143000_restrict_om_draft_edit_access.sql.
-- Execute in a controlled Staging test session with fixture identities; this
-- file intentionally does not create, update or delete business data.

select
  p.oid::regprocedure as signature,
  p.prosecdef as security_definer,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'operations_manager_my_draft_orders';

select
  p.oid::regprocedure as signature,
  pg_get_functiondef(p.oid) ilike '%operations manager draft access denied%' as has_om_draft_guard
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.oid::regprocedure::text in (
    'public.shopkeeper_order_batch_for_edit(uuid)',
    'public.add_order_item(uuid,uuid,uuid,text,integer,numeric,integer,text,text)',
    'public.update_order_item(uuid,integer,uuid,uuid,text,text,integer,boolean,numeric,boolean,text)',
    'public.remove_order_item(uuid)',
    'public.update_order_batch_draft(uuid,text,text,timestamptz,time,boolean,text)'
  );

-- Manual authenticated-session assertions to run with fixture UUIDs:
--   own draft, same branch        => allowed
--   another employee draft        => 42501
--   another branch draft          => 42501
--   confirmed own order           => existing OM operational behavior
--   delivered own order           => existing delivered/editability denial
