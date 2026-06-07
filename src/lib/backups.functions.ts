import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Auth-gated server fn for the "Create Now" button. Bypasses the public
// /api/public/hooks/backup endpoint (which is reserved for pg_cron).
export const createBackupNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Verify caller is an owner — only owners may trigger ad-hoc backups.
    const { data: roleRow, error: roleErr } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "owner")
      .maybeSingle();
    if (roleErr) throw new Error("role_check_failed");
    if (!roleRow) throw new Response("Forbidden", { status: 403 });

    // Per-user throttle: 10 backups per hour.
    const { consumeRateLimit, buildBucket } = await import("./rate-limit.server");
    const ok = await consumeRateLimit(
      buildBucket("backup.now", context.userId),
      10,
      60 * 60,
    );
    if (!ok) throw new Response("Too many requests", { status: 429 });


    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const XLSX = await import("xlsx");

    const TABLES = [
      "customers", "bikes", "rentals", "products", "product_sales", "repairs",
      "bookings", "battery_types", "cities", "locations", "profiles",
      "user_roles", "user_locations",
    ] as const;

    const wb = XLSX.utils.book_new();
    const summary: Array<{ table: string; rows: number; error?: string }> = [];
    for (const table of TABLES) {
      try {
        const { data, error } = await supabaseAdmin.from(table).select("*").limit(10000);
        if (error) throw error;
        const rows = data ?? [];
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ _empty: "no rows" }]);
        XLSX.utils.book_append_sheet(wb, ws, table.substring(0, 31));
        summary.push({ table, rows: rows.length });
      } catch (e: any) {
        summary.push({ table, rows: 0, error: e?.message ?? String(e) });
      }
    }
    const summaryWs = XLSX.utils.json_to_sheet(summary);
    XLSX.utils.book_append_sheet(wb, summaryWs, "_summary");

    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const filename = `backup-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}.xlsx`;
    const path = `${now.getUTCFullYear()}/${pad(now.getUTCMonth() + 1)}/${filename}`;

    const { error: upErr } = await supabaseAdmin.storage
      .from("backups")
      .upload(path, new Uint8Array(buf), {
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        upsert: true,
      });
    if (upErr) throw new Error("upload_failed");

    return { success: true, path, size: buf.byteLength, tables: summary.length };
  });
