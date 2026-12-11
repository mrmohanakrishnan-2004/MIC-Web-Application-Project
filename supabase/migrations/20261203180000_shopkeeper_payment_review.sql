begin;
do $migration$
declare
  target regprocedure;
  definition text;
begin
  foreach target in array array['public.get_order_batch_payment_summary(uuid)'::regprocedure,
                                'public.get_service_order_payment_summary(uuid)'::regprocedure] loop
    definition := pg_get_functiondef(target);
    if strpos(definition, '''verifier_name'', ph.verifier_name') > 0 then continue; end if;
    if strpos(definition, 'p.paid_at,') = 0 or strpos(definition, '''paid_at'', ph.paid_at,') = 0 then
      raise exception 'Unexpected payment history definition for %', target;
    end if;
    definition := replace(definition, 'p.paid_at,', 'p.actual_payment_date, p.verified_at,
      (select employee_name from public.employees where id = p.verified_by) as verifier_name, p.paid_at,');
    execute replace(definition, '''paid_at'', ph.paid_at,', '''paid_at'', ph.paid_at,
            ''actual_payment_date'', ph.actual_payment_date, ''verified_at'', ph.verified_at, ''verifier_name'', ph.verifier_name,');
  end loop;
end;
$migration$;
commit;
