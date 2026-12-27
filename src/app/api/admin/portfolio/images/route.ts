import { apiError, getAuthenticatedContext, noStoreJson } from "@/lib/auth/server";
export async function POST(request:Request) {
  const auth=await getAuthenticatedContext(); if("response" in auth) return auth.response;
  if(!["super_admin","project_manager"].includes(auth.context.membership.role)) return apiError(403,"FORBIDDEN","Only project leadership can upload portfolio images.");
  const length=Number(request.headers.get("content-length"));
  if(Number.isFinite(length)&&length>10_500_000) return apiError(413,"IMAGE_TOO_LARGE","Use an image under 10 MB.");
  if(!request.body)return apiError(400,"INVALID_IMAGE","Choose an image.");
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>10_500_000){await reader.cancel();return apiError(413,"IMAGE_TOO_LARGE","Use an image under 10 MB.")}chunks.push(value)}
  const body=new Uint8Array(total);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength}
  const form=await new Request(request.url,{method:"POST",headers:{"content-type":request.headers.get("content-type")||""},body}).formData(); const file=form.get("file");
  if(!(file instanceof File) || !["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>10_000_000 || file.size===0) return apiError(400,"INVALID_IMAGE","Use a JPG, PNG or WebP under 10 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const jpg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
  const png=bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47;
  const webp=String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  if(!({"image/jpeg":jpg,"image/png":png,"image/webp":webp} as Record<string,boolean>)[file.type]) return apiError(400,"INVALID_IMAGE","Image content does not match its format.");
  const ext=file.type==="image/jpeg"?"jpg":file.type==="image/png"?"png":"webp";
  const path=`${auth.context.membership.organization_id}/${crypto.randomUUID()}.${ext}`;
  const {error}=await auth.context.supabase.storage.from("portfolio-drafts").upload(path,bytes,{contentType:file.type,upsert:false});
  if(error) return apiError(503,"UPLOAD_FAILED","The image could not be uploaded.");
  const {data}=await auth.context.supabase.storage.from("portfolio-drafts").createSignedUrl(path,3600);
  return noStoreJson({url:`draft:${path}`,previewUrl:data?.signedUrl??null},{status:201});
}
export async function GET(request:Request) {
  const auth=await getAuthenticatedContext(); if("response" in auth) return auth.response;
  if(!["super_admin","project_manager"].includes(auth.context.membership.role)) return apiError(403,"FORBIDDEN","Only project leadership can view portfolio drafts.");
  const path=new URL(request.url).searchParams.get("path")||"";
  if(!path.startsWith(`${auth.context.membership.organization_id}/`) || !/^[a-f0-9-]+\/[a-f0-9-]+\.(jpg|png|webp)$/.test(path)) return apiError(400,"INVALID_PATH","Invalid draft image.");
  const {data,error}=await auth.context.supabase.storage.from("portfolio-drafts").createSignedUrl(path,3600);
  if(error) return apiError(404,"NOT_FOUND","Draft image unavailable.");
  return noStoreJson({url:data.signedUrl});
}
