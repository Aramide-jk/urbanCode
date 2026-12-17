import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value;
});
const schema = z.object({
  projectId: uuid,
  entryKind: z.enum(["commitment","expense","payment","reversal"]),
  category: z.enum(["materials","labour","equipment","transportation","professional_fees","general_site_costs"]),
  amountNgn: z.number().positive().max(99999999999999.99).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001),
  effectiveDate: date,
  description: z.string().trim().min(3).max(1000),
  counterparty: z.string().trim().max(200).nullable().optional(),
  paymentMethod: z.string().trim().max(80).nullable().optional(),
  paymentReference: z.string().trim().max(120).nullable().optional(),
  reversesEntryId: uuid.nullable().optional(),
  idempotencyKey: uuid,
}).strict();

export async function GET(request:Request){
  const auth=await getAuthenticatedContext();if("response" in auth)return auth.response;
  if(!["super_admin","project_manager"].includes(auth.context.membership.role))return apiError(403,"FORBIDDEN","Only project leadership can view finance records.");
  const projectId=new URL(request.url).searchParams.get("projectId");
  if(projectId&&!uuid.safeParse(projectId).success)return apiError(400,"INVALID_PROJECT_ID","Choose a valid project.");
  const pageValue=new URL(request.url).searchParams.get("page")||"0";
  if(!/^\d+$/.test(pageValue)||Number(pageValue)>100000)return apiError(400,"INVALID_PAGE","Choose a valid finance page.");
  const offset=Number(pageValue)*200;
  let query=auth.context.supabase.from("project_financial_entries").select("*")
    .eq("organization_id",auth.context.membership.organization_id).order("effective_date",{ascending:false}).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+199);
  if(projectId)query=query.eq("project_id",projectId);
  const {data,error}=await query;if(error)return mapDatabaseError(error);
  return noStoreJson({data:data??[]});
}

export async function POST(request:Request){
  const auth=await getAuthenticatedContext();if("response" in auth)return auth.response;
  if(!["super_admin","project_manager"].includes(auth.context.membership.role))return apiError(403,"FORBIDDEN","Only project leadership can record finances.");
  let payload:unknown;try{payload=await request.json()}catch{return apiError(400,"INVALID_JSON","Send valid finance details.")}
  const parsed=schema.safeParse(payload);if(!parsed.success)return apiError(400,"VALIDATION_ERROR","Review the amount, category, date, and payment details.");
  const value=parsed.data;
  if(value.entryKind==="reversal"?!value.reversesEntryId:Boolean(value.reversesEntryId))return apiError(400,"INVALID_REVERSAL","A reversal must reference its original entry.");
  if(value.entryKind==="payment"&&!value.paymentMethod)return apiError(400,"PAYMENT_METHOD_REQUIRED","Enter the payment method.");
  const {data,error}=await auth.context.supabase.rpc("record_project_financial_entry",{
    _project_id:value.projectId,_entry_kind:value.entryKind,_category:value.category,_amount_ngn:value.amountNgn,
    _effective_date:value.effectiveDate,_description:value.description,_counterparty:value.counterparty||null,
    _payment_method:value.paymentMethod||null,_payment_reference:value.paymentReference||null,
    _reverses_entry_id:value.reversesEntryId||null,_idempotency_key:value.idempotencyKey,
  });
  if(error?.code==="P0001"&&error.message?.includes("Idempotency key already used"))return apiError(409,"FINANCE_CONFLICT","This finance request key was already used with different details.");
  if(error?.code==="P0001"&&error.message?.includes("already reversed"))return apiError(409,"ALREADY_REVERSED","This entry has already been reversed.");
  if(error)return mapDatabaseError(error);
  return noStoreJson({data},{status:201});
}
