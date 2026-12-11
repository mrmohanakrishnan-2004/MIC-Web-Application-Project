begin;

create table public.owner_finance_expenses (
 id uuid primary key default gen_random_uuid(), category text not null check(category in ('Employee Salary','Shop Rent','Electricity Bill','Other Expenses')),
 description text not null check(length(description) between 1 and 500), employee_role text,
 amount_paise bigint not null check(amount_paise between 0 and 9000000000000),
 period_start date not null, period_end date not null check(period_end>=period_start and period_end-period_start<=366),
 payment_date date, bill_reference text, allocations jsonb not null default '[]',
 idempotency_key text not null unique check(length(idempotency_key) between 1 and 200), request_payload jsonb not null,
 created_by uuid not null references public.employees(id), created_at timestamptz not null default now(),
 unique(bill_reference,period_start)
);
create table public.owner_finance_pieces (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 branch_id uuid not null references public.branches(id), work_date date not null, garment text not null default 'All Garments',
 pieces integer not null check(pieces between 0 and 1000000), rate_paise bigint not null check(rate_paise between 0 and 1000000),
 status text not null check(status in ('pending','approved','confirmed_zero')), version integer not null default 1,
 created_by uuid not null references public.employees(id), updated_by uuid not null references public.employees(id),
 approved_by uuid references public.employees(id), updated_at timestamptz not null default now(),
 unique(employee_id,branch_id,work_date,garment), check(status<>'confirmed_zero' or pieces=0)
);
create table public.owner_finance_payouts (
 id uuid primary key default gen_random_uuid(), piece_id uuid not null references public.owner_finance_pieces(id),
 amount_paise bigint not null check(amount_paise>0), payment_date date not null, reference text not null unique,
 created_by uuid not null references public.employees(id), created_at timestamptz not null default now()
);
create table public.owner_finance_coverage (
 month date not null check(month=date_trunc('month',month)::date), scope text not null,
 complete boolean not null default false, zero_confirmed boolean not null default false, note text not null,
 confirmed_by uuid not null references public.employees(id), updated_at timestamptz not null default now(), primary key(month,scope)
);
create table public.owner_finance_periods (
 month date primary key check(month=date_trunc('month',month)::date), closed boolean not null,
 snapshot jsonb, changed_by uuid not null references public.employees(id), changed_at timestamptz not null default now()
);
create table public.owner_finance_audit (
 id uuid primary key default gen_random_uuid(), actor_id uuid not null references public.employees(id),
 action text not null, record_id text, before_value jsonb, after_value jsonb, recorded_at timestamptz not null default now()
);
create index owner_finance_expenses_period_idx on public.owner_finance_expenses(period_start,period_end);
create index owner_finance_pieces_date_branch_idx on public.owner_finance_pieces(work_date,branch_id);
create index owner_finance_payouts_piece_idx on public.owner_finance_payouts(piece_id);
alter table public.owner_finance_expenses enable row level security;
alter table public.owner_finance_pieces enable row level security;
alter table public.owner_finance_payouts enable row level security;
alter table public.owner_finance_coverage enable row level security;
alter table public.owner_finance_periods enable row level security;
alter table public.owner_finance_audit enable row level security;
revoke all on public.owner_finance_expenses,public.owner_finance_pieces,public.owner_finance_payouts,public.owner_finance_coverage,public.owner_finance_periods,public.owner_finance_audit from public,anon,authenticated;

create function public.owner_finance_actor() returns uuid language plpgsql stable security definer set search_path=public,pg_temp as $$
declare actor uuid;
begin
 select id into actor from employees where auth_user_id=auth.uid() and is_active and role='owner';
 if actor is null then raise exception 'Active Owner access required' using errcode='42501'; end if;
 return actor;
end $$;

create function public.owner_finance_read(p_start date,p_end date) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 perform public.owner_finance_actor();
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>366 then raise exception 'Select a date range of at most 367 days'; end if;
 if (select count(*) from orders o join order_batches ob on ob.id=o.order_batch_id where o.cancelled_at is null and o.status not in ('draft','cancelled') and coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date)<=p_end)>20000 then
   raise exception 'The ledger exceeds the interactive report limit; a server export is required';
 end if;
 with order_base as (
   select o.id,o.order_number,o.order_batch_id,o.branch_id,b.branch_name,
    coalesce(nullif(o.final_total,0),nullif(o.total_amount,0),0) as billed,
    case when o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null then
      coalesce(o.actual_delivery_date,(o.delivered_at at time zone 'Asia/Kolkata')::date,ob.actual_delivery_date,(ob.delivered_at at time zone 'Asia/Kolkata')::date) end as fulfilled_date,
    coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date) as order_date,
    coalesce(o.total_dress_count,0) as pieces,
    (o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null) as is_fulfilled
   from orders o join order_batches ob on ob.id=o.order_batch_id join branches b on b.id=o.branch_id
   where o.cancelled_at is null and o.status not in ('draft','cancelled') and coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date)<=p_end
 ), payment_base as (
   select p.*,coalesce(p.actual_payment_date,(p.paid_at at time zone 'Asia/Kolkata')::date) as business_date
   from payments p where not p.is_voided
 ), batch_payments as (
   select order_batch_id,sum(round(amount*100))::bigint as paid_paise from payment_base where business_date<=p_end group by order_batch_id
 ), order_ledger as (
   select o.id,o.order_number,o.order_batch_id,o.branch_id,o.branch_name,round(o.billed*100)::bigint billed_paise,
    o.fulfilled_date,o.order_date,o.pieces,o.is_fulfilled,coalesce(bp.paid_paise,0) batch_paid_paise,
    round(sum(o.billed) over(partition by o.order_batch_id)*100)::bigint batch_billed_paise,
    row_number() over(partition by o.order_batch_id order by o.id) batch_position,
    coalesce((select sum(round(p.amount*100))::bigint from payment_base p where p.order_id=o.id and p.business_date<=p_end),0) direct_paid_paise,
    coalesce((select sum(round(p.amount*100))::bigint from payment_base p where p.order_batch_id=o.order_batch_id and p.order_id is null and p.business_date<=p_end),0) unallocated_paid_paise
   from order_base o left join batch_payments bp on bp.order_batch_id=o.order_batch_id
 )
 select jsonb_build_object(
  'branches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',branch_name) order by branch_name) from branches where is_active),'[]'::jsonb),
  'employees',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',employee_name,'role',role,'branch_id',branch_id,'active',is_active,'created_date',(created_at at time zone 'Asia/Kolkata')::date) order by employee_name) from employees),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(to_jsonb(o) order by o.order_date,o.id) from order_ledger o),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'batch_id',p.order_batch_id,'order_id',p.order_id,'branch_id',p.branch_id,'date',p.business_date,'amount_paise',round(p.amount*100)::bigint,'method',p.payment_method) order by p.business_date,p.id)
    from payment_base p where p.business_date between p_start and p_end),'[]'::jsonb),
  'expenses',coalesce((select jsonb_agg(to_jsonb(e)-'request_payload' order by e.period_start,e.created_at) from owner_finance_expenses e where e.period_start<=p_end and e.period_end>=p_start),'[]'::jsonb),
  'pieces',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('paid_paise',coalesce((select sum(amount_paise) from owner_finance_payouts where piece_id=r.id),0)) order by r.work_date,r.id) from owner_finance_pieces r where r.work_date between p_start and p_end),'[]'::jsonb),
  'coverage',coalesce((select jsonb_agg(to_jsonb(c)) from owner_finance_coverage c where month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date),'[]'::jsonb),
  'periods',coalesce((select jsonb_agg(jsonb_build_object('month',p.month,'closed',p.closed,'changed_at',p.changed_at)) from owner_finance_periods p where month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date),'[]'::jsonb),
  'accounting_note','Sales use fulfilled service-order final totals after discounts. GST and revenue credit notes are not itemized in the existing schema; no tax or credit amount is invented. Collections use non-voided payments by corrected payment date in India time. Outstanding is computed once per batch; branch attribution follows billed proportions and is labeled allocated. Period closes lock these finance registers and retain an audit snapshot. Order/payment corrections elsewhere can still change this live report; reopen and review the month after source corrections.'
 ) into result;
 return result;
end $$;

create function public.owner_finance_write(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 actor uuid := public.owner_finance_actor(); prior jsonb; result jsonb; existing owner_finance_expenses;
 piece owner_finance_pieces; target uuid; start_day date; end_day date; month_day date; scope_value text;
 amount bigint; n integer; item jsonb; weights integer; ref text; key_value text;
begin
 -- Serialize accounting edits, coverage changes and closes. All functions use the
 -- same lock, including idempotent bulk imports, to prevent close/write races.
 perform pg_advisory_xact_lock(61205190000);
 if jsonb_typeof(p_data)<>'object' then raise exception 'Expected an object'; end if;
 if p_action='import' then
  if jsonb_typeof(p_data->'rows')<>'array' or jsonb_array_length(p_data->'rows') not between 1 and 500 then raise exception 'Import 1–500 validated rows'; end if;
  result:='[]'::jsonb;
  for item in select value from jsonb_array_elements(p_data->'rows') loop result:=result||jsonb_build_array(public.owner_finance_write('expense',item)); end loop;
  return result;
 end if;
 if p_action='expense' then
  start_day:=(p_data->>'period_start')::date; end_day:=(p_data->>'period_end')::date;
  amount:=(p_data->>'amount_paise')::bigint; key_value:=p_data->>'idempotency_key'; ref:=nullif(trim(p_data->>'bill_reference'),'');
  if start_day is null or end_day is null or start_day>end_day or end_day-start_day>366 then raise exception 'Invalid covered period'; end if;
  if (p_data->>'amount_paise')!~'^\d+$' or amount<0 or amount>9000000000000 then raise exception 'Amount must be nonnegative integer paise'; end if;
  if key_value is null then raise exception 'Idempotency key required'; end if;
  if (p_data->>'payment_date')::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Future expense payment dates are not allowed'; end if;
  select * into existing from owner_finance_expenses where idempotency_key=key_value;
  if found then
   if existing.request_payload is distinct from p_data then raise exception 'Idempotency key was already used with different expense values' using errcode='23505'; end if;
   return jsonb_build_object('id',existing.id,'duplicate',true);
  end if;
  if ref is not null and exists(select 1 from owner_finance_expenses where bill_reference=ref and period_start=start_day) then raise exception 'Duplicate bill reference and covered period' using errcode='23505'; end if;
  if exists(select 1 from owner_finance_periods where closed and month<=end_day and (month+interval '1 month')::date>start_day) then raise exception 'Covered period is closed; reopen it before posting'; end if;
  if p_data->>'category'='Employee Salary' and coalesce(p_data->>'employee_role','') not in ('shopkeeper','delivery_person','washing_staff','ironing_staff','operations_manager','developer') then raise exception 'Choose the salary role'; end if;
  if jsonb_typeof(p_data->'allocations')<>'array' then raise exception 'Allocation list required'; end if;
  weights:=0; n:=0;
  for item in select value from jsonb_array_elements(p_data->'allocations') loop
   if not exists(select 1 from branches where id=(item->>'branch_id')::uuid and is_active) or (item->>'bps')!~'^\d+$' or (item->>'bps')::int not between 1 and 10000 then raise exception 'Invalid branch allocation'; end if;
   weights:=weights+(item->>'bps')::int; n:=n+1;
  end loop;
  if n>0 and weights<>10000 then raise exception 'Branch allocations must total 100 percent'; end if;
  if n<>(select count(distinct value->>'branch_id') from jsonb_array_elements(p_data->'allocations')) then raise exception 'Duplicate allocation branch'; end if;
  insert into owner_finance_expenses(category,description,employee_role,amount_paise,period_start,period_end,payment_date,bill_reference,allocations,idempotency_key,request_payload,created_by)
   values(p_data->>'category',trim(p_data->>'description'),p_data->>'employee_role',amount,start_day,end_day,(p_data->>'payment_date')::date,ref,p_data->'allocations',key_value,p_data,actor) returning id into target;
  update owner_finance_coverage set complete=false,updated_at=now() where month<=end_day and (month+interval '1 month')::date>start_day;
  result:=jsonb_build_object('id',target,'duplicate',false);
 elsif p_action='allocate' then
  select * into existing from owner_finance_expenses where id=(p_data->>'id')::uuid for update;
  if not found or existing.allocations is distinct from p_data->'old_allocations' then raise exception 'Expense allocation changed; refresh before editing' using errcode='40001'; end if;
  if exists(select 1 from owner_finance_periods where closed and month<=existing.period_end and (month+interval '1 month')::date>existing.period_start) then raise exception 'Covered period is closed'; end if;
  if jsonb_typeof(p_data->'allocations')<>'array' or jsonb_array_length(p_data->'allocations')=0 then raise exception 'Allocate the expense to branches'; end if;
  weights:=0;
  for item in select value from jsonb_array_elements(p_data->'allocations') loop
   if not exists(select 1 from branches where id=(item->>'branch_id')::uuid and is_active) or (item->>'bps')!~'^\d+$' or (item->>'bps')::int not between 1 and 10000 then raise exception 'Invalid allocation'; end if;
   weights:=weights+(item->>'bps')::int;
  end loop;
  if weights<>10000 or jsonb_array_length(p_data->'allocations')<>(select count(distinct value->>'branch_id') from jsonb_array_elements(p_data->'allocations')) then raise exception 'Unique branch shares must total 100 percent'; end if;
  prior:=to_jsonb(existing);
  update owner_finance_expenses set allocations=p_data->'allocations' where id=existing.id;
  update owner_finance_coverage set complete=false,updated_at=now() where month<=existing.period_end and (month+interval '1 month')::date>existing.period_start;
  target:=existing.id; result:=(select to_jsonb(e)-'request_payload' from owner_finance_expenses e where id=existing.id);
 elsif p_action='piece' then
  start_day:=(p_data->>'work_date')::date; end_day:=start_day;
  if start_day is null or start_day>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Choose a valid work date, no later than today'; end if;
  if exists(select 1 from owner_finance_periods where closed and month=date_trunc('month',start_day)::date) then raise exception 'Work month is closed'; end if;
  if not exists(select 1 from employees where id=(p_data->>'employee_id')::uuid and is_active and role='ironing_staff') then raise exception 'Choose an active ironing employee'; end if;
  if not exists(select 1 from branches where id=(p_data->>'branch_id')::uuid and is_active) then raise exception 'Choose an active work branch'; end if;
  if (p_data->>'pieces')!~'^\d+$' or (p_data->>'rate_paise')!~'^\d+$' then raise exception 'Whole pieces and integer paise required'; end if;
  if p_data->>'id' is not null then
   select * into piece from owner_finance_pieces where id=(p_data->>'id')::uuid for update;
   if not found or piece.version<>(p_data->>'version')::int then raise exception 'Entry changed; refresh before editing' using errcode='40001'; end if;
   prior:=to_jsonb(piece);
   if piece.employee_id<>(p_data->>'employee_id')::uuid or piece.branch_id<>(p_data->>'branch_id')::uuid or piece.work_date<>start_day or piece.rate_paise<>(p_data->>'rate_paise')::bigint then raise exception 'Employee, work date, branch and historical rate snapshots cannot be changed'; end if;
   if (select coalesce(sum(amount_paise),0) from owner_finance_payouts where piece_id=piece.id)>(p_data->>'pieces')::bigint*piece.rate_paise then raise exception 'Wages cannot fall below recorded payouts'; end if;
   update owner_finance_pieces set pieces=(p_data->>'pieces')::int,status=case when (p_data->>'pieces')::int=0 and coalesce((p_data->>'confirm_zero')::boolean,false) then 'confirmed_zero' else 'pending' end,approved_by=null,version=version+1,updated_by=actor,updated_at=now() where id=piece.id returning id into target;
  else
   insert into owner_finance_pieces(employee_id,branch_id,work_date,garment,pieces,rate_paise,status,created_by,updated_by)
    values((p_data->>'employee_id')::uuid,(p_data->>'branch_id')::uuid,start_day,coalesce(nullif(trim(p_data->>'garment'),''),'All Garments'),(p_data->>'pieces')::int,(p_data->>'rate_paise')::bigint,
     case when (p_data->>'pieces')::int=0 and coalesce((p_data->>'confirm_zero')::boolean,false) then 'confirmed_zero' else 'pending' end,actor,actor) returning id into target;
  end if;
  update owner_finance_coverage set complete=false,updated_at=now() where month=date_trunc('month',start_day)::date and scope=(p_data->>'branch_id');
  result:=(select to_jsonb(r) from owner_finance_pieces r where id=target);
 elsif p_action='approve' then
  if jsonb_typeof(p_data->'entries')<>'array' or jsonb_array_length(p_data->'entries') not between 1 and 500 then raise exception 'Select 1–500 entries'; end if;
  for item in select value from jsonb_array_elements(p_data->'entries') loop
   select * into piece from owner_finance_pieces where id=(item->>'id')::uuid for update;
   if not found or piece.version<>(item->>'version')::int then raise exception 'Entry changed; refresh before approval' using errcode='40001'; end if;
   if exists(select 1 from owner_finance_periods where closed and month=date_trunc('month',piece.work_date)::date) then raise exception 'Work month is closed'; end if;
   prior:=to_jsonb(piece);
   update owner_finance_pieces set status=case when pieces=0 then 'confirmed_zero' else 'approved' end,approved_by=actor,version=version+1,updated_by=actor,updated_at=now() where id=piece.id;
   insert into owner_finance_audit(actor_id,action,record_id,before_value,after_value) values(actor,'approve',piece.id::text,prior,(select to_jsonb(r) from owner_finance_pieces r where id=piece.id));
  end loop;
  return jsonb_build_object('approved',jsonb_array_length(p_data->'entries'));
 elsif p_action='payout' then
  select * into piece from owner_finance_pieces where id=(p_data->>'piece_id')::uuid for update;
  if not found or piece.status='pending' then raise exception 'Approve wages before recording payout'; end if;
  amount:=(p_data->>'amount_paise')::bigint;
  if amount is null or amount<=0 or amount+coalesce((select sum(amount_paise) from owner_finance_payouts where piece_id=piece.id),0)>piece.pieces::bigint*piece.rate_paise then raise exception 'Payout exceeds approved unpaid wages'; end if;
  if (p_data->>'payment_date')::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Future payout date is not allowed'; end if;
  insert into owner_finance_payouts(piece_id,amount_paise,payment_date,reference,created_by) values(piece.id,amount,(p_data->>'payment_date')::date,trim(p_data->>'reference'),actor) returning id into target;
  result:=jsonb_build_object('id',target);
 elsif p_action in ('coverage','close','reopen') then
  month_day:=(p_data->>'month')::date;
  if month_day is null or month_day<>date_trunc('month',month_day)::date then raise exception 'Choose a calendar month'; end if;
  if length(trim(coalesce(p_data->>'note','')))<5 then raise exception 'A reason or coverage attestation is required'; end if;
  if p_action='coverage' then
   scope_value:=p_data->>'scope';
   if scope_value<>'shared' and not exists(select 1 from branches where is_active and id::text=scope_value) then raise exception 'Invalid coverage branch'; end if;
   if exists(select 1 from owner_finance_periods where month=month_day and closed) then raise exception 'Month is closed'; end if;
   if exists(select 1 from owner_finance_pieces where date_trunc('month',work_date)::date=month_day and status='pending' and (scope_value='shared' or branch_id::text=scope_value)) then raise exception 'Approve pending wages before confirming coverage'; end if;
   if exists(select 1 from owner_finance_expenses where period_start<(month_day+interval '1 month')::date and period_end>=month_day and allocations='[]'::jsonb) then raise exception 'Resolve pending expense allocations before confirming coverage'; end if;
   if scope_value<>'shared' and exists(
     select 1 from employees e cross join generate_series(month_day::timestamp,
       least((month_day+interval '1 month')::date-1,(now() at time zone 'Asia/Kolkata')::date)::timestamp,interval '1 day') work_day
     where e.is_active and e.role='ironing_staff' and e.branch_id::text=scope_value
       and work_day::date >= (e.created_at at time zone 'Asia/Kolkata')::date
       and not exists(select 1 from owner_finance_pieces p where p.employee_id=e.id and p.work_date=work_day::date)
   ) then raise exception 'Record work or confirmed zero-piece entries for each active ironing employee day before confirming monthly coverage'; end if;
   if not exists(select 1 from owner_finance_expenses e where e.period_start<(month_day+interval '1 month')::date and e.period_end>=month_day and
      (scope_value='shared' and jsonb_array_length(e.allocations)<>1 or exists(select 1 from jsonb_array_elements(e.allocations) a where a->>'branch_id'=scope_value)))
      and not exists(select 1 from owner_finance_pieces where date_trunc('month',work_date)::date=month_day and branch_id::text=scope_value and status<>'pending')
      and not coalesce((p_data->>'zero_confirmed')::boolean,false) then raise exception 'Explicitly confirm zero expense when no costs are recorded'; end if;
   insert into owner_finance_coverage(month,scope,complete,zero_confirmed,note,confirmed_by) values(month_day,scope_value,true,coalesce((p_data->>'zero_confirmed')::boolean,false),p_data->>'note',actor)
    on conflict(month,scope) do update set complete=true,zero_confirmed=excluded.zero_confirmed,note=excluded.note,confirmed_by=actor,updated_at=now();
   result:=jsonb_build_object('month',month_day,'scope',scope_value,'complete',true);
  else
   if p_action='close' then
    if (month_day+interval '1 month')::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Close a completed calendar month; current MTD remains provisional'; end if;
    if exists(select 1 from (select id::text scope from branches where is_active union all select 'shared') required
      where not exists(select 1 from owner_finance_coverage c where c.month=month_day and c.scope=required.scope and c.complete)) then raise exception 'Confirm coverage for all active branches and shared overhead first'; end if;
    if exists(select 1 from owner_finance_pieces where work_date>=month_day and work_date<(month_day+interval '1 month')::date and status='pending') then raise exception 'Unapproved wages prevent closing'; end if;
    if exists(select 1 from employees e cross join generate_series(month_day::timestamp,(month_day+interval '1 month'-interval '1 day')::timestamp,interval '1 day') work_day
       where e.is_active and e.role='ironing_staff' and work_day::date >= (e.created_at at time zone 'Asia/Kolkata')::date
       and not exists(select 1 from owner_finance_pieces p where p.employee_id=e.id and p.work_date=work_day::date)) then raise exception 'Missing work or confirmed zero-piece days prevent closing'; end if;
    if exists(select 1 from orders o join order_batches ob on ob.id=o.order_batch_id where o.cancelled_at is null and o.status<>'cancelled'
       and (o.status in ('delivered','completed') or o.current_stage in ('delivered','completed') or o.delivered_at is not null)
       and coalesce(ob.order_date,(o.created_at at time zone 'Asia/Kolkata')::date)<(month_day+interval '1 month')::date
       and coalesce(o.actual_delivery_date,o.delivered_at::date,ob.actual_delivery_date,ob.delivered_at::date) is null) then raise exception 'Unavailable fulfilled-order delivery dates prevent closing'; end if;
   end if;
   select to_jsonb(p) into prior from owner_finance_periods p where month=month_day;
   insert into owner_finance_periods(month,closed,snapshot,changed_by) values(month_day,p_action='close',case when p_action='close' then public.owner_finance_read(month_day,(month_day+interval '1 month')::date-1) end,actor)
    on conflict(month) do update set closed=excluded.closed,snapshot=case when excluded.closed then excluded.snapshot else owner_finance_periods.snapshot end,changed_by=actor,changed_at=now();
   if p_action='reopen' then update owner_finance_coverage set complete=false,updated_at=now() where month=month_day; end if;
   result:=jsonb_build_object('month',month_day,'closed',p_action='close','note',p_data->>'note');
  end if;
 else raise exception 'Unsupported finance action';
 end if;
 insert into owner_finance_audit(actor_id,action,record_id,before_value,after_value) values(actor,p_action,coalesce(target::text,month_day::text),prior,result);
 return result;
end $$;
revoke all on function public.owner_finance_actor(),public.owner_finance_read(date,date),public.owner_finance_write(text,jsonb) from public,anon;
grant execute on function public.owner_finance_actor(),public.owner_finance_read(date,date),public.owner_finance_write(text,jsonb) to authenticated;
commit;
