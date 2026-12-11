-- REVIEW ONLY / STAGING ONLY. Do not execute without approval.

begin;
revoke all on function public.shopkeeper_global_action_capabilities(uuid, uuid) from public, anon, authenticated;
drop function if exists public.shopkeeper_global_action_capabilities(uuid, uuid);
commit;
