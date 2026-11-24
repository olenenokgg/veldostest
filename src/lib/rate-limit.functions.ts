// Public server function used by the browser to gate sensitive actions
// (login, signup, uploads, etc). Server-side enforcement only; the client
// must call it before the protected action.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

type Action =
  | "auth.login"
  | "auth.signup"
  | "auth.reset"
  | "upload.docs"
  | "upload.image"
  | "search"
  | "contact";

const LIMITS: Record<Action, { max: number; windowSeconds: number }> = {
  "auth.login":   { max: 30, windowSeconds: 10 * 60 },  // 30 per 10 min
  "auth.signup":  { max: 3,  windowSeconds: 60 * 60 },  // 3 per hour
  "auth.reset":   { max: 5,  windowSeconds: 60 * 60 },  // 5 per hour
  "upload.docs":  { max: 30, windowSeconds: 60 * 60 },  // 30 per hour
  "upload.image": { max: 40, windowSeconds: 60 * 60 },  // 40 per hour
  "search":       { max: 60, windowSeconds: 60 },       // 60 per minute
  "contact":      { max: 5,  windowSeconds: 60 * 60 },  // 5 per hour
};

function isValidAction(a: string): a is Action {
  return Object.prototype.hasOwnProperty.call(LIMITS, a);
}

function sanitizeIdent(s: string): string {
  return s.replace(/[^a-zA-Z0-9_.:@-]/g, "_").slice(0, 80);
}

export const enforceRateLimit = createServerFn({ method: "POST" })
  .inputValidator((input: { action: string; identifier?: string }) => {
    const bad =
      !input ||
      typeof input.action !== "string" ||
      !isValidAction(input.action) ||
      (input.identifier !== undefined && typeof input.identifier !== "string") ||
      (typeof input.identifier === "string" && input.identifier.length > 320);
    if (bad) {
      // Fire-and-forget: do not block on logging.
      import("./security-log.server").then(({ logSecurityEvent }) =>
        logSecurityEvent({
          type: "payload.invalid",
          severity: "warn",
          route: "rate-limit.enforce",
          detail: `action=${typeof input?.action === "string" ? input.action.slice(0, 40) : "?"}`,
          status: 400,
        }),
      ).catch(() => {});
      throw new Response("Bad Request", { status: 400 });
    }
    const ident = typeof input.identifier === "string" ? input.identifier : "";
    return { action: input.action, identifier: sanitizeIdent(ident) };
  })
  .handler(async ({ data }) => {
    const { getClientIp, consumeRateLimit, buildBucket } = await import("./rate-limit.server");
    const { logSecurityEvent } = await import("./security-log.server");
    const request = getRequest();
    const ip = request ? getClientIp(request) : "unknown";
    const { max, windowSeconds } = LIMITS[data.action as Action];
    const bucket = buildBucket(data.action, ip, data.identifier || undefined);
    const ok = await consumeRateLimit(bucket, max, windowSeconds);
    if (!ok) {
      logSecurityEvent({
        type: "rate_limit.exceeded",
        severity: "warn",
        action: data.action,
        ip,
        identifier: data.identifier || undefined,
        status: 429,
      });
      // Auth-failure events for monitoring (rate limit is the proxy signal
      // for repeated bad attempts on login/signup/reset).
      if (data.action === "auth.login" || data.action === "auth.signup" || data.action === "auth.reset") {
        logSecurityEvent({
          type:
            data.action === "auth.login"
              ? "auth.login_failed"
              : data.action === "auth.signup"
                ? "auth.signup_failed"
                : "auth.reset_failed",
          severity: "warn",
          action: data.action,
          ip,
          identifier: data.identifier || undefined,
          detail: "burst_threshold_reached",
        });
      }
      // Safe, generic error. No internal details.
      throw new Response("Too many requests. Please try again later.", { status: 429 });
    }
    return { ok: true };
  });
