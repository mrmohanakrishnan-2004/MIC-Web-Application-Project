-- Allow Operations Managers to read the catalogue needed by the existing-order
-- editor. No order creation or mutation RPC is changed here.
begin;

do $migration$
declare
  v_signature text;
  v_definition text;
  v_updated_definition text;
begin
  foreach v_signature in array array[
    'public.shopkeeper_active_services(uuid)',
    'public.shopkeeper_branch_service_prices(uuid)'
  ] loop
    select pg_get_functiondef(to_regprocedure(v_signature)) into v_definition;
    if v_definition is null then
      raise exception 'required function is missing: %', v_signature;
    end if;

    -- Signature-specific, whitespace-tolerant structural precondition.
    if v_definition !~* $$e\.role\s+in\s*\(\s*'shopkeeper'\s*,\s*'owner'\s*,\s*'admin'\s*\)$$ then
      raise exception 'expected catalogue role guard was not found: %', v_signature;
    end if;

    v_updated_definition := regexp_replace(
      v_definition,
      $$e\.role\s+in\s*\(\s*'shopkeeper'\s*,\s*'owner'\s*,\s*'admin'\s*\)$$,
      $$e.role in ('shopkeeper', 'operations_manager', 'owner', 'admin')$$,
      'g'
    );

    -- Preserve Shopkeeper's restriction and apply the same employee-branch
    -- scope to Operations Managers. NULL remains valid for the global service
    -- catalogue call; branch prices require the employee's assigned branch.
    if v_updated_definition !~* $$if\s+v_employee\.role\s*=\s*'shopkeeper'\s+and\s+p_branch_id\s*<>\s*v_employee\.branch_id\s+then$$ then
      raise exception 'expected catalogue branch guard was not found: %', v_signature;
    end if;
    v_updated_definition := regexp_replace(
      v_updated_definition,
      $$if\s+v_employee\.role\s*=\s*'shopkeeper'\s+and\s+p_branch_id\s*<>\s*v_employee\.branch_id\s+then$$,
      $$if v_employee.role in ('shopkeeper', 'operations_manager')
   and p_branch_id is not null
   and p_branch_id <> v_employee.branch_id then$$,
      'gi'
    );

    execute v_updated_definition;
  end loop;
end
$migration$;

commit;
