begin;

create or replace function public.operations_manager_my_draft_orders(
  p_page integer default 1,
  p_page_size integer default 30
)
returns table (
  order_batch_id uuid,
  batch_number text,
  customer_name text,
  customer_mobile text,
  branch_name text,
  order_date date,
  updated_at timestamptz,
  total_pieces integer,
  grand_total numeric,
  notes text,
  total_count bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employee public.employees;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
begin
  select e.*
  into v_employee
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
    and e.role = 'operations_manager'
  limit 1;

  if not found then
    raise exception 'Operations Manager authorization required'
      using errcode = '42501';
  end if;

  return query
  select
    ob.id,
    ob.batch_number,
    coalesce(c.customer_name, 'Customer unavailable'),
    coalesce(c.mobile, ''),
    coalesce(b.branch_name, 'Branch unavailable'),
    ob.order_date,
    ob.updated_at,
    coalesce(ob.total_pieces, 0)::integer,
    coalesce(ob.grand_total, 0)::numeric,
    ob.notes,
    count(*) over ()
  from public.order_batches ob
  left join public.customers c on c.id = ob.customer_id
  left join public.branches b on b.id = ob.branch_id
  where ob.branch_id = v_employee.branch_id
    and ob.created_by_employee_id = v_employee.id
    and ob.status = 'draft'
    and ob.cancelled_at is null
  order by ob.updated_at desc, ob.id
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.operations_manager_my_draft_orders(integer, integer) from public;
revoke all on function public.operations_manager_my_draft_orders(integer, integer) from anon;
grant execute on function public.operations_manager_my_draft_orders(integer, integer) to authenticated;

comment on function public.operations_manager_my_draft_orders(integer, integer)
is 'Returns only active Operations Manager draft batches created by the authenticated employee at their assigned branch.';

commit;
