begin;

create or replace function public.record_delivery_person_handover(
  p_order_batch_id uuid,
  p_delivery_person_name text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_auth_user_id uuid;
  v_employee public.employees;
  v_person_name text := btrim(coalesce(p_delivery_person_name, ''));
  v_note text := nullif(btrim(coalesce(p_notes, '')), '');
  v_tag text;
  v_existing_notes text;
  v_next_notes text;
begin
  v_auth_user_id := auth.uid();
  if v_auth_user_id is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = v_auth_user_id
    and e.is_active = true
  limit 1;

  if not found or v_employee.role not in ('shopkeeper', 'operations_manager', 'owner', 'admin') then
    raise exception 'unauthorized role'
      using errcode = '42501';
  end if;

  if p_order_batch_id is null then
    raise exception 'order batch id is required'
      using errcode = '22023';
  end if;

  if v_person_name = '' then
    raise exception 'delivery person name is required'
      using errcode = '22023';
  end if;

  if v_employee.role = 'shopkeeper' then
    if not exists (
      select 1
      from public.order_batches ob
      where ob.id = p_order_batch_id
        and (
          ob.branch_id = v_employee.branch_id
          or exists (
            select 1
            from public.order_handovers oh
            where oh.order_batch_id = ob.id
              and (oh.from_branch_id = v_employee.branch_id or oh.to_branch_id = v_employee.branch_id)
          )
        )
    ) then
      raise exception 'order batch not accessible for this branch'
        using errcode = '42501';
    end if;
  end if;

  select ob.notes
  into v_existing_notes
  from public.order_batches ob
  where ob.id = p_order_batch_id;

  if not found then
    raise exception 'order batch not found'
      using errcode = 'P0002';
  end if;

  v_tag := '[Delivery Person: ' || v_person_name
    || case when v_note is not null then ' | Notes: ' || v_note else '' end
    || ']';

  v_next_notes := case
    when nullif(btrim(coalesce(v_existing_notes, '')), '') is not null
      then btrim(v_existing_notes) || E'\n' || v_tag
    else v_tag
  end;

  update public.order_batches
  set
    delivery_type = 'home_delivery',
    notes = v_next_notes,
    updated_at = now()
  where id = p_order_batch_id;
end;
$function$;

revoke all on function public.record_delivery_person_handover(uuid, text, text) from public, anon;
grant execute on function public.record_delivery_person_handover(uuid, text, text) to authenticated, service_role;

commit;
