import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { getStarlineDevices, type StarlineDevice } from "@/lib/starline.functions";
import { useLocationCtx } from "@/lib/location-context";
import { MapPin, RefreshCcw } from "lucide-react";

export const Route = createFileRoute("/tracking")({
  head: () => ({ meta: [
    { title: "Трекеры StarLine — Veldos" },
    { name: "description", content: "Местоположение велосипедов по трекерам StarLine M13." },
    { property: "og:title", content: "Трекеры StarLine — Veldos" },
    { property: "og:description", content: "Местоположение велосипедов по трекерам StarLine M13." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><TrackingPage /></AppShell>,
});

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

function TrackingPage() {
  const fetchDevices = useServerFn(getStarlineDevices);
  const loc = useLocationCtx() as any;
  const [devices, setDevices] = useState<StarlineDevice[]>([]);
  const [bikes, setBikes] = useState<any[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [captcha, setCaptcha] = useState<{ sid: string; img: string }>();
  const [captchaCode, setCaptchaCode] = useState("");

  async function load(cap?: { captchaSid: string; captchaCode: string }) {
    setLoading(true); setError(undefined);
    try {
      let bq = (supabase.from("bikes") as any).select("id, model, serial_number, iot_module, status, location_id").is("deleted_at", null);
      if (loc?.locationId) bq = bq.eq("location_id", loc.locationId);
      const [res, b] = await Promise.all([fetchDevices({ data: cap ?? {} }), bq]);
      setDevices(res.devices); setError(res.error); setCaptcha(res.captcha); setCaptchaCode(""); setBikes(b.data ?? []);
    } catch (e: any) { setError(e?.message ?? "Ошибка"); }
    setLoading(false);
  }
  useEffect(() => { load(); }, [loc?.locationId]);

  const rows = useMemo(() => {
    const byKey = (dv: StarlineDevice) => {
      const keys = [digits(dv.imei), digits(dv.device_id)].filter((k) => k.length >= 6);
      return bikes.find((b) => { const m = digits(b.iot_module); return m.length >= 6 && keys.some((k) => m.includes(k) || k.includes(m)); });
    };
    const out = devices.map((d) => ({ d, bike: byKey(d) }));
    const s = q.trim().toLowerCase();
    return s ? out.filter((r) => `${r.d.alias} ${r.d.imei} ${r.bike?.serial_number} ${r.bike?.model}`.toLowerCase().includes(s)) : out;
  }, [devices, bikes, q]);
  const unlinked = rows.filter((r) => !r.bike).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Трекеры StarLine</h1>
        <Button onClick={() => load()} disabled={loading} variant="outline"><RefreshCcw className="mr-2 h-4 w-4" />Обновить</Button>
      </div>
      {error && <Card><CardContent className="pt-6 space-y-3">
        <p className="text-destructive">{error}</p>
        {captcha && (
          <div className="flex flex-wrap items-center gap-2">
            <img src={captcha.img} alt="Код с картинки" className="h-12 rounded border" />
            <Input className="max-w-[160px]" placeholder="Код с картинки" value={captchaCode} onChange={(e) => setCaptchaCode(e.target.value)} />
            <Button disabled={!captchaCode || loading} onClick={() => load({ captchaSid: captcha.sid, captchaCode })}>Войти</Button>
          </div>
        )}
      </CardContent></Card>}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Устройств: {devices.length}{unlinked ? ` · без привязки: ${unlinked}` : ""}</CardTitle>
          <Input className="max-w-xs" placeholder="Поиск" value={q} onChange={(e) => setQ(e.target.value)} />
        </CardHeader>
        <CardContent>
          {loading ? <p className="text-muted-foreground">Загрузка…</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-muted-foreground"><th className="py-2">Трекер</th><th>IMEI</th><th>Велосипед</th><th>Обновлено</th><th>Карта</th></tr></thead>
                <tbody>
                  {rows.map(({ d, bike }) => (
                    <tr key={d.device_id} className="border-t">
                      <td className="py-2">{d.alias || d.device_id}</td>
                      <td>{d.imei ?? "—"}</td>
                      <td>{bike ? `№${bike.serial_number} ${bike.model}` : <span className="text-muted-foreground">не привязан</span>}</td>
                      <td>{d.ts ? new Date(d.ts * 1000).toLocaleString("ru-RU") : "—"}</td>
                      <td>{d.lat && d.lng ? (
                        <a className="inline-flex items-center gap-1 text-primary underline" target="_blank" rel="noreferrer" href={`https://yandex.ru/maps/?pt=${d.lng},${d.lat}&z=17&l=map`}><MapPin className="h-4 w-4" />Открыть</a>
                      ) : "—"}</td>
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan={5} className="py-4 text-muted-foreground">Нет устройств</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
