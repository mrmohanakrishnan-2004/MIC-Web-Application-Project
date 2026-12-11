begin;

-- Extend the existing pricing RPCs in place so their signatures and grants stay intact.
do $migration$
declare
  add_rpc regprocedure := 'public.add_order_item(uuid,uuid,uuid,text,integer,numeric,integer,text,text)'::regprocedure;
  update_rpc regprocedure := 'public.update_order_item(uuid,integer,uuid,uuid,text,text,integer,boolean,numeric,boolean,text)'::regprocedure;
  source text;
  old_add constant text := 'v_has_manual_override := not v_is_spot_remove';
  new_add constant text := 'v_has_manual_override := not v_is_custom and not v_is_spot_remove';
  update_guard constant text := 'elsif p_final_unit_price is not null([[:space:]]+and round\(p_final_unit_price::numeric, 2\) <> v_system_unit_price then)';
  new_update constant text := 'elsif not v_is_custom and p_final_unit_price is not null';
begin
  source := pg_get_functiondef(add_rpc);
  if strpos(source, new_add) = 0 then
    if strpos(source, old_add) = 0 then
      raise exception 'Unexpected add_order_item pricing function';
    end if;
    -- For custom items the supplied rate is the base rate.
    execute replace(source, old_add, new_add);
  end if;

  source := pg_get_functiondef(update_rpc);
  if strpos(source, new_update) = 0 then
    if source !~ update_guard then
      raise exception 'Unexpected update_order_item pricing function';
    end if;
    -- The supplied edited custom rate is also a base rate.
    execute regexp_replace(source, update_guard, new_update || E'\\1');
  end if;
end
$migration$;

commit;
