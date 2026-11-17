import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type StarlineDevice = {
  device_id: string;
  alias: string;
  imei: string | null;
  lat: number | null;
  lng: number | null;
  ts: number | null;
  online: boolean | null;
  battery: number | null;
};

async function sha1(s: string) {
  const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function getJson(url: string, init?: RequestInit) {
  const r = await fetch(url, init);
  const j: any = await r.json().catch(() => null);
  return { r, j };
}

export const getStarlineDevices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ devices: StarlineDevice[]; error?: string }> => {
    const { data: roles } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    const allowed = (roles ?? []).some((r: any) => ["owner", "boss", "manager"].includes(r.role));
    if (!allowed) return { devices: [], error: "Нет доступа" };

    const appId = process.env["STARLINE_APP_ID"];
    const secret = process.env["STARLINE_APP_SECRET"];
    const login = process.env["STARLINE_LOGIN"];
    const pass = process.env["STARLINE_PASSWORD"];
    if (!appId || !secret || !login || !pass) return { devices: [], error: "Не заданы данные StarLine" };

    try {
      const { md5 } = await import("js-md5");
      const c = await getJson(`https://id.starline.ru/apiV3/application/getCode?appId=${encodeURIComponent(appId)}&secret=${md5(secret)}`);
      const code = c.j?.desc?.code;
      if (!code) { console.error("starline getCode", c.j); return { devices: [], error: "StarLine: неверный код или секрет приложения" }; }
      const t = await getJson(`https://id.starline.ru/apiV3/application/getToken?appId=${encodeURIComponent(appId)}&secret=${md5(secret + code)}`);
      const appToken = t.j?.desc?.token;
      if (!appToken) { console.error("starline getToken", t.j); return { devices: [], error: "StarLine: не удалось получить токен приложения" }; }
      const form = new URLSearchParams({ login, pass: await sha1(pass) });
      const l = await getJson("https://id.starline.ru/apiV3/user/login", {
        method: "POST", headers: { token: appToken, "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString(),
      });
      const userToken = l.j?.desc?.user_token;
      const userId = l.j?.desc?.id;
      if (!userToken) { console.error("starline login", l.j); return { devices: [], error: "StarLine: неверный логин/пароль или нужен код подтверждения" }; }
      const a = await fetch("https://developer.starline.ru/json/v2/auth.slid", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slid_token: userToken }),
      });
      const setCookie = a.headers.get("set-cookie") ?? "";
      const slnet = /slnet=([^;]+)/.exec(setCookie)?.[1];
      const uid = userId ?? ((await a.json().catch(() => null)) as any)?.user_id;
      if (!slnet || !uid) return { devices: [], error: "StarLine: ошибка авторизации" };
      const d = await getJson(`https://developer.starline.ru/json/v3/user/${uid}/data`, { headers: { Cookie: `slnet=${slnet}` } });
      const list: any[] = d.j?.user_data?.devices ?? [];
      return {
        devices: list.map((x) => ({
          device_id: String(x.device_id ?? ""),
          alias: String(x.alias ?? ""),
          imei: x.imei ? String(x.imei) : null,
          lat: x.position?.y ?? null,
          lng: x.position?.x ?? null,
          ts: x.position?.ts ?? null,
          online: x.status != null ? x.status === 1 : null,
          battery: x.common?.battery ?? x.common?.mayak_temp ?? null,
        })),
      };
    } catch (e) {
      console.error("starline", e);
      return { devices: [], error: "StarLine недоступен" };
    }
  });
