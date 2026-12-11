begin;

set local lock_timeout = '5s';
lock table public.garment_items, public.service_prices in share row exclusive mode;

create temporary table approved_catalog (
    category text not null,
    garment_name text not null,
    service_code text not null,
    price numeric(10, 2) not null,
    primary key (category, garment_name, service_code)
) on commit drop;

insert into approved_catalog values
    ('household', 'BIG SHIRT', 'IRON', 15),
    ('kids', 'BHARADA NATYA DRESS', 'LAUNDRY_IRON', 200),
    ('kids', 'BHARATHA NATYA DRESS', 'LAUNDRY_IRON', 200),
    ('men', 'BANIYAN', 'LAUNDRY_IRON', 30),
    ('men', 'BIG PANT', 'IRON', 15),
    ('men', 'BIG SHIRT', 'IRON', 15),
    ('men', 'BLEACH SHIRT', 'LAUNDRY_IRON', 50),
    ('men', 'BLEACH VESTI', 'LAUNDRY_IRON', 80),
    ('men', 'DYEING PANT', 'LAUNDRY_IRON', 400),
    ('men', 'DYEING SHIRT', 'LAUNDRY_IRON', 400),
    ('men', 'NEW PANT', 'IRON', 20),
    ('men', 'NEW SHIRT', 'IRON', 20),
    ('men', 'SOCKS', 'LAUNDRY_IRON', 30),
    ('men', 'STARCH PANT', 'IRON', 30),
    ('men', 'STARCH PANT', 'LAUNDRY_IRON', 80),
    ('men', 'STARCH SHIRT', 'IRON', 30),
    ('men', 'STARCH SHIRT', 'LAUNDRY_IRON', 80),
    ('men', 'STARCH VESTI', 'IRON', 50),
    ('men', 'STARCH VESTI', 'LAUNDRY_IRON', 100),
    ('women', 'PRE-PLEATING', 'IRON', 350),
    ('women', 'SAREE ROLL POLISH', 'DRY_CLEAN', 80),
    ('women', 'SAREE ROLL POLISH', 'IRON', 100),
    ('women', 'SAREE STARCH', 'DRY_CLEAN', 80),
    ('women', 'SAREE STARCH', 'IRON', 60),
    ('women', 'SAREE STARCH', 'LAUNDRY_IRON', 200);

do $$
declare
    entry record;
    garment_id uuid;
    service_id_for_entry uuid;
    garment_matches integer;
    garment_active boolean;
begin
    if (select count(*) from public.branches where branch_code in ('CM1', 'CM2', 'TN') and is_active) <> 3 then
        raise exception 'The three approved branches must be active';
    end if;

    for entry in select * from approved_catalog order by category, garment_name, service_code loop
        select count(*), (array_agg(id))[1], bool_and(is_active)
        into garment_matches, garment_id, garment_active
        from public.garment_items
        where category = entry.category
          and regexp_replace(upper(item_name), '[^A-Z0-9]', '', 'g') =
              regexp_replace(upper(entry.garment_name), '[^A-Z0-9]', '', 'g');

        if garment_matches > 1 or (garment_matches = 1 and not garment_active) then
            raise exception 'Ambiguous or inactive catalog item: % / %', entry.category, entry.garment_name;
        end if;

        if garment_matches = 0 then
            insert into public.garment_items (item_code, item_name, category)
            values (
                'CATALOG_' || upper(entry.category) || '_' || regexp_replace(upper(entry.garment_name), '[^A-Z0-9]+', '_', 'g'),
                entry.garment_name,
                entry.category
            )
            returning id into garment_id;
        end if;

        select id into strict service_id_for_entry
        from public.services
        where service_code = entry.service_code and is_active;

        -- The two dyeing changes apply only to Wash & Iron. Preserve other prices.
        if entry.category = 'men' and entry.service_code = 'LAUNDRY_IRON'
           and entry.garment_name in ('DYEING PANT', 'DYEING SHIRT') then
            if exists (
                select 1
                from public.service_prices p
                join public.branches b on b.id = p.branch_id
                where b.branch_code in ('CM1', 'CM2', 'TN')
                  and p.garment_item_id = garment_id and p.service_id = service_id_for_entry
                  and (not p.is_active or p.price not in (250, 400))
            ) then
                raise exception 'Unexpected Wash & Iron price or status for %', entry.garment_name;
            end if;

            update public.service_prices p
            set price = entry.price, updated_at = now()
            from public.branches b
            where b.id = p.branch_id and b.branch_code in ('CM1', 'CM2', 'TN')
              and p.garment_item_id = garment_id and p.service_id = service_id_for_entry
              and p.is_active and p.price = 250;
        end if;

        insert into public.service_prices (branch_id, garment_item_id, service_id, price)
        select b.id, garment_id, service_id_for_entry, entry.price
        from public.branches b
        where b.branch_code in ('CM1', 'CM2', 'TN') and b.is_active
        on conflict (branch_id, garment_item_id, service_id) do nothing;

        if (
            select count(*)
            from public.service_prices p
            join public.branches b on b.id = p.branch_id
            where b.branch_code in ('CM1', 'CM2', 'TN')
              and p.garment_item_id = garment_id and p.service_id = service_id_for_entry
              and p.is_active
        ) <> 3 then
            raise exception 'Missing active catalog price for % / %', entry.garment_name, entry.service_code;
        end if;
    end loop;
end $$;

commit;
