-- Run only against the isolated database initialized with local-test-bootstrap.sql.
-- All fixture data is rolled back, including successful assertions.
begin;
do $$
declare org uuid; actor uuid; account uuid := gen_random_uuid(); project uuid; material uuid;
  req public.material_requests; item uuid; receipt_key uuid := gen_random_uuid();
  approve_key uuid := gen_random_uuid(); fulfill_key uuid := gen_random_uuid(); stock numeric;
begin
  select id into org from public.organizations where slug = 'urban-code';
  insert into auth.users(id, email, email_confirmed_at) values(account, 'material-test@example.invalid', now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,account,'super_admin','active') returning id into actor;
  perform set_config('request.jwt.claim.sub',account::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Material workflow test','Residential','Test',2026,actor,'urban_code_development') returning id into project;
  insert into public.material_catalog(organization_id,name,unit,created_by)
    values(org,'Test cement ' || account::text,'bag',actor) returning id into material;
  perform public.record_inventory_receipt(project,material,20,receipt_key);
  perform public.record_inventory_receipt(project,material,20,receipt_key);
  req := public.save_material_request(project,gen_random_uuid(),'Test request',null,
    jsonb_build_array(jsonb_build_object('material_id',material,'requested_quantity',10)),true,null);
  select id into item from public.material_request_items where request_id=req.id;
  req := public.decide_material_request_item(req.id,item,'approve',4,approve_key);
  req := public.fulfill_material_request_item(req.id,item,4,fulfill_key);
  if req.status <> 'partially_fulfilled' then raise exception 'Undecided quantity was closed prematurely: %',req.status; end if;
  req := public.fulfill_material_request_item(req.id,item,4,fulfill_key);
  approve_key := gen_random_uuid(); fulfill_key := gen_random_uuid();
  req := public.decide_material_request_item(req.id,item,'approve',6,approve_key);
  req := public.fulfill_material_request_item(req.id,item,6,fulfill_key);
  if req.status <> 'fulfilled' or req.fulfilled_at is null then raise exception 'Final fulfillment state is incorrect'; end if;
  req := public.decide_material_request_item(req.id,item,'approve',6,approve_key);
  req := public.fulfill_material_request_item(req.id,item,6,fulfill_key);
  select quantity into stock from public.inventory_balances where project_id=project and material_id=material;
  if stock <> 10 then raise exception 'Retries changed inventory: expected 10, got %',stock; end if;
  begin
    perform public.fulfill_material_request_item(req.id,item,5,fulfill_key);
    raise exception 'Changed retry payload was accepted';
  exception when serialization_failure then null;
  end;
  req := public.save_material_request(project,gen_random_uuid(),'Shortage test',null,
    jsonb_build_array(jsonb_build_object('material_id',material,'requested_quantity',11)),true,null);
  select id into item from public.material_request_items where request_id=req.id;
  req := public.decide_material_request_item(req.id,item,'approve',11,gen_random_uuid());
  begin
    perform public.fulfill_material_request_item(req.id,item,11,gen_random_uuid());
    raise exception 'Insufficient stock was accepted';
  exception when check_violation then null;
  end;
  select quantity into stock from public.inventory_balances where project_id=project and material_id=material;
  if stock <> 10 then raise exception 'Failed fulfillment changed stock'; end if;
  if exists(select 1 from public.material_request_items where id=item and fulfilled_quantity<>0) then
    raise exception 'Failed fulfillment changed request quantities';
  end if;
  if exists(select 1 from public.inventory_movements where material_request_item_id=item) then
    raise exception 'Failed fulfillment left a ledger entry';
  end if;
  raise notice 'PASS: partial decisions, final retries, changed retry rejection, stock exactly once and shortage rollback';
end;
$$;
rollback;
