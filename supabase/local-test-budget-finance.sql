-- Disposable local Supabase/Postgres fixture; run after migrations 001-020.
-- All created rows and temporary budget edits are rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); pm_user uuid:=gen_random_uuid(); outsider_user uuid:=gen_random_uuid();
  admin_member uuid; pm_member uuid; outsider_member uuid; project_id uuid; conflict_project_id uuid;
  supplier_id uuid:=gen_random_uuid();
  proposal_key uuid:=gen_random_uuid(); conflict_key uuid:=gen_random_uuid(); decision_key uuid:=gen_random_uuid(); conflict_decision_key uuid:=gen_random_uuid();
  active_commitment uuid:=gen_random_uuid(); reversed_commitment uuid:=gen_random_uuid(); active_expense uuid:=gen_random_uuid(); reversed_expense uuid:=gen_random_uuid();
  active_payment uuid:=gen_random_uuid(); reversed_payment uuid:=gen_random_uuid(); invoice_expense uuid:=gen_random_uuid(); invoice_id uuid:=gen_random_uuid();
  artisan_id uuid:=gen_random_uuid(); work_id uuid:=gen_random_uuid(); wage_payment uuid:=gen_random_uuid(); wage_advance uuid:=gen_random_uuid();
begin
 select id into org from public.organizations where slug='urban-code';
 if org is null then raise exception 'Expected local urban-code bootstrap organization'; end if;
 insert into auth.users(id,email,email_confirmed_at) values
  (admin_user,'budget-admin@example.invalid',now()),(pm_user,'budget-pm@example.invalid',now()),(outsider_user,'budget-unassigned@example.invalid',now());
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,admin_user,'super_admin','active') returning id into admin_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,pm_user,'project_manager','active') returning id into pm_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,outsider_user,'project_manager','active') returning id into outsider_member;
 perform set_config('request.jwt.claim.sub',admin_user::text,true);
 insert into public.projects(organization_id,title,category,location,year,created_by,project_type,budget_ngn)
   values(org,'Budget Arithmetic Fixture','Commercial','Local fixture',2026,admin_member,'urban_code_development',5000) returning id into project_id;
 insert into public.projects(organization_id,title,category,location,year,created_by,project_type,budget_ngn)
   values(org,'Budget Conflict Fixture','Commercial','Local fixture',2026,admin_member,'urban_code_development',200) returning id into conflict_project_id;
 insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
   (project_id,pm_member,org,'employee',admin_member),(conflict_project_id,pm_member,org,'employee',admin_member);
 insert into public.procurement_suppliers(id,organization_id,name,created_by,idempotency_key)
   values(supplier_id,org,'Budget Fixture Supplier',admin_member,gen_random_uuid());
 if (select original_budget_ngn from public.projects where id=project_id)<>5000 then raise exception 'Initial budget snapshot was not set'; end if;

 -- Net commitments=2000, net expenses=4000, net payments=1200 after full reversals.
 insert into public.project_financial_entries(id,organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,payment_method,idempotency_key,created_by)
 values(active_commitment,org,project_id,'commitment','materials',2000,current_date,'Active commitment',null,gen_random_uuid(),admin_member),
       (reversed_commitment,org,project_id,'commitment','materials',700,current_date,'Reversed commitment',null,gen_random_uuid(),admin_member),
       (active_expense,org,project_id,'expense','materials',3000,current_date,'Active materials expense',null,gen_random_uuid(),admin_member),
       (reversed_expense,org,project_id,'expense','transportation',1000,current_date,'Reversed transport expense',null,gen_random_uuid(),admin_member),
       (active_payment,org,project_id,'payment','materials',1200,current_date,'Active finance payment','Bank transfer',gen_random_uuid(),admin_member);
 insert into public.project_financial_entries(id,organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,payment_method,reverses_entry_id,idempotency_key,created_by)
 values(gen_random_uuid(),org,project_id,'reversal','materials',700,current_date,'Commitment reversal',null,reversed_commitment,gen_random_uuid(),admin_member),
       (gen_random_uuid(),org,project_id,'reversal','transportation',1000,current_date,'Expense reversal',null,reversed_expense,gen_random_uuid(),admin_member),
       (reversed_payment,org,project_id,'payment','materials',300,current_date,'Reversed payment','Bank transfer',null,gen_random_uuid(),admin_member);
 insert into public.project_financial_entries(id,organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,reverses_entry_id,idempotency_key,created_by)
   values(gen_random_uuid(),org,project_id,'reversal','materials',300,current_date,'Payment reversal',reversed_payment,gen_random_uuid(),admin_member);

 -- One approved invoice contributes 750 unpaid NGN and its linked expense to totals.
 insert into public.project_financial_entries(id,organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,counterparty,idempotency_key,created_by)
   values(invoice_expense,org,project_id,'expense','professional_fees',1000,current_date,'Approved invoice ledger','Test supplier',gen_random_uuid(),admin_member);
 insert into public.supplier_invoices(id,organization_id,project_id,supplier_id,invoice_number,issued_on,category,amount_ngn,description,evidence_path,status,paid_amount_ngn,created_by,finance_entry_id,decision_key,decision_by,decided_at)
   values(invoice_id,org,project_id,supplier_id,'BUDGET-INV-1',current_date,'professional_fees',1000,'Approved invoice fixture','fixture/path.pdf','approved',250,admin_member,invoice_expense,gen_random_uuid(),admin_member,now());
 insert into public.project_artisans(id,organization_id,project_id,full_name,trade,pay_basis,rate_ngn,created_by)
   values(artisan_id,org,project_id,'Budget Fixture Worker','Mason','daily',500,admin_member);
 insert into public.artisan_work_entries(id,organization_id,project_id,artisan_id,work_date,description,units,rate_ngn,status,recorded_by,verified_by,verified_at,idempotency_key)
   values(work_id,org,project_id,artisan_id,current_date,'Verified work fixture',3,500,'verified',admin_member,admin_member,now(),gen_random_uuid());
 insert into public.artisan_cash_entries(id,organization_id,project_id,artisan_id,cash_kind,amount_ngn,paid_on,method,idempotency_key,recorded_by)
   values(wage_payment,org,project_id,artisan_id,'payment',500,current_date,'Cash',gen_random_uuid(),admin_member),
         (wage_advance,org,project_id,artisan_id,'advance',200,current_date,'Cash',gen_random_uuid(),admin_member);
 perform set_config('test.budget.project',project_id::text,true); perform set_config('test.budget.conflict_project',conflict_project_id::text,true);
 perform set_config('test.budget.org',org::text,true); perform set_config('test.budget.admin_user',admin_user::text,true);
 perform set_config('test.budget.pm_user',pm_user::text,true); perform set_config('test.budget.outsider_user',outsider_user::text,true);
 perform set_config('test.budget.proposal_key',proposal_key::text,true); perform set_config('test.budget.conflict_key',conflict_key::text,true);
 perform set_config('test.budget.decision_key',decision_key::text,true); perform set_config('test.budget.conflict_decision_key',conflict_decision_key::text,true);
end;$$;

set local role authenticated;
do $$
declare p uuid:=current_setting('test.budget.project')::uuid; cp uuid:=current_setting('test.budget.conflict_project')::uuid;
  key uuid:=current_setting('test.budget.proposal_key')::uuid; ckey uuid:=current_setting('test.budget.conflict_key')::uuid;
  change_row public.project_budget_changes; summary jsonb;
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.budget.outsider_user'),true);
 begin perform public.propose_project_budget(p,4800,'Unauthorized project budget change',gen_random_uuid());
   raise exception 'Expected unassigned PM proposal denial'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.budget.pm_user'),true);
 change_row:=public.propose_project_budget(p,4800,'Approved forecast adjustment',key);
 if change_row.id<>key or change_row.previous_budget_ngn<>5000 or change_row.status<>'pending' then raise exception 'Budget proposal data wrong'; end if;
 if (public.propose_project_budget(p,4800,'Approved forecast adjustment',key)).id<>key then raise exception 'Proposal retry failed'; end if;
 begin perform public.propose_project_budget(p,4700,'Changed retry details',key);
   raise exception 'Expected changed idempotency payload conflict'; exception when serialization_failure then null; end;
 begin perform public.propose_project_budget(p,4600,'Second pending proposal',gen_random_uuid());
   raise exception 'Expected one-pending constraint'; exception when unique_violation then null; end;
 begin update public.projects set budget_ngn=9999 where id=p;
   raise exception 'Expected direct budget update denial'; exception when insufficient_privilege then null; end;
 begin update public.projects set original_budget_ngn=9999 where id=p;
   raise exception 'Expected direct snapshot update denial'; exception when insufficient_privilege then null; end;
 begin perform public.decide_project_budget(key,'approve','',gen_random_uuid());
   raise exception 'Expected assigned PM decision denial'; exception when insufficient_privilege then null; end;
 change_row:=public.propose_project_budget(cp,150,'Conflict snapshot fixture',ckey);
 if change_row.previous_budget_ngn<>200 then raise exception 'Conflict proposal snapshot wrong'; end if;
end;$$;

reset role;
do $$
begin
 begin update public.projects set original_budget_ngn=9000 where id=current_setting('test.budget.project')::uuid;
   raise exception 'Expected immutable original budget snapshot'; exception when check_violation then null; end;
end;$$;
update public.projects set budget_ngn=175 where id=current_setting('test.budget.conflict_project')::uuid;
set local role authenticated;
do $$
declare p uuid:=current_setting('test.budget.project')::uuid; cp uuid:=current_setting('test.budget.conflict_project')::uuid;
  summary jsonb; change_row public.project_budget_changes; key uuid:=current_setting('test.budget.proposal_key')::uuid;
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.budget.admin_user'),true);
 begin perform public.decide_project_budget(current_setting('test.budget.conflict_key')::uuid,'approve','',current_setting('test.budget.conflict_decision_key')::uuid);
   raise exception 'Expected budget snapshot conflict'; exception when serialization_failure then null; end;
 change_row:=public.decide_project_budget(key,'approve','Approved by Super Admin',current_setting('test.budget.decision_key')::uuid);
 if change_row.status<>'approved' or change_row.decided_by is null then raise exception 'Budget approval failed'; end if;
 if (public.decide_project_budget(key,'approve','Approved by Super Admin',current_setting('test.budget.decision_key')::uuid)).id<>key then raise exception 'Decision retry failed'; end if;
 begin perform public.decide_project_budget(key,'approve','Changed decision details',current_setting('test.budget.decision_key')::uuid);
   raise exception 'Expected changed decision retry conflict'; exception when serialization_failure then null; end;
 summary:=public.project_budget_summary(p);
 if (summary->>'original_budget_ngn')::numeric<>5000 or (summary->>'approved_budget_ngn')::numeric<>4800 then raise exception 'Summary budget amounts wrong'; end if;
 if (summary->>'net_commitments_ngn')::numeric<>2000 or (summary->>'net_expenses_ngn')::numeric<>4000 or (summary->>'net_payments_ngn')::numeric<>1200 then raise exception 'Net ledger arithmetic wrong'; end if;
 if (summary->>'unpaid_invoices_ngn')::numeric<>750 or (summary->>'verified_outstanding_wages_ngn')::numeric<>800 then raise exception 'Invoice or wage totals wrong'; end if;
 if (summary->'expense_categories_ngn'->>'materials')::numeric<>3000 or (summary->'expense_categories_ngn'->>'transportation')::numeric<>0
   or (summary->'expense_categories_ngn'->>'professional_fees')::numeric<>1000 then raise exception 'Expense category totals wrong'; end if;
 if summary->>'budget_warning'<>'near' then raise exception 'Expected near budget warning'; end if;
 if (select count(*) from public.project_financial_summaries(null))<2 then raise exception 'Unfiltered project summary list omitted authorized projects'; end if;
 if (select count(*) from public.project_financial_summaries(p))<>1 then raise exception 'Project-filtered summary contract failed'; end if;
 if (select original_budget_ngn from public.projects where id=p)<>5000 then raise exception 'Original budget snapshot changed'; end if;
 if (select budget_ngn from public.projects where id=p)<>4800 then raise exception 'Approved budget was not updated'; end if;
 if (select count(*) from public.audit_events where entity_type='project_budget_change')<2 then raise exception 'Budget audit events missing'; end if;
end;$$;
reset role;
-- Restore the deliberately drifted conflict fixture before rollback, so this
-- script remains well-behaved even if a caller changes rollback to commit.
update public.projects set budget_ngn=200 where id=current_setting('test.budget.conflict_project')::uuid;
rollback;
