// Server-only rate limit helper. Backed by public.consume_rate_limit RPC.
// Do not import from client code (filename ends with .server.ts -> blocked).
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Resolve the real client IP behind a CDN/proxy.
// Priority: cf-connecting-ip (set only by Cloudflare on the connecting edge)
// → true-client-ip → first entry of x-forwarded-for → x-real-ip.
// We only trust the FIRST hop of XFF — later hops are attacker-controlled.
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-fA-F:]+$/;
function isIp(s: string): boolean {
  return IPV4.test(s) || (s.includes(":") && IPV6.test(s));
}

export function getClientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf && isIp(cf.trim())) return cf.trim();
  const tci = request.headers.get("true-client-ip");
  if (tci && isIp(tci.trim())) return tci.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]!.trim();
    if (isIp(first)) return first;
  }
  const real = request.headers.get("x-real-ip");
  if (real && isIp(real.trim())) return real.trim();
  return "unknown";
}

function sanitize(part: string): string {
  return part.replace(/[^a-zA-Z0-9_.:@-]/g, "_").slice(0, 80);
}

export async function consumeRateLimit(
  bucket: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin.rpc("consume_rate_limit" as any, {
      _bucket: bucket.slice(0, 200),
      _max: max,
      _window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rate_limit_rpc_error", error.message);
      // Fail-open on infrastructure error to avoid breaking normal usage.
      return true;
    }
    return data === true;
  } catch (e) {
    console.error("rate_limit_exception", e);
    return true;
  }
}

export function buildBucket(action: string, ...parts: Array<string | undefined | null>): string {
  return [sanitize(action), ...parts.filter(Boolean).map((p) => sanitize(String(p)))].join(":");
}
