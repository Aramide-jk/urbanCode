import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid=z.string().uuid();
const money=z.number().finite().positive().max(99999999999999.99)
  .refine(value=>Math.abs(value*100-Math.round(value*100))<0.000001);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
  const parsed=new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
});
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("add"),projectId:uuid,fullName:z.string().trim().min(2).max(160),trade:z.string().trim().min(2).max(100),payBasis:z.enum(["daily","weekly","completed_work"]),rateNgn:money,rateUnit:z.string().trim().min(2).max(40)}).strict(),
  z.object({action:z.literal("work"),artisanId:uuid,workDate:date,description:z.string().trim().min(3).max(1000),units:z.number().finite().positive().max(1000000),idempotencyKey:uuid}).strict(),
  z.object({action:z.literal("verify"),workEntryId:uuid}).strict(),
  z.object({action:z.literal("cash"),artisanId:uuid,cashKind:z.enum(["payment","advance","reversal"]),amountNgn:money,paidOn:date,method:z.string().trim().min(2).max(80),reference:z.string().trim().max(120).nullable().optional(),note:z.string().trim().max(1000).optional(),reversesEntryId:uuid.nullable().optional(),idempotencyKey:uuid}).strict(),
]);

export async function GET(request:Request){
  const auth=await getAuthenticatedContext();if("response" in auth)return auth.response;
  const projectId=new URL(request.url).searchParams.get("projectId");
  if(!projectId||!uuid.safeParse(projectId).success)return apiError(400,"INVALID_PROJECT_ID","Choose a valid project.");
  if(!["super_admin","project_manager","site_manager","site_engineer"].includes(auth.context.membership.role)){
    if(["client","consultant"].includes(auth.context.membership.role))
      return apiError(403,"FORBIDDEN","You do not have artisan access.");
    const access=await auth.context.supabase.rpc("has_project_role",{_project_id:projectId,_roles:["site_manager","site_engineer"]});
    if(access.error)return mapDatabaseError(access.error);
    if(!access.data)return apiError(403,"FORBIDDEN","You do not have artisan access.");
  }
  const {data:artisans,error:artisanError}=await auth.context.supabase.from("project_artisans").select("*").eq("project_id",projectId).order("full_name");
  if(artisanError)return mapDatabaseError(artisanError);
  const {data:work,error:workError}=await auth.context.supabase.from("artisan_work_entries").select("*").eq("project_id",projectId).order("work_date",{ascending:false}).limit(1000);
  if(workError)return mapDatabaseError(workError);
  if(!["super_admin","project_manager"].includes(auth.context.membership.role))return noStoreJson({data:{artisans:artisans??[],work:work??[]}});
  const [cashResult,balanceResult]=await Promise.all([
    auth.context.supabase.from("artisan_cash_entries").select("*").eq("project_id",projectId).order("paid_on",{ascending:false}).limit(1000),
    auth.context.supabase.rpc("artisan_balances",{_project_id:projectId}),
  ]);
  if(cashResult.error)return mapDatabaseError(cashResult.error);
  if(balanceResult.error)return mapDatabaseError(balanceResult.error);
  return noStoreJson({data:{artisans:artisans??[],work:work??[],cash:cashResult.data??[],balances:balanceResult.data??[]}});
}

export async function POST(request:Request){
  const auth=await getAuthenticatedContext();if("response" in auth)return auth.response;
  let payload:unknown;try{payload=await request.json()}catch{return apiError(400,"INVALID_JSON","Send valid artisan details.")}
  const parsed=schema.safeParse(payload);if(!parsed.success)return apiError(400,"VALIDATION_ERROR","Review the artisan details, date, and amount.");
  const value=parsed.data;
  if(value.action!=="work"&&!["super_admin","project_manager"].includes(auth.context.membership.role))
    return apiError(403,"FORBIDDEN","Only project leadership can manage artisans, verify wages, and record payments.");
  if(value.action==="work"&&!["super_admin","project_manager","site_manager","site_engineer"].includes(auth.context.membership.role)){
    if(["client","consultant"].includes(auth.context.membership.role))
      return apiError(403,"FORBIDDEN","Only assigned site staff can record artisan work.");
    const artisan=await auth.context.supabase.from("project_artisans").select("project_id").eq("id",value.artisanId).maybeSingle();
    if(artisan.error)return mapDatabaseError(artisan.error);
    if(!artisan.data)return apiError(404,"ARTISAN_NOT_FOUND","This artisan was not found on an accessible project.");
    const access=await auth.context.supabase.rpc("has_project_role",{_project_id:artisan.data.project_id,_roles:["site_manager","site_engineer"]});
    if(access.error)return mapDatabaseError(access.error);
    if(!access.data)return apiError(403,"FORBIDDEN","Only assigned site staff can record artisan work.");
  }
  if(value.action==="cash"&&(value.cashKind==="reversal"?!value.reversesEntryId:Boolean(value.reversesEntryId)))
    return apiError(400,"INVALID_REVERSAL","A reversal must reference the original payment or advance.");
  const result=value.action==="add"
    ?await auth.context.supabase.rpc("add_project_artisan",{_project_id:value.projectId,_full_name:value.fullName,_trade:value.trade,_pay_basis:value.payBasis,_rate_ngn:value.rateNgn,_rate_unit:value.rateUnit})
    :value.action==="work"
      ?await auth.context.supabase.rpc("record_artisan_work",{_artisan_id:value.artisanId,_work_date:value.workDate,_description:value.description,_units:value.units,_idempotency_key:value.idempotencyKey})
      :value.action==="verify"
        ?await auth.context.supabase.rpc("verify_artisan_work",{_work_entry_id:value.workEntryId})
        :await auth.context.supabase.rpc("record_artisan_cash",{_artisan_id:value.artisanId,_cash_kind:value.cashKind,_amount_ngn:value.amountNgn,_paid_on:value.paidOn,_method:value.method,_reference:value.reference||null,_note:value.note||"",_reverses_entry_id:value.reversesEntryId||null,_idempotency_key:value.idempotencyKey});
  if(result.error?.code==="P0001"&&result.error.message?.includes("Idempotency key already used"))return apiError(409,"ARTISAN_CONFLICT","This request key was already used with different details.");
  if(result.error?.code==="P0001"&&result.error.message?.includes("already reversed"))return apiError(409,"ALREADY_REVERSED","This payment was already reversed.");
  if(result.error)return mapDatabaseError(result.error);
  return noStoreJson({data:result.data},{status:201});
}
