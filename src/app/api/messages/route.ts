import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";

export const dynamic="force-dynamic";
const uuid=z.string().uuid();
const sendSchema=z.object({projectId:uuid,body:z.string().trim().min(1).max(4000),idempotencyKey:uuid}).strict();

export async function GET(request:Request){
  const auth=await getAuthenticatedContext();if("response" in auth)return auth.response;
  const url=new URL(request.url),projectId=url.searchParams.get("projectId"),page=url.searchParams.get("page")||"0";
  if(!projectId||!uuid.safeParse(projectId).success)return apiError(400,"INVALID_PROJECT_ID","Choose a valid project.");
  if(!/^\d+$/.test(page)||Number(page)>100000)return apiError(400,"INVALID_PAGE","Choose a valid messages page.");
  const offset=Number(page)*100;
  const {data,error}=await auth.context.supabase.from("project_messages")
    .select("id, project_id, author_membership_id, sender_name, body, created_at")
    .eq("project_id",projectId).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+99);
  if(error)return mapDatabaseError(error);
  return noStoreJson({data:data??[]});
}

export async function POST(request:Request){
  const auth=await getAuthenticatedContext();if("response" in auth)return auth.response;
  let payload:unknown;try{payload=await request.json()}catch{return apiError(400,"INVALID_JSON","Send a valid message.")}
  const parsed=sendSchema.safeParse(payload);if(!parsed.success)return apiError(400,"VALIDATION_ERROR","Enter a message up to 4,000 characters.");
  const {data,error}=await auth.context.supabase.rpc("send_project_message",{
    _project_id:parsed.data.projectId,_body:parsed.data.body,_idempotency_key:parsed.data.idempotencyKey,
  });
  if(error)return mapDatabaseError(error);
  return noStoreJson({data},{status:201});
}
