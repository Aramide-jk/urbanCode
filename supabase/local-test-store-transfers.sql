-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); admin_member uuid; first_project uuid; second_project uuid; material uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values(admin_user,'stores-admin@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Store source test','Residential','Test',2026,admin_member,'urban_code_development') returning id into first_project;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Store destination test','Residential','Test',2026,admin_member,'urban_code_development') returning id into second_project;
  insert into public.material_catalog(organization_id,name,unit,created_by)
    values(org,'Transfer test cement','bag',admin_member) returning id into material;
  perform set_config('test.admin',admin_user::text,true);perform set_config('test.source',first_project::text,true);
  perform set_config('test.destination',second_project::text,true);perform set_config('test.material',material::text,true);
end;$$;
set local role authenticated;
do $$
declare source_project uuid:=current_setting('test.source')::uuid; destination_project uuid:=current_setting('test.destination')::uuid;
  material uuid:=current_setting('test.material')::uuid; source_store uuid; destination_store uuid; central public.inventory_stores;
  transfer public.stock_transfers; second_transfer public.stock_transfers; receipt_key uuid:=gen_random_uuid(); quantity numeric;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  select id into source_store from public.inventory_stores where project_id=source_project and is_default;
  select id into destination_store from public.inventory_stores where project_id=destination_project and is_default;
  if source_store is null or destination_store is null then raise exception 'Default stores not created'; end if;
  perform public.record_inventory_receipt(source_project,material,10,gen_random_uuid());
  select b.quantity into quantity from public.inventory_store_balances b where b.store_id=source_store and b.material_id=material;
  if quantity<>10 then raise exception 'Project receipt not mirrored to store'; end if;
  central:=public.create_inventory_store(null,'Central warehouse');
  transfer:=public.create_stock_transfer(source_store,central.id,material,4,'T-1','Move to central',gen_random_uuid());
  perform public.dispatch_stock_transfer(transfer.id);
  perform public.dispatch_stock_transfer(transfer.id);
  select b.quantity into quantity from public.inventory_balances b where b.project_id=source_project and b.material_id=material;
  if quantity<>6 then raise exception 'Source project balance after dispatch incorrect'; end if;
  select coalesce((select b.quantity from public.inventory_store_balances b where b.store_id=central.id and b.material_id=material),0) into quantity;
  if quantity<>0 then raise exception 'Destination credited before receipt'; end if;
  perform public.receive_stock_transfer(transfer.id);
  perform public.receive_stock_transfer(transfer.id);
  select b.quantity into quantity from public.inventory_store_balances b where b.store_id=central.id and b.material_id=material;
  if quantity<>4 then raise exception 'Central receipt or retry incorrect'; end if;
  second_transfer:=public.create_stock_transfer(central.id,destination_store,material,3,'T-2','Move to destination',gen_random_uuid());
  perform public.dispatch_stock_transfer(second_transfer.id);
  perform public.receive_stock_transfer(second_transfer.id);
  select b.quantity into quantity from public.inventory_balances b where b.project_id=destination_project and b.material_id=material;
  if quantity<>3 then raise exception 'Destination project balance incorrect'; end if;
  select b.quantity into quantity from public.inventory_store_balances b where b.store_id=central.id and b.material_id=material;
  if quantity<>1 then raise exception 'Central balance incorrect'; end if;
  perform public.record_store_receipt(central.id,material,2,receipt_key,'RCPT','');
  perform public.record_store_receipt(central.id,material,2,receipt_key,'RCPT','');
  select b.quantity into quantity from public.inventory_store_balances b where b.store_id=central.id and b.material_id=material;
  if quantity<>3 then raise exception 'Central receipt retry duplicated stock'; end if;
  begin
    perform public.record_store_receipt(central.id,material,3,receipt_key,'RCPT','');
    raise exception 'Changed central receipt retry accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.record_store_receipt(central.id,material,2,receipt_key,'RCPT','changed notes');
    raise exception 'Changed central receipt notes accepted';
  exception when serialization_failure then null;
  end;
  raise notice 'PASS: default stores, transit, confirmed transfers, retries and central receipt';
end;$$;
rollback;
