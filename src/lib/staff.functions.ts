import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Returns { userId: email } map. Only owners may call.
export const getStaffEmails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roleRow, error: roleErr } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .in("role", ["owner", "boss"])
      .limit(1)
      .maybeSingle();
    if (roleErr) throw new Error("role_check_failed");
    if (!roleRow) throw new Response("Forbidden", { status: 403 });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const map: Record<string, string> = {};
    let page = 1;
    // Paginate through auth users (default 50/page).
    while (page < 20) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw new Error("list_users_failed");
      for (const u of data.users) {
        if (u.email) map[u.id] = u.email;
      }
      if (data.users.length < 200) break;
      page++;
    }
    return map;
  });
