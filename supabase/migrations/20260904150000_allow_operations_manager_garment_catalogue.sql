-- Allow Operations Managers to load the existing garment catalogue.
-- No order, pricing, transfer, payment, or delivery behavior is changed.
begin;

create or replace function public.shopkeeper_garments_by_category(
  p_branch_id uuid default null
)
returns table (
  id uuid,
  item_code text,
  item_name text,
  category text,
  display_order integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
    and e.role in ('shopkeeper', 'operations_manager', 'owner', 'admin')
  limit 1;

  if not found then
    raise exception 'Employee profile is not authorized';
  end if;

  if v_employee.role = 'shopkeeper'
     and p_branch_id is not null
     and p_branch_id <> v_employee.branch_id then
    raise exception 'Shopkeeper cannot access another branch';
  end if;

  return query
  select
    gi.id,
    gi.item_code,
    gi.item_name,
    gi.category,
    gi.display_order
  from public.garment_items gi
  where gi.is_active = true
  order by gi.category, gi.display_order, gi.item_name;
end;
$$;

revoke all on function public.shopkeeper_garments_by_category(uuid) from public;
revoke all on function public.shopkeeper_garments_by_category(uuid) from anon;
grant execute on function public.shopkeeper_garments_by_category(uuid) to authenticated;

commit;
