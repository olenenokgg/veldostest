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

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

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

  return { path, size: buffer.byteLength, tables: summary.length };
}

function authorize(request: Request): boolean {
  // Requires a dedicated server-only secret. The Supabase anon key is shipped
  // to every browser and MUST NOT be used to gate this endpoint.
  const expected = process.env.BACKUP_WEBHOOK_SECRET ?? "";
  if (!expected || expected.length < 16) return false;
  const header = request.headers.get("x-backup-secret") ?? "";
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : "";
  return (
    (header.length > 0 && timingSafeEqualStr(header, expected)) ||
    (bearer.length > 0 && timingSafeEqualStr(bearer, expected))
  );
}

export const Route = createFileRoute("/api/public/hooks/backup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { logSecurityEvent } = await import("@/lib/security-log.server");
        const { getClientIp } = await import("@/lib/rate-limit.server");
        const ip = getClientIp(request);
        if (!authorize(request)) {
          logSecurityEvent({
            type: "webhook.invalid_signature",
            severity: "warn",
            route: "/api/public/hooks/backup",
            ip,
            status: 403,
          });
          return new Response("Forbidden", { status: 403 });
        }
        // Per-IP throttle: max 5 invocations per hour. Defends against
        // accidental loops and credential-leak abuse.
        try {
          const { consumeRateLimit, buildBucket } = await import(
            "@/lib/rate-limit.server"
          );
          const ok = await consumeRateLimit(
            buildBucket("hooks.backup", ip),
            5,
            60 * 60,
          );
          if (!ok) {
            logSecurityEvent({
              type: "rate_limit.exceeded",
              severity: "warn",
              action: "hooks.backup",
              route: "/api/public/hooks/backup",
              ip,
              status: 429,
            });
            return new Response("Too many requests", { status: 429 });
          }
        } catch (e) {
          console.error("rate_limit_check_failed", e);
        }
        try {
          const result = await runBackup();
          return new Response(JSON.stringify({ success: true, ...result }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (e: any) {
          logSecurityEvent({
            type: "edge.error",
            severity: "error",
            route: "/api/public/hooks/backup",
            ip,
            status: 500,
            detail: e?.message ?? "backup_failed",
          });
          // Do not leak internal error details to callers.
          return new Response(JSON.stringify({ success: false, error: "backup_failed" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
