-- =========================================================
-- MIC Laundry Management System
-- Correct T-Nagar branch display code for NEW order numbers
--
-- Purpose:
-- - public.next_branch_service_order_number(uuid, uuid) uses
--   public.branches.branch_code as the backend-generated Order ID prefix.
-- - The T-Nagar branch must use the approved production code TN.
--
-- Safety:
-- - This migration updates only the branch master row.
-- - It does not update or rewrite historical public.orders.order_number
--   values.
-- - It is idempotent when the T-Nagar branch is already configured as TN.
-- =========================================================

do $$
declare
  v_target_branch_id uuid;
  v_target_count bigint;
  v_existing_tn_count bigint;
begin
  select count(*)
  into v_target_count
  from public.branches b
  where upper(btrim(b.branch_code)) = 'TNG'
    and regexp_replace(lower(btrim(b.branch_name)), '[^a-z0-9]+', '', 'g') = 'tnagar';

  select count(*)
  into v_existing_tn_count
  from public.branches b
  where upper(btrim(b.branch_code)) = 'TN'
    and regexp_replace(lower(btrim(b.branch_name)), '[^a-z0-9]+', '', 'g') = 'tnagar';

  if v_target_count = 0 and v_existing_tn_count = 1 then
    -- Already corrected; safe to rerun.
    return;
  end if;

  if v_target_count = 0 and v_existing_tn_count > 1 then
    raise exception 'multiple T-Nagar branches with branch_code TN matched; migration aborted'
      using errcode = 'P0001';
  end if;

  if v_target_count = 0 then
    raise exception 'T-Nagar branch with branch_code TNG or TN was not found; migration aborted'
      using errcode = 'P0001';
  end if;

  if v_target_count > 1 then
    raise exception 'multiple T-Nagar branches with branch_code TNG matched; migration aborted'
      using errcode = 'P0001';
  end if;

  select b.id
  into v_target_branch_id
  from public.branches b
  where upper(btrim(b.branch_code)) = 'TNG'
    and regexp_replace(lower(btrim(b.branch_name)), '[^a-z0-9]+', '', 'g') = 'tnagar'
  limit 1;

  if v_target_branch_id is null then
    raise exception 'expected exactly one T-Nagar branch with branch_code TNG, found %', v_target_count
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.branches b
    where upper(btrim(b.branch_code)) = 'TN'
      and b.id <> v_target_branch_id
  ) then
    raise exception 'branch_code TN is already used by another branch'
      using errcode = '23505';
  end if;

  update public.branches b
  set branch_code = 'TN',
      updated_at = now()
  where b.id = v_target_branch_id
    and upper(btrim(b.branch_code)) = 'TNG'
    and regexp_replace(lower(btrim(b.branch_name)), '[^a-z0-9]+', '', 'g') = 'tnagar';
end;
$$;
