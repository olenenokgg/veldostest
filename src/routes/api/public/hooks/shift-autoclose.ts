import { createFileRoute } from "@tanstack/react-router";

function safeEq(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Ежедневное автоматическое сохранение отчёта за смену по каждому пункту (23:59 МСК).
// Идемпотентно: если отчёт за день уже есть — повторно не создаётся.
export const Route = createFileRoute("/api/public/hooks/shift-autoclose")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const admin = supabaseAdmin as any;
        const got = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
        const { data: tok } = await admin.from("cron_tokens").select("token").eq("name", "shift_autoclose").maybeSingle();
        if (!tok?.token || !safeEq(got, tok.token)) return new Response("Forbidden", { status: 403 });

        const { computeShift, computeCashBalance, moscowDayStart } = await import("@/lib/shift-report");
        const { date, fromIso } = moscowDayStart();
        const toIso = new Date().toISOString();
        const { data: locs } = await admin.from("locations").select("id");
        const done: string[] = [];
        for (const l of locs ?? []) {
          const { data: exists } = await admin.from("shift_reports").select("id").eq("location_id", l.id).eq("report_date", date).limit(1);
          if (exists?.length) continue;
          const shift = await computeShift(l.id, fromIso, toIso, admin);
          const { balance } = await computeCashBalance(l.id, admin);
          const { error } = await admin.from("shift_reports").insert({
            location_id: l.id, report_date: date, data: shift, revenue: shift.revenue, cash_balance: balance,
          });
          if (!error) done.push(l.id);
        }
        return Response.json({ ok: true, date, created: done.length });
      },
    },
  },
});
