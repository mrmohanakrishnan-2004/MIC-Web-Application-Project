-- MIC Laundry Management System
-- Operations Manager confirmed-order structural edit RPC regression checks.
--
-- Safe to run in Staging after the Phase 2 migration is installed.
-- This script is read-only and rollback-only; it does not create, update or
-- delete business data.

begin;

with target_function as (
  select
    p.oid,
    p.prosecdef,
    p.provolatile,
    p.proacl,
    pg_get_functiondef(p.oid) as definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'operations_update_confirmed_order_batch_structural'
    and pg_get_function_identity_arguments(p.oid) = 'p_batch_id uuid, p_expected_snapshot jsonb, p_batch_details jsonb, p_items jsonb'
),
acl as (
  select
    bool_or(grantee = to_regrole('authenticated') and privilege_type = 'EXECUTE') as authenticated_execute,
    bool_or(grantee = to_regrole('anon') and privilege_type = 'EXECUTE') as anon_execute,
    bool_or(grantee = 0 and privilege_type = 'EXECUTE') as public_execute
  from target_function tf
  cross join aclexplode(coalesce(tf.proacl, acldefault('f', (select proowner from pg_proc where oid = tf.oid)))) acl
),
checks as (
  select
    'function_exists' as test_name,
    exists(select 1 from target_function) as passed,
    'public.operations_update_confirmed_order_batch_structural(uuid,jsonb,jsonb,jsonb)' as details
  union all
  select
    'security_definer',
    coalesce((select prosecdef from target_function), false),
    'RPC must be SECURITY DEFINER with internal employee authorization'
  union all
  select
    'authenticated_execute_only',
    coalesce((select authenticated_execute and not anon_execute and not public_execute from acl), false),
    'authenticated has EXECUTE; anon/public do not'
  union all
  select
    'role_guard_present',
    coalesce((select definition like '%v_employee.role not in (''operations_manager'', ''owner'', ''admin'')%' from target_function), false),
    'OM/owner/admin role guard exists'
  union all
  select
    'advisory_lock_present',
    coalesce((select definition like '%pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0))%' from target_function), false),
    'batch-level advisory transaction lock exists'
  union all
  select
    'waiting_stage_without_activity_allowed',
    coalesce((select definition like '%not in (''received'', ''waiting_for_washing'', ''waiting_for_ironing'')%' from target_function), false),
    'received, waiting_for_washing and waiting_for_ironing are allowed before real processing starts'
  union all
  select
    'processing_history_blocks_structural_edits',
    coalesce((select definition like '%order_stage_history osh%' and definition like '%operation_stages os%' and definition like '%''washing'', ''drying'', ''ironing'', ''quality_check'', ''packing'', ''ready'', ''delivered''%' from target_function), false),
    'processing-stage history blocks structural edits even when the current stage is a waiting queue'
  union all
  select
    'processing_assignment_blocks_structural_edits',
    coalesce((select definition like '%staff_assignments sa%' and definition like '%coalesce(sa.assignment_status, ''active'') <> ''cancelled''%' from target_function), false),
    'non-cancelled processing staff assignments block structural edits'
  union all
  select
    'tag_handover_assignment_guards_present',
    coalesce((select definition like '%garment_piece_tags%' and definition like '%order_bag_tags%' and definition like '%order_handovers%' and definition like '%staff_assignments%' from target_function), false),
    'tag, bag tag, handover and assignment blockers exist'
  union all
  select
    'new_service_numbering_present',
    coalesce((select definition like '%next_branch_service_order_number(v_batch.branch_id, new_services.service_id)%' from target_function), false),
    'new service orders use branch/service numbering'
  union all
  select
    'payments_not_redistributed',
    coalesce((select definition like '%v_batch_grand_total < v_batch_total_paid%' and definition like '%edited service order total cannot be lower than allocated service payments%' from target_function), false),
    'batch total and service allocated-payment safeguards exist'
  union all
  select
    'multi_service_unallocated_payments_block_structural_edits',
    coalesce((select definition like '%cardinality(v_existing_order_ids) > 1%' and definition like '%p.order_id is null%' and definition like '%structural edits are blocked for multi-service batches with unallocated payments%' from target_function), false),
    'multi-service batches with unallocated batch payments fail closed before structural edits'
  union all
  select
    'single_service_unallocated_payments_not_blanket_blocked',
    coalesce((select definition like '%cardinality(v_existing_order_ids) > 1%' and definition not like '%cardinality(v_existing_order_ids) >= 1%' from target_function), false),
    'unallocated payment guard is scoped to batches with more than one active service order'
  union all
  select
    'linked_payment_protection_present',
    coalesce((select definition like '%p.order_id = o.id%' and definition like '%service orders with allocated payments cannot be removed%' and definition like '%edited service order total cannot be lower than allocated service payments%' from target_function), false),
    'service-linked payments prevent unsafe removal and below-paid totals'
  union all
  select
    'batch_payment_invariants_present',
    coalesce((select definition like '%sum(p.amount)%' and definition like '%p.order_batch_id = v_batch.id%' and definition like '%v_batch_grand_total < v_batch_total_paid%' and definition like '%total_paid = v_batch_total_paid%' from target_function), false),
    'batch ledger total is preserved and batch balance is recalculated from nonvoided payments'
  union all
  select
    'stage_history_uses_created_by',
    coalesce((select definition like '%order_stage_history(order_id, stage_id, started_at, notes, created_by)%' and definition not like '%order_stage_history(order_id, stage_id, started_at, notes, started_by)%' from target_function), false),
    'new service stage history uses created_by, not missing started_by'
)
select test_name, passed, details
from checks
order by test_name;

rollback;
