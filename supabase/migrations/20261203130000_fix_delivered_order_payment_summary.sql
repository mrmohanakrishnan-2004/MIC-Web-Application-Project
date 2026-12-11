-- Global-search payment details must remain available after delivery.
-- The operational view excludes delivered orders; retain the existing active
-- employee/role checks and shopkeeper branch guards in the summary function.
do $$
declare definition text;
begin
 select pg_get_functiondef('public.get_service_order_payment_summary(uuid)'::regprocedure) into definition;
 if strpos(definition,'from public.operations_manager_orders_view omv')=0 then
  raise exception 'Unexpected payment summary definition';
 end if;
 definition := replace(definition,'from public.operations_manager_orders_view omv','from public.orders omv');
 definition := replace(definition,'where omv.order_id = v_order.id','where omv.id = v_order.id');
 execute definition;
end $$;
