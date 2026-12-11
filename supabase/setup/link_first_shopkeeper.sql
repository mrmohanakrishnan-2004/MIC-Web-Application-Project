-- First-shopkeeper bootstrap script.
--
-- This script is safe to rerun. It updates an existing Shopkeeper row matched
-- by employee_code or auth_user_id, or inserts a new row when no match exists.

do $$
declare
  v_auth_user_uuid uuid := '21198db2-31a0-4221-8add-0b511159aeff';
  v_employee_code text := 'SHOP001';
  v_employee_name text := 'MIC Shopkeeper';
  v_branch_id uuid := '49c292e1-7096-4d47-bc77-fabcd435c83e';

  v_auth_email text;
  v_branch_name text;
  v_existing_employee_id uuid;
  v_conflict_employee_code text;
begin
  if v_auth_user_uuid is null then
    raise exception 'A valid Auth user UUID is required.';
  end if;

  if v_employee_code is null or btrim(v_employee_code) = '' then
    raise exception 'A Shopkeeper employee code is required.';
  end if;

  if v_employee_name is null or btrim(v_employee_name) = '' then
    raise exception 'A Shopkeeper employee name is required.';
  end if;

  if v_branch_id is null then
    raise exception 'A valid branch UUID is required.';
  end if;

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
      'Auth user % is already linked to another employee row.',
      v_auth_user_uuid;
  end if;

  select e.employee_code
  into v_conflict_employee_code
  from public.employees e
  where e.employee_code = v_employee_code
    and e.auth_user_id is not null
    and e.auth_user_id <> v_auth_user_uuid
  limit 1;

  if v_conflict_employee_code is not null then
    raise exception
      'Employee code % is already linked to a different Auth user.',
      v_employee_code;
  end if;

  select e.id
  into v_existing_employee_id
  from public.employees e
  where e.employee_code = v_employee_code
     or e.auth_user_id = v_auth_user_uuid
  order by
    case
      when e.auth_user_id = v_auth_user_uuid then 0
      else 1
    end
  limit 1;

  if v_existing_employee_id is null then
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
      lower(replace(btrim(v_employee_code), ' ', '.')) || '.shopkeeper',
      v_auth_user_uuid,
      'shopkeeper',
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
        lower(replace(btrim(v_employee_code), ' ', '.')) || '.shopkeeper'
      ),
      auth_user_id = v_auth_user_uuid,
      role = 'shopkeeper',
      branch_id = v_branch_id,
      is_active = true
    where id = v_existing_employee_id;
  end if;

  raise notice
    'Shopkeeper linked successfully. Email: %, employee code: %, branch: %',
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
where e.auth_user_id = '21198db2-31a0-4221-8add-0b511159aeff'::uuid
   or e.employee_code = 'SHOP001';