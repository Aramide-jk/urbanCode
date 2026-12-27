import { DetailWrapper } from "@/libs";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { notFound } from "next/navigation";

interface IProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDetailPage({ params }: IProps) {
  const { id } = await params;
  const config=getSupabaseConfig(); if(!config) notFound();
  const supabase=createClient(config.url,config.publishableKey,{auth:{persistSession:false}});
  const {data}=await supabase.from("portfolio_projects").select("slug,title,category,location,year,status_label,services_delivered,description,hero_image,gallery_images").eq("slug",id).eq("is_published",true).maybeSingle();
  if(!data) notFound();
  return <DetailWrapper project={data} />;
}
