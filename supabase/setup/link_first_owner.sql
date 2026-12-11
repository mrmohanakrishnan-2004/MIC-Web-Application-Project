-- First-owner bootstrap script for MIC Laundry Management System.
--
-- This script is safe to rerun. It inserts the Owner when missing or updates
-- the existing employee matched by employee_code or auth_user_id.

do $$
declare
  v_auth_user_uuid_text text := '885bdf6b-f833-43a5-9d7d-03aa20f562db';
  v_employee_code text := 'OWN001';
  v_employee_name text := 'MIC Owner';
  v_branch_id_text text := '49c292e1-7096-4d47-bc77-fabcd435c83e';

  v_auth_user_uuid uuid;
  v_branch_id uuid;
  v_branch_name text;
  v_auth_email text;
  v_existing_owner_id uuid;
  v_conflicting_employee_code text;
begin
  if v_auth_user_uuid_text is null
     or btrim(v_auth_user_uuid_text) = '' then
    raise exception 'Auth user UUID is required.';
  end if;

  if v_employee_code is null
     or btrim(v_employee_code) = '' then
    raise exception 'Owner employee code is required.';
  end if;

  if v_employee_name is null
     or btrim(v_employee_name) = '' then
    raise exception 'Owner employee name is required.';
  end if;

  if v_branch_id_text is null
     or btrim(v_branch_id_text) = '' then
    raise exception 'Branch UUID is required.';
  end if;

  begin
    v_auth_user_uuid := v_auth_user_uuid_text::uuid;
  exception
    when invalid_text_representation then
      raise exception
        'The Auth user UUID "%" is not a valid UUID.',
        v_auth_user_uuid_text;
  end;

  begin
    v_branch_id := v_branch_id_text::uuid;
  exception
    when invalid_text_representation then
      raise exception
        'The branch ID "%" is not a valid UUID.',
        v_branch_id_text;
  end;

  select u.email
  into v_auth_email
  from auth.users u
  where u.id = v_auth_user_uuid;

  if v_auth_email is null then
    raise exception
      'Auth user % was not found in Authentication > Users.',
      v_auth_user_uuid;
  end if;

  select b.branch_name
  into v_branch_name
  from public.branches b
  where b.id = v_branch_id;

  if v_branch_name is null then
    raise exception
      'Branch % was not found in public.branches.',
      v_branch_id;
  end if;

  if exists (
    select 1
    from public.employees e
    where e.auth_user_id = v_auth_user_uuid
      and e.employee_code <> v_employee_code
  ) then
    raise exception
      'Auth user % is already linked to a different employee row.',
      v_auth_user_uuid;
  end if;

  select e.employee_code
  into v_conflicting_employee_code
  from public.employees e
  where e.employee_code = v_employee_code
    and e.auth_user_id is not null
    and e.auth_user_id <> v_auth_user_uuid
  limit 1;

  if v_conflicting_employee_code is not null then
    raise exception
      'Employee code % is already linked to a different Auth user.',
      v_employee_code;
  end if;

  select e.id
  into v_existing_owner_id
  from public.employees e
  where e.employee_code = v_employee_code
     or e.auth_user_id = v_auth_user_uuid
  order by
    case
      when e.auth_user_id = v_auth_user_uuid then 0
      else 1
    end
  limit 1;

  if v_existing_owner_id is null then
    insert into public.employees (
      employee_code,
      employee_name,
      username,
      auth_user_id,
      role,
      branch_id,
      is_active
    )
    values (
      btrim(v_employee_code),
      btrim(v_employee_name),
      lower(replace(btrim(v_employee_code), ' ', '.')) || '.owner',
      v_auth_user_uuid,
      'owner',
      v_branch_id,
      true
    );
  else
    update public.employees
    set
      employee_code = btrim(v_employee_code),
      employee_name = btrim(v_employee_name),
      username = coalesce(
        nullif(username, ''),
        lower(replace(btrim(v_employee_code), ' ', '.')) || '.owner'
      ),
      auth_user_id = v_auth_user_uuid,
      role = 'owner',
      branch_id = v_branch_id,
      is_active = true
    where id = v_existing_owner_id;
  end if;

  raise notice
    'Owner account linked successfully. Email: %, employee code: %, branch: %',
    v_auth_email,
    v_employee_code,
    v_branch_name;
end
$$;

select
  e.id,
  e.employee_code,
  e.employee_name,
  e.username,
  e.role,
  e.is_active,
  e.auth_user_id,
  u.email as auth_email,
  e.branch_id,
  b.branch_name
from public.employees e
join auth.users u
  on u.id = e.auth_user_id
left join public.branches b
  on b.id = e.branch_id
where e.auth_user_id = '885bdf6b-f833-43a5-9d7d-03aa20f562db'::uuid
   or e.employee_code = 'OWN001';