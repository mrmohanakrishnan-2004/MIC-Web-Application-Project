-- Protect provenance-marked Fabklean historical order batches from operational
-- mutation by Shopkeeper and Operations Manager roles.
--
-- This migration intentionally uses only public.order_import_provenance as the
-- historical discriminator. It does not rely on creator, item count, timestamp,
-- source type, order number, payment marker, or other inferred heuristics.

do $$
declare
  v_required_table text;
begin
  foreach v_required_table in array array[
    'order_import_provenance',
    'order_batches',
    'orders',
    'order_items',
    'payments',
    'order_stage_history',
    'staff_assignments',
    'staff_reassignment_audit',
    'order_handovers',
    'order_bag_tags',
    'garment_piece_tags'
  ] loop
    if to_regclass(format('public.%I', v_required_table)) is null then
      raise exception 'required table for Fabklean historical protection is missing: public.%', v_required_table
        using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

create or replace function public.is_protected_fabklean_historical_batch(
  p_order_batch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1
    from public.order_import_provenance p
    where p.order_batch_id = p_order_batch_id
      and p.source_system = 'fabklean'
      and p.import_batch = 'fabklean-history-20260908'
  );
$$;

revoke all on function public.is_protected_fabklean_historical_batch(uuid) from public;
revoke all on function public.is_protected_fabklean_historical_batch(uuid) from anon;
revoke all on function public.is_protected_fabklean_historical_batch(uuid) from authenticated;

create or replace function public.reject_shopkeeper_om_fabklean_historical_mutation(
  p_order_batch_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_employee_role text;
  v_is_protected_batch boolean;
begin
  if p_order_batch_id is null then
    return;
  end if;

  if auth.uid() is null then
    return;
  end if;

  v_is_protected_batch := public.is_protected_fabklean_historical_batch(p_order_batch_id);
  if not v_is_protected_batch then
    return;
  end if;

  select e.role
  into v_employee_role
  from public.employees e
  where e.auth_user_id = auth.uid()
    and e.is_active = true
  limit 1;

  if not found then
    raise exception 'Active employee context required for historical order mutation'
      using errcode = '42501';
  end if;

  if v_employee_role in ('shopkeeper', 'operations_manager') then
    raise exception 'Fabklean historical orders are read-only'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.reject_shopkeeper_om_fabklean_historical_mutation(uuid) from public;
revoke all on function public.reject_shopkeeper_om_fabklean_historical_mutation(uuid) from anon;
revoke all on function public.reject_shopkeeper_om_fabklean_historical_mutation(uuid) from authenticated;

create or replace function public.guard_fabklean_historical_order_batch_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  perform public.reject_shopkeeper_om_fabklean_historical_mutation(
    case when tg_op = 'DELETE' then old.id else new.id end
  );

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_order_batch_write() from public;
revoke all on function public.guard_fabklean_historical_order_batch_write() from anon;
revoke all on function public.guard_fabklean_historical_order_batch_write() from authenticated;

create or replace function public.guard_fabklean_historical_order_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if tg_op = 'DELETE' then
    perform public.reject_shopkeeper_om_fabklean_historical_mutation(old.order_batch_id);
    return old;
  end if;

  perform public.reject_shopkeeper_om_fabklean_historical_mutation(new.order_batch_id);
  if tg_op = 'UPDATE' and old.order_batch_id is distinct from new.order_batch_id then
    perform public.reject_shopkeeper_om_fabklean_historical_mutation(old.order_batch_id);
  end if;
  return new;
end;
$$;

revoke all on function public.guard_fabklean_historical_order_write() from public;
revoke all on function public.guard_fabklean_historical_order_write() from anon;
revoke all on function public.guard_fabklean_historical_order_write() from authenticated;

create or replace function public.guard_fabklean_historical_order_item_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_new_batch_id uuid;
  v_old_batch_id uuid;
begin
  if tg_op <> 'DELETE' then
    select o.order_batch_id
    into v_new_batch_id
    from public.orders o
    where o.id = new.order_id;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_new_batch_id);
  end if;

  if tg_op <> 'INSERT' then
    select o.order_batch_id
    into v_old_batch_id
    from public.orders o
    where o.id = old.order_id;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_old_batch_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_order_item_write() from public;
revoke all on function public.guard_fabklean_historical_order_item_write() from anon;
revoke all on function public.guard_fabklean_historical_order_item_write() from authenticated;

create or replace function public.guard_fabklean_historical_payment_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if tg_op <> 'DELETE' then
    perform public.reject_shopkeeper_om_fabklean_historical_mutation(new.order_batch_id);
  end if;

  if tg_op <> 'INSERT' then
    perform public.reject_shopkeeper_om_fabklean_historical_mutation(old.order_batch_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_payment_write() from public;
revoke all on function public.guard_fabklean_historical_payment_write() from anon;
revoke all on function public.guard_fabklean_historical_payment_write() from authenticated;

create or replace function public.guard_fabklean_historical_order_related_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_new_batch_id uuid;
  v_old_batch_id uuid;
begin
  if tg_op <> 'DELETE' then
    select o.order_batch_id
    into v_new_batch_id
    from public.orders o
    where o.id = new.order_id;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_new_batch_id);
  end if;

  if tg_op <> 'INSERT' then
    select o.order_batch_id
    into v_old_batch_id
    from public.orders o
    where o.id = old.order_id;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_old_batch_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_order_related_write() from public;
revoke all on function public.guard_fabklean_historical_order_related_write() from anon;
revoke all on function public.guard_fabklean_historical_order_related_write() from authenticated;

create or replace function public.guard_fabklean_historical_handover_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_new_batch_id uuid;
  v_old_batch_id uuid;
  v_new_order_id uuid;
  v_old_order_id uuid;
begin
  if tg_op <> 'DELETE' then
    v_new_batch_id := nullif(to_jsonb(new)->>'order_batch_id', '')::uuid;
    v_new_order_id := nullif(to_jsonb(new)->>'order_id', '')::uuid;
    if v_new_batch_id is null and v_new_order_id is not null then
      select o.order_batch_id
      into v_new_batch_id
      from public.orders o
      where o.id = v_new_order_id;
    end if;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_new_batch_id);
  end if;

  if tg_op <> 'INSERT' then
    v_old_batch_id := nullif(to_jsonb(old)->>'order_batch_id', '')::uuid;
    v_old_order_id := nullif(to_jsonb(old)->>'order_id', '')::uuid;
    if v_old_batch_id is null and v_old_order_id is not null then
      select o.order_batch_id
      into v_old_batch_id
      from public.orders o
      where o.id = v_old_order_id;
    end if;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_old_batch_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_handover_write() from public;
revoke all on function public.guard_fabklean_historical_handover_write() from anon;
revoke all on function public.guard_fabklean_historical_handover_write() from authenticated;

create or replace function public.guard_fabklean_historical_batch_tag_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if tg_op <> 'DELETE' then
    perform public.reject_shopkeeper_om_fabklean_historical_mutation(new.order_batch_id);
  end if;

  if tg_op <> 'INSERT' then
    perform public.reject_shopkeeper_om_fabklean_historical_mutation(old.order_batch_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_batch_tag_write() from public;
revoke all on function public.guard_fabklean_historical_batch_tag_write() from anon;
revoke all on function public.guard_fabklean_historical_batch_tag_write() from authenticated;

create or replace function public.guard_fabklean_historical_garment_piece_tag_write()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_new_batch_id uuid;
  v_old_batch_id uuid;
  v_new_order_id uuid;
  v_old_order_id uuid;
  v_new_item_id uuid;
  v_old_item_id uuid;
begin
  if tg_op <> 'DELETE' then
    v_new_batch_id := nullif(to_jsonb(new)->>'order_batch_id', '')::uuid;
    v_new_order_id := nullif(to_jsonb(new)->>'order_id', '')::uuid;
    v_new_item_id := nullif(to_jsonb(new)->>'order_item_id', '')::uuid;

    if v_new_batch_id is not null then
      null;
    elsif v_new_order_id is not null then
      select o.order_batch_id
      into v_new_batch_id
      from public.orders o
      where o.id = v_new_order_id;
    elsif v_new_item_id is not null then
      select o.order_batch_id
      into v_new_batch_id
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = v_new_item_id;
    end if;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_new_batch_id);
  end if;

  if tg_op <> 'INSERT' then
    v_old_batch_id := nullif(to_jsonb(old)->>'order_batch_id', '')::uuid;
    v_old_order_id := nullif(to_jsonb(old)->>'order_id', '')::uuid;
    v_old_item_id := nullif(to_jsonb(old)->>'order_item_id', '')::uuid;

    if v_old_batch_id is not null then
      null;
    elsif v_old_order_id is not null then
      select o.order_batch_id
      into v_old_batch_id
      from public.orders o
      where o.id = v_old_order_id;
    elsif v_old_item_id is not null then
      select o.order_batch_id
      into v_old_batch_id
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = v_old_item_id;
    end if;

    perform public.reject_shopkeeper_om_fabklean_historical_mutation(v_old_batch_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_fabklean_historical_garment_piece_tag_write() from public;
revoke all on function public.guard_fabklean_historical_garment_piece_tag_write() from anon;
revoke all on function public.guard_fabklean_historical_garment_piece_tag_write() from authenticated;

drop trigger if exists protect_fabklean_historical_order_batches on public.order_batches;
create trigger protect_fabklean_historical_order_batches
before insert or update or delete on public.order_batches
for each row execute function public.guard_fabklean_historical_order_batch_write();

drop trigger if exists protect_fabklean_historical_orders on public.orders;
create trigger protect_fabklean_historical_orders
before insert or update or delete on public.orders
for each row execute function public.guard_fabklean_historical_order_write();

drop trigger if exists protect_fabklean_historical_order_items on public.order_items;
create trigger protect_fabklean_historical_order_items
before insert or update or delete on public.order_items
for each row execute function public.guard_fabklean_historical_order_item_write();

drop trigger if exists protect_fabklean_historical_payments on public.payments;
create trigger protect_fabklean_historical_payments
before insert or update or delete on public.payments
for each row execute function public.guard_fabklean_historical_payment_write();

drop trigger if exists protect_fabklean_historical_order_stage_history on public.order_stage_history;
create trigger protect_fabklean_historical_order_stage_history
before insert or update or delete on public.order_stage_history
for each row execute function public.guard_fabklean_historical_order_related_write();

drop trigger if exists protect_fabklean_historical_staff_assignments on public.staff_assignments;
create trigger protect_fabklean_historical_staff_assignments
before insert or update or delete on public.staff_assignments
for each row execute function public.guard_fabklean_historical_order_related_write();

drop trigger if exists protect_fabklean_historical_staff_reassignment_audit on public.staff_reassignment_audit;
create trigger protect_fabklean_historical_staff_reassignment_audit
before insert or update or delete on public.staff_reassignment_audit
for each row execute function public.guard_fabklean_historical_order_related_write();

drop trigger if exists protect_fabklean_historical_order_handovers on public.order_handovers;
create trigger protect_fabklean_historical_order_handovers
before insert or update or delete on public.order_handovers
for each row execute function public.guard_fabklean_historical_handover_write();

drop trigger if exists protect_fabklean_historical_order_bag_tags on public.order_bag_tags;
create trigger protect_fabklean_historical_order_bag_tags
before insert or update or delete on public.order_bag_tags
for each row execute function public.guard_fabklean_historical_batch_tag_write();

drop trigger if exists protect_fabklean_historical_garment_piece_tags on public.garment_piece_tags;
create trigger protect_fabklean_historical_garment_piece_tags
before insert or update or delete on public.garment_piece_tags
for each row execute function public.guard_fabklean_historical_garment_piece_tag_write();
