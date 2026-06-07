// Structured server-side security logger.
// Emits one JSON line per event to stdout — collected by the platform log
// pipeline (use supabase--analytics_query / server-function-logs to read).
//
// NEVER pass passwords, tokens, full PII, or secrets to these helpers.
// Identifiers (emails, IPs) are masked before serialization.

type SecuritySeverity = "info" | "warn" | "error";

type SecurityEventType =
  | "auth.login_failed"
  | "auth.signup_failed"
  | "auth.reset_failed"
  | "auth.unauthorized"
  | "auth.forbidden"
  | "rate_limit.exceeded"
  | "payload.invalid"
  | "access.denied"
  | "edge.error"
  | "webhook.invalid_signature";

interface SecurityEvent {
  type: SecurityEventType;
  severity: SecuritySeverity;
  ip?: string;
  identifier?: string;
  action?: string;
  route?: string;
  detail?: string;
  status?: number;
}

function maskIp(ip: string | undefined): string | undefined {
  if (!ip || ip === "unknown") return ip;
  // IPv4: keep first two octets. IPv6: keep first two hextets.
  const v4 = ip.match(/^(\d{1,3}\.\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (v4) return `${v4[1]}.x.x`;
  const v6 = ip.match(/^([0-9a-fA-F]{1,4}:[0-9a-fA-F]{1,4}):/);
  if (v6) return `${v6[1]}::x`;
  return "x.x.x.x";
}

function maskIdentifier(id: string | undefined): string | undefined {
  if (!id) return id;
  const trimmed = id.trim();
  if (!trimmed) return undefined;
  // Email-ish → mask local part except first 2 chars.
  const at = trimmed.indexOf("@");
  if (at > 0) {
    const local = trimmed.slice(0, at);
    const domain = trimmed.slice(at + 1);
    const visible = local.slice(0, 2);
    return `${visible}${"*".repeat(Math.max(1, local.length - visible.length))}@${domain}`;
  }
  // Generic identifier: keep first 2 + last 2 chars.
  if (trimmed.length <= 4) return "***";
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

function truncate(s: string | undefined, max = 200): string | undefined {
  if (!s) return s;
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export function logSecurityEvent(event: SecurityEvent): void {
  const safe = {
    ts: new Date().toISOString(),
    kind: "security",
    type: event.type,
    severity: event.severity,
    ip: maskIp(event.ip),
    identifier: maskIdentifier(event.identifier),
    action: event.action,
    route: event.route,
    status: event.status,
    detail: truncate(event.detail, 200),
  };
  const line = JSON.stringify(safe);
  if (event.severity === "error") console.error(line);
  else if (event.severity === "warn") console.warn(line);
  else console.log(line);
}
