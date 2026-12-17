-- Disposable PostgreSQL fixture only. Every row is rolled back.
begin;
do $$
declare org uuid; other_org uuid:=gen_random_uuid(); admin_user uuid:=gen_random_uuid();
  pm_user uuid:=gen_random_uuid(); buyer_user uuid:=gen_random_uuid(); store_user uuid:=gen_random_uuid();
  client_user uuid:=gen_random_uuid(); foreign_user uuid:=gen_random_uuid(); cross_user uuid:=gen_random_uuid();
  admin_member uuid; pm_member uuid; buyer_member uuid; store_member uuid; client_member uuid; foreign_member uuid; cross_member uuid;
  project_a uuid; project_b uuid; material uuid; request_id uuid; request_item uuid; default_store uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into public.organizations(id,name,slug) values(other_org,'Procurement Other','procurement-other');
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'procurement-admin@example.invalid',now()),(pm_user,'procurement-pm@example.invalid',now()),
    (buyer_user,'procurement-buyer@example.invalid',now()),(store_user,'procurement-store@example.invalid',now()),
    (client_user,'procurement-client@example.invalid',now()),(foreign_user,'procurement-foreign@example.invalid',now()),
    (cross_user,'procurement-cross@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,pm_user,'project_manager','active') returning id into pm_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,buyer_user,'procurement_officer','active') returning id into buyer_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,store_user,'storekeeper','active') returning id into store_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,client_user,'client','active') returning id into client_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(other_org,foreign_user,'procurement_officer','active') returning id into foreign_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,cross_user,'accountant','active') returning id into cross_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Procurement A','Residential','Test',2026,admin_member,'urban_code_development') returning id into project_a;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Procurement B','Residential','Test',2026,admin_member,'urban_code_development') returning id into project_b;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project_a,pm_member,org,'employee',admin_member),(project_a,buyer_member,org,'employee',admin_member),
    (project_a,store_member,org,'employee',admin_member),(project_a,client_member,org,'client',admin_member),
    (project_a,cross_member,org,'employee',admin_member);
  insert into public.material_catalog(organization_id,name,unit,created_by)
    values(org,'Procurement cement','bags',admin_member) returning id into material;
  insert into public.material_requests(organization_id,project_id,requested_by,status,idempotency_key,submitted_at)
    values(org,project_a,store_member,'approved',gen_random_uuid(),now()) returning id into request_id;
  insert into public.material_request_items(request_id,material_id,requested_quantity,approved_quantity)
    values(request_id,material,20,10) returning id into request_item;
  select id into default_store from public.inventory_stores where project_id=project_a and is_default;
  perform set_config('test.proc.org',org::text,true);
  perform set_config('test.proc.other_org',other_org::text,true);
  perform set_config('test.proc.admin_user',admin_user::text,true);
  perform set_config('test.proc.pm_user',pm_user::text,true);
  perform set_config('test.proc.buyer_user',buyer_user::text,true);
  perform set_config('test.proc.buyer_member',buyer_member::text,true);
  perform set_config('test.proc.store_user',store_user::text,true);
  perform set_config('test.proc.client_user',client_user::text,true);
  perform set_config('test.proc.foreign_user',foreign_user::text,true);
  perform set_config('test.proc.cross_user',cross_user::text,true);
  perform set_config('test.proc.cross_member',cross_member::text,true);
  perform set_config('test.proc.project_a',project_a::text,true);
  perform set_config('test.proc.project_b',project_b::text,true);
  perform set_config('test.proc.material',material::text,true);
  perform set_config('test.proc.item',request_item::text,true);
  perform set_config('test.proc.store',default_store::text,true);
end;$$;
create function public.test_delete_procurement_evidence(_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from storage.objects where name=_path;
end;$$;
set local role authenticated;
do $$
declare org uuid:=current_setting('test.proc.org')::uuid; project_a uuid:=current_setting('test.proc.project_a')::uuid;
  project_b uuid:=current_setting('test.proc.project_b')::uuid;
  item uuid:=current_setting('test.proc.item')::uuid; target_store uuid:=current_setting('test.proc.store')::uuid;
  material uuid:=current_setting('test.proc.material')::uuid;
  supplier public.procurement_suppliers; order_row public.purchase_orders; order_two public.purchase_orders;
  delivery public.purchase_deliveries; setting_row public.procurement_pm_limits; line_id uuid; evidence text;
  key_one uuid:=gen_random_uuid(); key_two uuid:=gen_random_uuid(); delivery_key uuid:=gen_random_uuid();
  supplier_key uuid:=gen_random_uuid(); delivery_key_two uuid:=gen_random_uuid(); delivery_key_three uuid:=gen_random_uuid();
  lines jsonb; finance_count integer; audit_count integer;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.client_user'),true);
  begin
    perform public.create_procurement_supplier(org,'Test Cement Ltd','Contact','08000000000',gen_random_uuid());
    raise exception 'Client created supplier';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.foreign_user'),true);
  begin
    perform public.create_procurement_supplier(org,'Test Cement Ltd','Contact','08000000000',gen_random_uuid());
    raise exception 'Foreign member created supplier';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.store_user'),true);
  begin
    perform public.create_procurement_supplier(org,'Test Cement Ltd','Contact','08000000000',gen_random_uuid());
    raise exception 'Storekeeper without procurement responsibility created supplier';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.buyer_user'),true);
  supplier:=public.create_procurement_supplier(org,'Test Cement Ltd','Contact','08000000000',supplier_key);
  if supplier.id is null then raise exception 'Supplier not created'; end if;
  if not exists(select 1 from public.procurement_suppliers where id=supplier.id)
    or not exists(select 1 from public.material_catalog where id=material)
    or not exists(select 1 from public.material_request_items where id=item)
    or not exists(select 1 from public.inventory_stores where id=target_store) then
    raise exception 'Assigned buyer cannot read procurement form data'; end if;
  if (public.create_procurement_supplier(org,'Test Cement Ltd','Contact','08000000000',supplier_key)).id<>supplier.id then
    raise exception 'Supplier retry not idempotent'; end if;
  if not public.can_read_operational_project(project_a) or public.can_read_operational_project(project_b) then
    raise exception 'Procurement project visibility incorrect'; end if;
  lines:=jsonb_build_array(jsonb_build_object('requestItemId',item,'quantity',6,'unitPriceNgn',1000));
  begin
    perform public.create_purchase_order(project_b,supplier.id,lines,'Site cement',key_one);
    raise exception 'Buyer created order for unassigned project';
  exception when insufficient_privilege then null; end;
  order_row:=public.create_purchase_order(project_a,supplier.id,lines,'Site cement',key_one);
  if order_row.status<>'pending_approval' then raise exception 'Assigned procurement officer could not create order'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.admin_user'),true);
  perform public.set_project_responsibilities(project_a,current_setting('test.proc.buyer_member')::uuid,
    array['procurement'],'{}'::text[]);
  perform public.set_project_responsibilities(project_a,current_setting('test.proc.cross_member')::uuid,
    array['procurement'],'{}'::text[]);
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.cross_user'),true);
  if not exists(select 1 from public.assigned_operational_project_summaries('procurement') p
      where p->>'id'=project_a::text)
    or not exists(select 1 from public.material_catalog where id=material)
    or not exists(select 1 from public.material_request_items where id=item) then
    raise exception 'Cross-functional procurement member cannot read project request labels'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.buyer_user'),true);
  order_row:=public.create_purchase_order(project_a,supplier.id,lines,'Site cement',key_one);
  if order_row.status<>'pending_approval' or order_row.total_ngn<>6000 then raise exception 'Order amount/status incorrect'; end if;
  if (public.create_purchase_order(project_a,supplier.id,lines,'Site cement',key_one)).id<>order_row.id then
    raise exception 'Order retry not idempotent'; end if;
  begin
    perform public.create_purchase_order(project_a,supplier.id,
      jsonb_build_array(jsonb_build_object('requestItemId',item,'quantity',5,'unitPriceNgn',1000)),null,gen_random_uuid());
    raise exception 'Over-ordering accepted';
  exception when check_violation then null; end;
  begin
    perform public.decide_purchase_order(order_row.id,'approve','',gen_random_uuid());
    raise exception 'Self approval accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.pm_user'),true);
  begin
    perform public.decide_purchase_order(order_row.id,'approve','',gen_random_uuid());
    raise exception 'Unset PM limit allowed approval';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.admin_user'),true);
  setting_row:=public.set_procurement_pm_limit(org,5000);
  if setting_row.limit_ngn<>5000 then raise exception 'PM limit not saved'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.pm_user'),true);
  begin
    perform public.decide_purchase_order(order_row.id,'approve','',gen_random_uuid());
    raise exception 'PM approved above full-order limit';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.admin_user'),true);
  setting_row:=public.set_procurement_pm_limit(org,6000);
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.pm_user'),true);
  order_row:=public.decide_purchase_order(order_row.id,'approve','Approved',gen_random_uuid());
  if order_row.status<>'approved' or order_row.finance_entry_id is null or order_row.approved_by is null then
    raise exception 'PM approval did not create commitment'; end if;
  finance_count:=(select count(*) from public.project_financial_entries where idempotency_key=order_row.id);
  perform public.decide_purchase_order(order_row.id,'approve','Approved',order_row.decision_key);
  if (select count(*) from public.project_financial_entries where idempotency_key=order_row.id)<>finance_count
    or finance_count<>1 then raise exception 'Retry duplicated finance commitment'; end if;
  select id into line_id from public.purchase_order_lines where order_id=order_row.id;
  evidence:=org::text||'/'||project_a::text||'/'||order_row.id::text||'/'||delivery_key::text||'/waybill.pdf';
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.store_user'),true);
  if not exists(select 1 from public.procurement_suppliers where id=supplier.id)
    or not exists(select 1 from public.purchase_orders where id=order_row.id)
    or not exists(select 1 from public.purchase_order_lines where order_id=order_row.id)
    or not public.can_operate_inventory_store(target_store) then
    raise exception 'Assigned storekeeper cannot read or receive approved order'; end if;
  begin
    perform public.record_purchase_delivery(line_id,target_store,2,current_date,'WB-1',evidence,delivery_key);
    raise exception 'Delivery without uploaded evidence accepted';
  exception when invalid_parameter_value then null; end;
  insert into storage.objects(bucket_id,name,metadata) values('purchase-delivery-evidence',evidence,'{}'::jsonb);
  delivery:=public.record_purchase_delivery(line_id,target_store,2,current_date,'WB-1',evidence,delivery_key);
  if delivery.inventory_movement_id is null or
    (select quantity from public.inventory_store_balances where store_id=target_store and material_id=material)<>2 or
    (select quantity from public.inventory_balances where project_id=project_a and material_id=material)<>2 or
    (select received_quantity from public.purchase_order_lines where id=line_id)<>2 then
    raise exception 'First delivery not credited exactly once'; end if;
  if (public.record_purchase_delivery(line_id,target_store,2,current_date,'WB-1',evidence,delivery_key)).id<>delivery.id then
    raise exception 'Delivery retry not idempotent'; end if;
  if (select quantity from public.inventory_store_balances where store_id=target_store and material_id=material)<>2 then
    raise exception 'Delivery retry duplicated stock'; end if;
  evidence:=org::text||'/'||project_a::text||'/'||order_row.id::text||'/'||delivery_key_two::text||'/waybill-2.pdf';
  insert into storage.objects(bucket_id,name,metadata) values('purchase-delivery-evidence',evidence,'{}'::jsonb);
  delivery:=public.record_purchase_delivery(line_id,target_store,4,current_date,'WB-2',evidence,delivery_key_two);
  if (select received_quantity from public.purchase_order_lines where id=line_id)<>6 or
    (select quantity from public.inventory_store_balances where store_id=target_store and material_id=material)<>6 then
    raise exception 'Partial deliveries failed to accumulate at exact stock quantity'; end if;
  evidence:=org::text||'/'||project_a::text||'/'||order_row.id::text||'/'||delivery_key_three::text||'/waybill-3.pdf';
  insert into storage.objects(bucket_id,name,metadata) values('purchase-delivery-evidence',evidence,'{}'::jsonb);
  begin
    perform public.record_purchase_delivery(line_id,target_store,1,current_date,'WB-3',evidence,delivery_key_three);
    raise exception 'Excess delivery accepted';
  exception when check_violation then null; end;
  begin
    perform public.record_purchase_delivery(line_id,target_store,3,current_date,'WB-1',
      org::text||'/'||project_a::text||'/'||order_row.id::text||'/'||delivery_key::text||'/waybill.pdf',delivery_key);
    raise exception 'Changed delivery retry accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.test_delete_procurement_evidence(delivery.evidence_path);
    raise exception 'Recorded evidence deletion accepted';
  exception when foreign_key_violation then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.cross_user'),true);
  lines:=jsonb_build_array(jsonb_build_object('requestItemId',item,'quantity',4,'unitPriceNgn',1000));
  order_two:=public.create_purchase_order(project_a,supplier.id,lines,'Remaining approved',key_two);
  if order_two.total_ngn<>4000 then raise exception 'Cross-functional remaining request order failed'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.proc.pm_user'),true);
  order_two:=public.decide_purchase_order(order_two.id,'approve','Approved',gen_random_uuid());
  if order_two.status<>'approved' then raise exception 'Second order approval failed'; end if;
  audit_count:=(select count(*) from public.audit_events where entity_type in
    ('procurement_supplier','procurement_pm_limit','purchase_order','purchase_delivery'));
  if audit_count<5 then raise exception 'Procurement audit events missing'; end if;
  raise notice 'PASS: procurement supplier/role scope, limits, orders, approvals, finance, delivery evidence, stock and retry';
end;$$;
rollback;
