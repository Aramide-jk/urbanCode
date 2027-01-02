import { z } from "zod";
import { apiError, getAuthenticatedContext, mapDatabaseError, noStoreJson } from "@/lib/auth/server";
const schema = z.object({
  id: z.string().uuid().optional(), title: z.string().trim().min(2).max(120),
  category: z.enum(["Residential","Commercial","Healthcare","Estate","Renovation","Interiors"]),
  location: z.string().trim().min(2).max(180), year: z.coerce.number().int().min(1900).max(2200),
  statusLabel: z.string().trim().min(2).max(100), servicesDelivered: z.string().trim().min(2).max(500),
  description: z.string().trim().max(5000), heroImage: z.string().max(500).nullable(),
  galleryImages: z.array(z.string().max(500)).max(24), isFeatured: z.boolean(), isPublished: z.boolean(),
}).strict();
async function admin() {
  const auth = await getAuthenticatedContext();
  if ("response" in auth) return auth;
  if (!["super_admin","project_manager"].includes(auth.context.membership.role))
    return { response: apiError(403,"FORBIDDEN","Only project leadership can manage public work.") };
  return auth;
}
export async function GET() {
  const auth = await admin(); if ("response" in auth) return auth.response;
  const { data,error } = await auth.context.supabase.from("portfolio_projects").select("*").eq("organization_id",auth.context.membership.organization_id).order("created_at",{ascending:false});
  if (error) return mapDatabaseError(error);
  return noStoreJson({data:data??[]});
}
export async function POST(request:Request) {
  const auth = await admin(); if ("response" in auth) return auth.response;
  let body:unknown; try { body=await request.json(); } catch { return apiError(400,"INVALID_JSON","Send valid project details."); }
  const parsed=schema.safeParse(body); if(!parsed.success) return apiError(400,"VALIDATION_ERROR","Review the portfolio fields.");
  const p=parsed.data;
  const context=auth.context;
  const valid=(value:string)=>{if(value.startsWith(`draft:${context.membership.organization_id}/`))return true;try{const url=new URL(value);return url.protocol==="https:"&&url.hostname===new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||"").hostname&&url.pathname.startsWith("/storage/v1/object/public/portfolio-images/")}catch{return false}};
  if((p.heroImage&&!valid(p.heroImage))||p.galleryImages.some(value=>!valid(value)))return apiError(400,"INVALID_IMAGE","Use images uploaded to the portfolio.");
  if(p.isPublished&&!p.heroImage)return apiError(400,"COVER_REQUIRED","Add a cover image before publishing.");
  async function publishImage(value:string){
    if(!value.startsWith("draft:"))return value;
    const path=value.slice(6);
    const {data,error}=await context.supabase.storage.from("portfolio-drafts").download(path);
    if(error||!data)throw Error("Draft image unavailable");
    const output=`${context.membership.organization_id}/${crypto.randomUUID()}.${path.split(".").pop()}`;
    const {error:uploadError}=await context.supabase.storage.from("portfolio-images").upload(output,await data.arrayBuffer(),{contentType:data.type,upsert:false});
    if(uploadError)throw Error("Could not publish image");
    return context.supabase.storage.from("portfolio-images").getPublicUrl(output).data.publicUrl;
  }
  let hero=p.heroImage,gallery=p.galleryImages;
  if(p.isPublished){try{gallery=await Promise.all(gallery.map(publishImage));hero=p.heroImage?await publishImage(p.heroImage):null}catch{return apiError(503,"PUBLISH_FAILED","Images could not be published. Try again.")}}
  const publicPrefix=`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio-images/`;
  const publicPath=(value:string)=>value.startsWith(publicPrefix)?decodeURIComponent(value.slice(publicPrefix.length)):null;
  const retiredPaths=new Set<string>();
  let previous:{hero_image:string|null;gallery_images:string[];pending_image_removals:string[]}|null=null;
  if(p.id){
    const {data,error}=await context.supabase.from("portfolio_projects")
      .select("hero_image,gallery_images,pending_image_removals")
      .eq("id",p.id).eq("organization_id",context.membership.organization_id).maybeSingle();
    if(error)return mapDatabaseError(error);
    if(!data)return apiError(404,"NOT_FOUND","Portfolio project not found.");
    previous=data;
  }
  if(p.id&&!p.isPublished){
    async function returnToDraft(value:string){
      const path=publicPath(value);if(!path)return value;
      const {data,error}=await context.supabase.storage.from("portfolio-images").download(path);
      if(error||!data)throw Error("Published image unavailable");
      const draftPath=`${context.membership.organization_id}/${crypto.randomUUID()}.${path.split(".").pop()}`;
      const {error:uploadError}=await context.supabase.storage.from("portfolio-drafts").upload(draftPath,await data.arrayBuffer(),{contentType:data.type,upsert:false});
      if(uploadError)throw Error("Could not protect image");
      retiredPaths.add(path);
      return `draft:${draftPath}`;
    }
    try { gallery=await Promise.all(gallery.map(returnToDraft));hero=hero?await returnToDraft(hero):null; }
    catch { return apiError(503,"UNPUBLISH_FAILED","Images could not be moved to private storage. Try again."); }
  }
  const values={title:p.title,category:p.category,location:p.location,year:p.year,status_label:p.statusLabel,services_delivered:p.servicesDelivered,description:p.description,hero_image:hero,gallery_images:gallery,is_featured:p.isFeatured,is_published:p.isPublished};
  if (p.id) {
    const newPublicPaths=new Set([hero,...gallery].filter((value):value is string=>Boolean(value)).map(publicPath).filter((value):value is string=>Boolean(value)));
    for(const value of [previous?.hero_image,...(previous?.gallery_images||[])]){
      const path=value?publicPath(value):null;
      if(path&&!newPublicPaths.has(path))retiredPaths.add(path);
    }
    for(const path of previous?.pending_image_removals||[])retiredPaths.add(path);
    const {data,error}=await auth.context.supabase.from("portfolio_projects").update({...values,pending_image_removals:[...retiredPaths]}).eq("id",p.id).eq("organization_id",auth.context.membership.organization_id).select("*").single();
    if(error) return mapDatabaseError(error);
    if(retiredPaths.size){
      const {error:removeError}=await context.supabase.storage.from("portfolio-images").remove([...retiredPaths]);
      if(removeError)return apiError(503,"IMAGE_REMOVAL_FAILED","The project was saved, but an old public image could not be removed. Retry saving to complete cleanup.");
      await context.supabase.from("portfolio_projects").update({pending_image_removals:[]}).eq("id",p.id).eq("organization_id",context.membership.organization_id);
    }
    return noStoreJson({data});
  }
  const slug=`${p.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")}-${crypto.randomUUID().slice(0,8)}`;
  const {data,error}=await auth.context.supabase.from("portfolio_projects").insert({...values,slug,organization_id:auth.context.membership.organization_id}).select("*").single();
  if(error) return mapDatabaseError(error); return noStoreJson({data},{status:201});
}
