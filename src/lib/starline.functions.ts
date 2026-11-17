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

const SLNET = "https://developer.starline.ru";

async function fetchDevicesWith(slnet: string, uid: string) {
  const d = await getJson(`${SLNET}/json/v2/user/${uid}/user_info`, { headers: { Cookie: `slnet=${slnet}` } });
  if (Array.isArray(d.j?.devices)) return d.j.devices;
  const v3 = await getJson(`${SLNET}/json/v3/user/${uid}/data`, { headers: { Cookie: `slnet=${slnet}` } });
  if (Array.isArray(v3.j?.user_data?.devices)) return v3.j.user_data.devices;
  console.error("starline devices", d.r.status, JSON.stringify(d.j)?.slice(0, 300), v3.r.status, JSON.stringify(v3.j)?.slice(0, 300));
  return null;
}

async function slidToSlnet(userToken: string) {
  const a = await fetch(`${SLNET}/json/v2/auth.slid`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slid_token: userToken }),
  });
  const slnet = /slnet=([^;]+)/.exec(a.headers.get("set-cookie") ?? "")?.[1];
  const body: any = await a.json().catch(() => null);
  return slnet && body?.user_id ? { slnet, uid: String(body.user_id) } : null;
}

export const getStarlineDevices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { captchaSid?: string; captchaCode?: string } | undefined) => d ?? {})
  .handler(async ({ data, context }): Promise<{ devices: StarlineDevice[]; error?: string; captcha?: { sid: string; img: string } }> => {
    const { data: roles } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    const allowed = (roles ?? []).some((r: any) => ["owner", "boss", "manager"].includes(r.role));
    if (!allowed) return { devices: [], error: "Нет доступа" };

    const appId = process.env["STARLINE_APP_ID"];
    const secret = process.env["STARLINE_APP_SECRET"];
    const login = process.env["STARLINE_LOGIN"];
    const pass = process.env["STARLINE_PASSWORD"];
    if (!appId || !secret || !login || !pass) return { devices: [], error: "Не заданы данные StarLine" };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin.from("starline_session" as any) as any;
    const save = (row: Record<string, string>) =>
      (supabaseAdmin.from("starline_session" as any) as any).upsert({ id: 1, ...row, updated_at: new Date().toISOString() });

    try {
      const { data: cached } = await db.select("*").eq("id", 1).maybeSingle();
      let list: any[] | null = null;
      if (cached?.slnet && cached?.user_id) list = await fetchDevicesWith(cached.slnet, cached.user_id);
      if (!list && cached?.user_token) {
        const s2 = await slidToSlnet(cached.user_token);
        if (s2) { list = await fetchDevicesWith(s2.slnet, s2.uid); if (list) await save({ slnet: s2.slnet, user_id: s2.uid }); }
      }
      if (!list) {
        const { md5 } = await import("js-md5");
        const c = await getJson(`https://id.starline.ru/apiV3/application/getCode?appId=${encodeURIComponent(appId)}&secret=${md5(secret)}`);
        const code = c.j?.desc?.code;
        if (!code) { console.error("starline getCode", c.j); return { devices: [], error: "StarLine: неверный код или секрет приложения" }; }
        const t = await getJson(`https://id.starline.ru/apiV3/application/getToken?appId=${encodeURIComponent(appId)}&secret=${md5(secret + code)}`);
        const appToken = t.j?.desc?.token;
        if (!appToken) { console.error("starline getToken", t.j); return { devices: [], error: "StarLine: не удалось получить токен приложения" }; }
        const form = new URLSearchParams({ login, pass: await sha1(pass) });
        if (data.captchaSid && data.captchaCode) { form.set("captchaSid", data.captchaSid); form.set("captchaCode", data.captchaCode); }
        const l = await getJson("https://id.starline.ru/apiV3/user/login", {
          method: "POST", headers: { token: appToken, "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString(),
        });
        const userToken = l.j?.desc?.user_token;
        if (!userToken) {
          if (l.j?.desc?.captchaSid) return { devices: [], error: "StarLine просит ввести код с картинки", captcha: { sid: l.j.desc.captchaSid, img: l.j.desc.captchaImg } };
          console.error("starline login", l.j);
          return { devices: [], error: "StarLine: неверный логин/пароль или нужен код подтверждения" };
        }
        const s3 = await slidToSlnet(userToken);
        if (!s3) return { devices: [], error: "StarLine: ошибка авторизации" };
        list = await fetchDevicesWith(s3.slnet, s3.uid);
        await save({ slnet: s3.slnet, user_id: s3.uid, user_token: userToken });
        if (!list) return { devices: [], error: "StarLine: не удалось получить устройства" };
      }
      return {
        devices: list.map((x) => ({
          device_id: String(x.device_id ?? ""),
          alias: String(x.alias ?? ""),
          imei: x.imei ? String(x.imei) : x.device_id ? String(x.device_id) : null,
          lat: x.position?.x ?? null,
          lng: x.position?.y ?? null,
          ts: x.position?.ts ?? null,
          online: x.status != null ? x.status === 1 : null,
          battery: typeof x.battery === "number" ? x.battery : null,
        })),
      };
    } catch (e) {
      console.error("starline", e);
      return { devices: [], error: "StarLine недоступен" };
    }
  });
