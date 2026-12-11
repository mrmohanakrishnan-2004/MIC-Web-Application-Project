-- Run after the project's base seed. It safely adds the fixed workflow stages.
insert into public.operation_stages(name,code,display_order,expected_duration_minutes) values
('Received','received',1,60),('Sorting','sorting',2,90),('Tagging','tagging',3,60),('Washing','washing',4,240),('Drying','drying',5,180),('Ironing','ironing',6,180),('Quality Check','quality_check',7,60),('Packing','packing',8,60),('Ready for Delivery','ready',9,120),('Out for Delivery','out_for_delivery',10,240)
on conflict (code) do update set name=excluded.name,display_order=excluded.display_order,expected_duration_minutes=excluded.expected_duration_minutes;

do $$
declare b uuid; c1 uuid; c2 uuid; e1 uuid; e2 uuid; e3 uuid; o1 uuid; o2 uuid; sorting uuid; washing uuid;
begin
  insert into public.branches(branch_code,branch_name,is_main_branch) values ('DEMO-OPS','Operations Demo Branch',true) on conflict(branch_code) do update set branch_name=excluded.branch_name returning id into b;
  insert into public.customers(customer_name,mobile,preferred_branch_id) select 'Asha Menon','9000000001',b where not exists(select 1 from public.customers where mobile='9000000001');
  insert into public.customers(customer_name,mobile,preferred_branch_id) select 'Rahul Nair','9000000002',b where not exists(select 1 from public.customers where mobile='9000000002');
  select id into c1 from public.customers where mobile='9000000001' order by created_at limit 1;
  select id into c2 from public.customers where mobile='9000000002' order by created_at limit 1;
  insert into public.employees(employee_code,employee_name,username,role,branch_id,is_active) values ('OPS001','Priya Operations','demo.ops.manager','operations_manager',b,true) on conflict(employee_code) do update set branch_id=excluded.branch_id returning id into e1;
  insert into public.employees(employee_code,employee_name,username,role,branch_id,is_active) values ('WASH001','Kiran Washer','demo.washer','washing_staff',b,true) on conflict(employee_code) do update set branch_id=excluded.branch_id returning id into e2;
  insert into public.employees(employee_code,employee_name,username,role,branch_id,is_active) values ('IRON001','Sana Ironer','demo.ironer','ironing_staff',b,true) on conflict(employee_code) do update set branch_id=excluded.branch_id returning id into e3;
  select id into sorting from public.operation_stages where code='sorting'; select id into washing from public.operation_stages where code='washing';
  insert into public.staff_stage_skills(staff_id,stage_id,is_primary_skill) values (e1,sorting,true),(e2,washing,true),(e3,(select id from public.operation_stages where code='ironing'),true) on conflict(staff_id,stage_id) do nothing;
  insert into public.staff_shift_status(staff_id,branch_id,shift_date,shift_name,availability_status,capacity_orders) values (e1,b,current_date,'Morning','available',8),(e2,b,current_date,'Morning','busy',5),(e3,b,current_date,'Morning','overloaded',3) on conflict(staff_id,shift_date) do update set availability_status=excluded.availability_status;
  insert into public.orders(order_number,branch_id,customer_id,total_dress_count,subtotal,total_amount,balance_amount,current_stage,status,expected_delivery_at) values ('OPS-DEMO-1001',b,c1,12,720,720,720,'washing','active',now()-interval '2 hours') on conflict(order_number) do update set expected_delivery_at=excluded.expected_delivery_at returning id into o1;
  insert into public.orders(order_number,branch_id,customer_id,total_dress_count,subtotal,total_amount,balance_amount,current_stage,status,expected_delivery_at) values ('OPS-DEMO-1002',b,c2,6,360,360,360,'received','active',now()+interval '5 hours') on conflict(order_number) do update set expected_delivery_at=excluded.expected_delivery_at returning id into o2;
  insert into public.order_stage_history(order_id,stage_id,started_at,assigned_staff_id,garment_count) select o1,washing,now()-interval '5 hours',e2,12 where not exists(select 1 from public.order_stage_history where order_id=o1 and completed_at is null);
  insert into public.order_stage_history(order_id,stage_id,started_at,assigned_staff_id,garment_count) select o2,sorting,now()-interval '30 minutes',e1,6 where not exists(select 1 from public.order_stage_history where order_id=o2 and completed_at is null);
  insert into public.staff_assignments(order_id,stage_id,staff_id) values(o1,washing,e2),(o2,sorting,e1) on conflict do nothing;
  insert into public.garment_alerts(order_id,alert_type,expected_count,actual_count,mismatch_quantity,stage_id,reported_by,severity,status,description)
  select o1,'count_mismatch',12,11,1,washing,e1,'high','open','One garment requires count verification'
  where not exists(select 1 from public.garment_alerts where order_id=o1 and alert_type='count_mismatch' and description='One garment requires count verification');
  insert into public.garment_alerts(order_id,alert_type,mismatch_quantity,stage_id,reported_by,severity,status,description)
  select o2,'missing_garment',1,sorting,e1,'critical','open','Tag has been reported missing'
  where not exists(select 1 from public.garment_alerts where order_id=o2 and alert_type='missing_garment' and description='Tag has been reported missing');
  insert into public.sorting_tagging_queue(order_id,current_task,queue_position,assigned_staff_id,priority) values(o2,'sorting',1,e1,'urgent') on conflict(order_id) do nothing;
  insert into public.order_handovers(order_id,stage_id,from_staff_id,to_staff_id,garment_count,expected_garment_count,mismatch_quantity,notes,recorded_by)
  select o1,washing,e1,e2,11,12,1,'Count mismatch identified during handover',e1
  where not exists(select 1 from public.order_handovers where order_id=o1 and notes='Count mismatch identified during handover');
end $$;
