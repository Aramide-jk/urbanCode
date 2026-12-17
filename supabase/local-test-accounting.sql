-- Disposable local Supabase/Postgres integration fixture. Run after all
-- migrations against a disposable database; every fixture change is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); pm_user uuid:=gen_random_uuid();
  accountant_user uuid:=gen_random_uuid(); outsider_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid(); unassigned_pm_user uuid:=gen_random_uuid();
  admin_member uuid; pm_member uuid; accountant_member uuid; outsider_member uuid; client_member uuid; unassigned_pm_member uuid;
  project_id uuid; supplier_id uuid:=gen_random_uuid(); po_id uuid:=gen_random_uuid();
  invoice_key uuid:=gen_random_uuid(); payment_key uuid:=gen_random_uuid(); self_invoice_key uuid:=gen_random_uuid(); outsider_upload_key uuid:=gen_random_uuid();
  overpay_key uuid:=gen_random_uuid(); reject_key uuid:=gen_random_uuid();
  finance_key uuid:=gen_random_uuid(); decision_key uuid:=gen_random_uuid(); reverse_key uuid:=gen_random_uuid(); conflict_key uuid:=gen_random_uuid();
  void_key uuid:=gen_random_uuid(); self_decision_key uuid:=gen_random_uuid(); upload_key uuid:=gen_random_uuid();
  invoice_path text; payment_path text; self_invoice_path text; upload_path text; outsider_upload_path text; before_moves bigint;
begin
 select id into org from public.organizations where slug='urban-code';
 if org is null then raise exception 'Expected local urban-code bootstrap organization'; end if;
 insert into auth.users(id,email,email_confirmed_at) values
  (admin_user,'acct-admin@example.invalid',now()),(pm_user,'acct-pm@example.invalid',now()),
  (accountant_user,'acct-accountant@example.invalid',now()),(outsider_user,'acct-outsider@example.invalid',now()),
  (client_user,'acct-client@example.invalid',now()),(unassigned_pm_user,'acct-unassigned-pm@example.invalid',now());
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,admin_user,'super_admin','active') returning id into admin_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,pm_user,'project_manager','active') returning id into pm_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,accountant_user,'accountant','active') returning id into accountant_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,outsider_user,'accountant','active') returning id into outsider_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,client_user,'client','active') returning id into client_member;
 insert into public.organization_memberships(organization_id,user_id,role,status) values(org,unassigned_pm_user,'project_manager','active') returning id into unassigned_pm_member;
 perform set_config('request.jwt.claim.sub',admin_user::text,true);
 insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
  values(org,'Invoice Accounting Test','Commercial','Local fixture',2026,admin_member,'urban_code_development') returning id into project_id;
 insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
  (project_id,pm_member,org,'employee',admin_member),(project_id,accountant_member,org,'employee',admin_member),
  (project_id,client_member,org,'client',admin_member);
 insert into public.procurement_suppliers(id,organization_id,name,created_by,idempotency_key)
  values(supplier_id,org,'Invoice Fixture Supplier',admin_member,gen_random_uuid());
 -- Approved PO fixture with no material movements; invoices must not alter inventory.
 insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,counterparty,idempotency_key,created_by)
  values(org,project_id,'commitment','materials',100,'2026-12-11','PO fixture commitment','Invoice Fixture Supplier',finance_key,admin_member);
 insert into public.purchase_orders(id,organization_id,project_id,supplier_id,created_by,status,total_ngn,notes,idempotency_key,approved_by,decided_at,decision_reason,decision_key,finance_entry_id)
  values(po_id,org,project_id,supplier_id,admin_member,'approved',100,'Invoice limit fixture',gen_random_uuid(),admin_member,now(),'Fixture approved',gen_random_uuid(),
    (select id from public.project_financial_entries where organization_id=org and idempotency_key=finance_key));
 invoice_path:=org::text||'/'||project_id::text||'/'||invoice_key::text||'/invoice/abcdef12.pdf';
 payment_path:=org::text||'/'||project_id::text||'/'||invoice_key::text||'/'||payment_key::text||'/abcdef34.pdf';
 self_invoice_path:=org::text||'/'||project_id::text||'/'||self_invoice_key::text||'/invoice/abcdef78.pdf';
 upload_path:=org::text||'/'||project_id::text||'/'||upload_key::text||'/invoice/abcdef90.pdf';
 outsider_upload_path:=org::text||'/'||project_id::text||'/'||outsider_upload_key::text||'/invoice/abcdef91.pdf';
 insert into storage.objects(bucket_id,name,metadata) values('accounting-evidence',invoice_path,'{}'::jsonb),('accounting-evidence',payment_path,'{}'::jsonb),
  ('accounting-evidence',org::text||'/'||project_id::text||'/'||conflict_key::text||'/invoice/abcdef56.pdf','{}'::jsonb),
  ('accounting-evidence',self_invoice_path,'{}'::jsonb);
 select count(*) into before_moves from public.inventory_movements;
 perform set_config('test.acct.org',org::text,true); perform set_config('test.acct.project',project_id::text,true);
 perform set_config('test.acct.admin_user',admin_user::text,true); perform set_config('test.acct.pm_user',pm_user::text,true);
 perform set_config('test.acct.accountant_user',accountant_user::text,true); perform set_config('test.acct.outsider_user',outsider_user::text,true);
 perform set_config('test.acct.client_user',client_user::text,true);
 perform set_config('test.acct.unassigned_pm_user',unassigned_pm_user::text,true);
 perform set_config('test.acct.invoice',invoice_key::text,true); perform set_config('test.acct.invoice_path',invoice_path,true);
 perform set_config('test.acct.payment_path',payment_path,true); perform set_config('test.acct.po',po_id::text,true);
 perform set_config('test.acct.supplier',supplier_id::text,true); perform set_config('test.acct.payment_key',payment_key::text,true);
 perform set_config('test.acct.overpay_key',overpay_key::text,true); perform set_config('test.acct.decision_key',decision_key::text,true);
 perform set_config('test.acct.conflict_key',conflict_key::text,true);
 perform set_config('test.acct.reverse_key',reverse_key::text,true); perform set_config('test.acct.void_key',void_key::text,true);
 perform set_config('test.acct.self_invoice_key',self_invoice_key::text,true); perform set_config('test.acct.self_invoice_path',self_invoice_path,true);
 perform set_config('test.acct.self_decision_key',self_decision_key::text,true); perform set_config('test.acct.upload_path',upload_path,true);
 perform set_config('test.acct.outsider_upload_path',outsider_upload_path,true);
 perform set_config('test.acct.before_moves',before_moves::text,true);
end;$$;

set local role authenticated;
do $$
declare p uuid:=current_setting('test.acct.project')::uuid; s uuid:=current_setting('test.acct.supplier')::uuid;
  po uuid:=current_setting('test.acct.po')::uuid; key uuid:=current_setting('test.acct.invoice')::uuid;
  inv public.supplier_invoices; pay public.supplier_invoice_payments; reversal public.supplier_invoice_payment_reversals;
  cap_key uuid:=gen_random_uuid(); cap_path text; overpay_path text; future_key uuid:=gen_random_uuid(); future_path text;
  self_invoice_key uuid:=current_setting('test.acct.self_invoice_key')::uuid;
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.acct.outsider_user'),true);
 begin perform public.create_supplier_invoice(p,s,null,'OUT-1',current_date,null,'materials',10,'Unauthorized invoice',current_setting('test.acct.invoice_path'),gen_random_uuid());
  raise exception 'Expected unassigned accountant denial'; exception when insufficient_privilege then null; end;

 perform set_config('request.jwt.claim.sub',current_setting('test.acct.accountant_user'),true);
 if not public.accounting_can_operate(p,current_setting('test.acct.org')::uuid) then raise exception 'Assigned accountant access helper failed'; end if;
 if (select count(*) from public.procurement_suppliers where id=s)<>1 then raise exception 'Assigned accountant cannot read supplier'; end if;
 if (select count(*) from public.purchase_orders where id=po)<>1 then raise exception 'Assigned accountant cannot read approved PO'; end if;
 insert into storage.objects(bucket_id,name,metadata) values('accounting-evidence',current_setting('test.acct.upload_path'),'{}'::jsonb);
 if (select count(*) from storage.objects where name=current_setting('test.acct.invoice_path'))<>1 then raise exception 'Assigned accountant cannot read evidence'; end if;
 begin insert into public.supplier_invoices(id,organization_id,project_id,supplier_id,invoice_number,issued_on,category,amount_ngn,description,evidence_path,created_by)
   values(gen_random_uuid(),current_setting('test.acct.org')::uuid,p,s,'DIRECT','2026-12-11','materials',1,'Direct write denied','x',
     (select id from public.organization_memberships where user_id=auth.uid()));
  raise exception 'Expected direct invoice write denial'; exception when insufficient_privilege then null; end;
 inv:=public.create_supplier_invoice(p,s,po,' INV  001 ','2026-12-11',null,'materials',80,'Invoice fixture',current_setting('test.acct.invoice_path'),key);
 if inv.id<>key or inv.status<>'pending_approval' then raise exception 'Invoice create failed'; end if;
 if (select count(*) from public.supplier_invoices where id=key)<>1 then raise exception 'Assigned accountant cannot read invoice'; end if;
 if (public.create_supplier_invoice(p,s,po,' INV  001 ','2026-12-11',null,'materials',80,'Invoice fixture',current_setting('test.acct.invoice_path'),key)).id<>key then raise exception 'Invoice retry failed'; end if;
 cap_path:=current_setting('test.acct.org')||'/'||p::text||'/'||cap_key::text||'/invoice/abcdef57.pdf';
 if not public.accounting_can_operate(p,current_setting('test.acct.org')::uuid) then raise exception 'Assigned accountant lost project access'; end if;
 insert into storage.objects(bucket_id,name,metadata) values('accounting-evidence',cap_path,'{}'::jsonb);
 begin perform public.create_supplier_invoice(p,s,po,'INV 002','2026-12-11',null,'materials',30,'PO cap test',cap_path,cap_key);
  raise exception 'Expected pending invoice PO cap'; exception when check_violation then null; end;
 begin perform public.create_supplier_invoice(p,s,null,'INV 001','2026-12-11',null,'materials',10,'Normalized duplicate',
   current_setting('test.acct.org')||'/'||p::text||'/'||current_setting('test.acct.conflict_key')||'/invoice/abcdef56.pdf',current_setting('test.acct.conflict_key')::uuid);
  raise exception 'Expected normalized invoice number uniqueness'; exception when unique_violation then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.acct.unassigned_pm_user'),true);
 if public.accounting_can_operate(p,current_setting('test.acct.org')::uuid) then raise exception 'Unassigned PM received accounting access'; end if;
 if (select count(*) from public.supplier_invoices where id=key)<>0 then raise exception 'Unassigned PM can read invoice'; end if;
 begin perform public.create_supplier_invoice(p,s,null,'UNASSIGNED','2026-12-11',null,'materials',1,'PM denial',current_setting('test.acct.invoice_path'),gen_random_uuid());
  raise exception 'Expected unassigned PM RPC denial'; exception when insufficient_privilege then null; end;
 if (select count(*) from storage.objects where name=current_setting('test.acct.upload_path'))<>0 then raise exception 'Unassigned PM can read accounting evidence'; end if;
 begin insert into storage.objects(bucket_id,name,metadata) values('accounting-evidence',current_setting('test.acct.outsider_upload_path'),'{}'::jsonb);
  raise exception 'Expected unassigned PM Storage denial'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.acct.client_user'),true);
 if (select count(*) from public.supplier_invoices where id=key)<>0 then raise exception 'Client can read invoice'; end if;
 if (select count(*) from storage.objects where name=current_setting('test.acct.invoice_path'))<>0 then raise exception 'Client can read accounting evidence'; end if;
 begin perform public.create_supplier_invoice(p,s,null,'CLIENT-1','2026-12-11',null,'materials',1,'Client denial',current_setting('test.acct.invoice_path'),gen_random_uuid());
  raise exception 'Expected client RPC denial'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.acct.accountant_user'),true);
 begin perform public.decide_supplier_invoice(key,'approve','',gen_random_uuid()); raise exception 'Expected no self approval';
  exception when insufficient_privilege then null; end;

 perform set_config('request.jwt.claim.sub',current_setting('test.acct.pm_user'),true);
 inv:=public.decide_supplier_invoice(key,'approve','Approved for test',current_setting('test.acct.decision_key')::uuid);
 if inv.status<>'approved' or inv.finance_entry_id is null then raise exception 'Approval/finance link missing'; end if;
 if (select count(*) from public.project_financial_entries where idempotency_key=key and entry_kind='expense')<>1 then raise exception 'Expense ledger was not exact-once'; end if;

 perform set_config('request.jwt.claim.sub',current_setting('test.acct.accountant_user'),true);
 pay:=public.record_supplier_invoice_payment(key,40,'2026-12-11','Bank transfer','REF-1',current_setting('test.acct.payment_path'),current_setting('test.acct.payment_key')::uuid);
 if (public.record_supplier_invoice_payment(key,40,'2026-12-11','Bank transfer','REF-1',current_setting('test.acct.payment_path'),current_setting('test.acct.payment_key')::uuid)).id<>pay.id then raise exception 'Payment retry failed'; end if;
 future_path:=current_setting('test.acct.org')||'/'||p::text||'/'||key::text||'/'||future_key::text||'/abcdef59.pdf';
 insert into storage.objects(bucket_id,name,metadata) values('accounting-evidence',future_path,'{}'::jsonb);
 begin perform public.record_supplier_invoice_payment(key,1,current_date+1,'Bank transfer','FUTURE',future_path,future_key);
  raise exception 'Expected future payment date denial'; exception when invalid_parameter_value then null; end;
 overpay_path:=current_setting('test.acct.org')||'/'||p::text||'/'||key::text||'/'||current_setting('test.acct.overpay_key')||'/abcdef58.pdf';
 insert into storage.objects(bucket_id,name,metadata) values('accounting-evidence',overpay_path,'{}'::jsonb);
 begin perform public.record_supplier_invoice_payment(key,50,'2026-12-11','Bank transfer','REF-2',overpay_path,current_setting('test.acct.overpay_key')::uuid);
  raise exception 'Expected overpayment denial'; exception when check_violation then null; end;
 if (select paid_amount_ngn from public.supplier_invoices where id=key)<>40 then raise exception 'Partial payment total wrong'; end if;

 perform set_config('request.jwt.claim.sub',current_setting('test.acct.pm_user'),true);
 begin perform public.record_project_financial_entry(p,'reversal','materials',80,current_date,'Generic invoice reversal','Invoice Fixture Supplier',null,null,
   inv.finance_entry_id,gen_random_uuid()); raise exception 'Expected generic invoice reversal denial'; exception when insufficient_privilege then null; end;
 begin perform public.record_project_financial_entry(p,'reversal','materials',40,current_date,'Generic payment reversal','Invoice Fixture Supplier',null,null,
   pay.finance_entry_id,gen_random_uuid()); raise exception 'Expected generic payment reversal denial'; exception when insufficient_privilege then null; end;
 reversal:=public.reverse_supplier_invoice_payment(pay.id,'Duplicate test payment',current_setting('test.acct.reverse_key')::uuid);
 if (public.reverse_supplier_invoice_payment(pay.id,'Duplicate test payment',current_setting('test.acct.reverse_key')::uuid)).id<>reversal.id then raise exception 'Reversal retry failed'; end if;
 if reversal.payment_id<>pay.id then raise exception 'Payment reversal missing'; end if;
 if (select paid_amount_ngn from public.supplier_invoices where id=key)<>0 then raise exception 'Reversal did not restore balance'; end if;
 perform set_config('request.jwt.claim.sub',current_setting('test.acct.admin_user'),true);
 inv:=public.void_supplier_invoice(key,'Test cancellation',current_setting('test.acct.void_key')::uuid);
 if (public.void_supplier_invoice(key,'Test cancellation',current_setting('test.acct.void_key')::uuid)).id<>inv.id then raise exception 'Void retry failed'; end if;
 if inv.status<>'voided' then raise exception 'Void failed'; end if;
 begin perform public.decide_supplier_invoice(key,'reject','Approved for test',current_setting('test.acct.decision_key')::uuid);
  raise exception 'Voided invoice accepted a decision retry'; exception when serialization_failure then null; end;
 if (select count(*) from public.project_financial_entries where reverses_entry_id=inv.finance_entry_id)<>1 then raise exception 'Invoice void ledger reversal missing'; end if;
 if (select count(*) from public.project_financial_entries where idempotency_key=pay.id and entry_kind='payment')<>1 then raise exception 'Payment ledger exact-once failed'; end if;
 if (select count(*) from public.audit_events where entity_type in ('supplier_invoice','supplier_invoice_payment'))<5 then raise exception 'Accounting audit events missing'; end if;
 if (select count(*) from public.inventory_movements)<>current_setting('test.acct.before_moves')::bigint then raise exception 'Invoice flow changed inventory'; end if;

 -- A Super Admin may record an invoice but cannot approve their own submission.
 inv:=public.create_supplier_invoice(p,s,null,'SELF-APPROVAL','2026-12-11',null,'materials',5,'Self approval guard',
   current_setting('test.acct.self_invoice_path'),self_invoice_key);
 begin perform public.decide_supplier_invoice(inv.id,'approve','',gen_random_uuid()); raise exception 'Expected super-admin self approval denial';
  exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.acct.pm_user'),true);
 inv:=public.decide_supplier_invoice(inv.id,'approve','Second reviewer',current_setting('test.acct.self_decision_key')::uuid);
 if inv.status<>'approved' then raise exception 'Second reviewer could not approve invoice'; end if;
end;$$;
reset role;
rollback;
