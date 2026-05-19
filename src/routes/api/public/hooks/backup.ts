import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import * as XLSX from "xlsx";

const TABLES = [
  "customers",
  "bikes",
  "rentals",
  "products",
  "product_sales",
  "repairs",
  "bookings",
  "battery_types",
  "cities",
  "locations",
  "profiles",
  "user_roles",
  "user_locations",
] as const;

async function buildBackup() {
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
  return { buffer: buf, summary };
}

async function runBackup() {
  const { buffer, summary } = await buildBackup();
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const filename = `backup-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}.xlsx`;
  const path = `${now.getUTCFullYear()}/${pad(now.getUTCMonth() + 1)}/${filename}`;

  const { error: upErr } = await supabaseAdmin.storage
    .from("backups")
    .upload(path, new Uint8Array(buffer), {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      upsert: true,
    });
  if (upErr) throw upErr;

  return { path, summary, size: buffer.byteLength };
}

export const Route = createFileRoute("/api/public/hooks/backup")({
  server: {
    handlers: {
      POST: async () => {
        try {
          const result = await runBackup();
          return new Response(JSON.stringify({ success: true, ...result }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (e: any) {
          console.error("backup failed:", e);
          return new Response(JSON.stringify({ success: false, error: e?.message ?? String(e) }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
      GET: async () => {
        try {
          const result = await runBackup();
          return new Response(JSON.stringify({ success: true, ...result }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (e: any) {
          return new Response(JSON.stringify({ success: false, error: e?.message ?? String(e) }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
