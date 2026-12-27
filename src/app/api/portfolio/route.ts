import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { apiError, noStoreJson } from "@/lib/auth/server";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const config = getSupabaseConfig();
  if (!config) return apiError(503, "NOT_CONFIGURED", "Portfolio is unavailable.");
  const client = createClient(config.url, config.publishableKey, { auth: { persistSession: false } });
  const slug = new URL(request.url).searchParams.get("slug");
  let query = client.from("portfolio_projects").select("id,slug,title,category,location,year,status_label,services_delivered,description,hero_image,gallery_images,is_featured,is_published").eq("is_published", true).order("created_at", { ascending: false });
  if (slug) query = query.eq("slug", slug);
  const { data, error } = await query;
  if (error) return apiError(503, "PORTFOLIO_UNAVAILABLE", "Portfolio could not be loaded.");
  return noStoreJson({ data: data ?? [] });
}
