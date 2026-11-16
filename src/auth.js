import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const ACCOUNTS = {
  xf_sales01: { name: "销售人员 1", role: "销售", email: "xf_sales01@example.com" },
  xf_sales02: { name: "销售人员 2", role: "销售", email: "xf_sales02@example.com" },
  xf_sales03: { name: "销售人员 3", role: "销售", email: "xf_sales03@example.com" },
  xf_finance01: { name: "财务人员 1", role: "财务", email: "xf_finance01@example.com" },
  xf_admin01: { name: "管理人员 1", role: "管理", email: "xf_admin01@example.com" },
  xf_admin02: { name: "管理人员 2", role: "管理", email: "xf_admin02@example.com" }
};

export const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_ANON_KEY.startsWith("YOUR_");
export const supabase = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

export async function validSession() {
  if (!supabase) return null;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    await supabase.auth.signOut();
    return null;
  }
  return sessionData.session;
}
