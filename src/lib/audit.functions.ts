import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Отмена действия журнала: только владелец или босс CRM (проверка также в БД).
export const revertAuditLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ logId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: roleRow, error: roleErr } = await context.supabase
      .from("user_roles").select("role").eq("user_id", context.userId)
      .in("role", ["owner", "boss"]).limit(1).maybeSingle();
    if (roleErr) return { error: "Не удалось проверить права" };
    if (!roleRow) return { error: "Нет прав на отмену действий" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("revert_audit_as", { p_log_id: data.logId, p_actor: context.userId });
    if (error) return { error: error.message || "Не удалось откатить" };
    return { error: null as string | null };
  });
