import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m as { default?: ServerEntry }).default ?? (m as unknown as ServerEntry),
    );
  }
  return serverEntryPromise;
}

function brandedErrorResponse(): Response {
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

// Path patterns that are safe to cache aggressively at the CDN edge.
// Hashed assets emitted by Vite live under /assets/ or /_build/ and are
// content-addressable, so they can be immutable for a year.
const IMMUTABLE_ASSET_RE =
  /\.(?:js|mjs|css|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|map)$/i;
const IMMUTABLE_PATH_RE = /^\/(?:assets|_build|__l5e|build|static)\//;

function applyCacheHeaders(headers: Headers, url: URL, status: number): void {
  // Never cache error responses.
  if (status >= 400) {
    headers.set("Cache-Control", "no-store");
    return;
  }
  const path = url.pathname;
  // API + server function endpoints must never be cached by the CDN.
  if (path.startsWith("/api/") || path.startsWith("/_serverFn/")) {
    headers.set("Cache-Control", "no-store");
    return;
  }
  // Hashed static assets: immutable for 1 year.
  if (IMMUTABLE_PATH_RE.test(path) || (IMMUTABLE_ASSET_RE.test(path) && !path.endsWith(".html"))) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    return;
  }
  const ct = headers.get("content-type") ?? "";
  if (ct.includes("text/html")) {
    // HTML must not be cached; stale shells can preserve broken auth/loading code.
    if (!headers.has("Cache-Control")) {
      headers.set("Cache-Control", "no-store, max-age=0, must-revalidate");
    }
    // Ensure CDN keyed by accept-encoding only — never on cookies/auth.
    if (!headers.has("Vary")) headers.set("Vary", "Accept-Encoding");
  }
}

function addSecurityHeaders(response: Response, url?: URL): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
  );
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; " +
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.gpteng.co; " +
      "style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' https: data: blob:; " +
      "connect-src 'self' https: wss:; " +
      "font-src 'self' https://cdn.gpteng.co data:; " +
      "object-src 'self' blob:; " +
      "frame-src 'self' blob:; " +
      "frame-ancestors 'none'; " +
      "base-uri 'self'; " +
      "form-action 'self';",
  );
  if (headers.has("content-type") && headers.get("content-type")!.includes("text/html")) {
    // Only set HSTS on HTML responses to avoid polluting API/binary responses.
    headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  if (url) applyCacheHeaders(headers, url, response.status);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isCatastrophicSsrErrorBody(body: string, responseStatus: number): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return false;
  }

  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return false;
  }

  const fields = payload as Record<string, unknown>;
  const expectedKeys = new Set(["message", "status", "unhandled"]);
  if (!Object.keys(fields).every((key) => expectedKeys.has(key))) {
    return false;
  }

  return (
    fields.unhandled === true &&
    fields.message === "HTTPError" &&
    (fields.status === undefined || fields.status === responseStatus)
  );
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isCatastrophicSsrErrorBody(body, response.status)) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return brandedErrorResponse();
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    let url: URL | undefined;
    try {
      url = new URL(request.url);
    } catch {
      // Ignore malformed request URLs; the fallback page still renders.
    }
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      return addSecurityHeaders(normalized, url);
    } catch (error) {
      try {
        const { logSecurityEvent } = await import("./lib/security-log.server");
        logSecurityEvent({
          type: "edge.error",
          severity: "error",
          route: url?.pathname,
          status: 500,
          detail: error instanceof Error ? error.message : String(error),
        });
      } catch {
        console.error(error);
      }
      return addSecurityHeaders(brandedErrorResponse(), url);
    }
  },
};
