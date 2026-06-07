# Cloudflare / CDN / WAF — настройка для продакшена

## Что уже сделано в коде

- **Cache-Control** выставляется в `src/server.ts`:
  - `/assets/*`, `/_build/*`, `/__l5e/*` и файлы с хешем (`.js/.css/.woff2/.png/...`) → `public, max-age=31536000, immutable`
  - HTML → `public, max-age=0, must-revalidate, s-maxage=60, stale-while-revalidate=86400` + `Vary: Accept-Encoding`
  - `/api/*` и `/_serverFn/*` → `no-store`
  - 4xx/5xx → `no-store`
- **Real client IP** (`src/lib/rate-limit.server.ts`): приоритет `CF-Connecting-IP` → `True-Client-IP` → первый IP из `X-Forwarded-For` → `X-Real-IP`. Доверяем только первому хопу, валидируем формат IPv4/IPv6.
- **Server-side rate limit** (Postgres `consume_rate_limit` RPC) на чувствительных действиях:
  - `auth.login` — 8 / 15 мин
  - `auth.signup` — 3 / час
  - `auth.reset` — 5 / час
  - `upload.docs` — 30 / час, `upload.image` — 40 / час
  - `search` — 60 / мин, `contact` — 5 / час
  - `hooks.backup` — 5 / час per IP
- **Security headers** (CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy) — выставляются в `src/server.ts`.
- **Security logging** событий `rate_limit.exceeded`, `auth.*_failed`, `webhook.invalid_signature`, `edge.error`.

## Что нужно включить вручную в Cloudflare

### 1. DNS / Proxy
- Все A/AAAA/CNAME записи приложения — **через прокси** (оранжевое облако).
- SSL/TLS режим: **Full (strict)**.
- Edge Certificates → **Always Use HTTPS = On**, **Min TLS Version = 1.2**, **TLS 1.3 = On**, **Automatic HTTPS Rewrites = On**, **HSTS = On** (`max-age >= 6 months`, includeSubDomains, preload — совпадает с заголовком из кода).
- **Opportunistic Encryption, 0-RTT** = On.

### 2. Кэширование
- Caching → Configuration → **Browser Cache TTL = Respect Existing Headers**.
- **Tiered Cache = On** (Smart Tiered Cache).
- **Cache Rules** (новый движок, не Page Rules):
  - Rule 1 — статика:
    - If: `URI Path` matches `^/(assets|_build|__l5e|build|static)/` **или** `URI Path` ends with `.js .mjs .css .woff .woff2 .ttf .otf .png .jpg .jpeg .gif .webp .avif .svg .ico .mp4 .webm .map`
    - Then: Cache eligibility = **Eligible for cache**, Edge TTL = **Use cache-control header** (или 1 год), Browser TTL = Respect origin.
  - Rule 2 — API/serverFn никогда не кэшировать:
    - If: `URI Path` starts with `/api/` или `/_serverFn/`
    - Then: **Bypass cache**.
  - Rule 3 — HTML:
    - If: остальное и `Content-Type` contains `text/html`
    - Then: Edge TTL = **Respect origin**, Cache Reserve = On (опционально).
- **Cache Key**: НЕ включать `Cookie` и `Authorization` в ключ.

### 3. Compression / оптимизация
- **Brotli = On**, **Early Hints = On**, **HTTP/2 = On**, **HTTP/3 (QUIC) = On**.
- Speed → Optimization → **Auto Minify** можно НЕ включать (Vite уже минифицирует).

### 4. WAF
- Security → WAF → **Managed Rules**: включить
  - *Cloudflare Managed Ruleset*
  - *Cloudflare OWASP Core Ruleset* (Paranoia Level 1, action = Block для score >= 40)
- **Custom rules** (рекомендуемые):
  - Block `cf.threat_score gt 20` для путей `^/api/|^/_serverFn/`.
  - Managed Challenge для `http.request.uri.path eq "/auth"` and `http.request.method eq "POST"` and `rate(10m) > 20`.
  - Block requests без User-Agent на `/api/public/hooks/*`.
- **Security Level** = Medium (или High для строгого режима).
- **Bot Fight Mode = On** (или Super Bot Fight Mode на платных тарифах: Definitely automated = Block, Likely automated = Managed Challenge).

### 5. Rate Limiting Rules (Cloudflare-level — дополнительно к нашему server-side)
- **Login**: `(http.request.uri.path eq "/auth")` AND method POST → 10 req / 1 min per IP → Block 10 min.
- **ServerFn auth**: путь содержит `enforceRateLimit` / `_serverFn` → 60 req / 1 min per IP → Managed Challenge.
- **Search**: путь `/catalog` / `/shop` с query → 120 req / 1 min per IP → Challenge.
- **Webhook**: `/api/public/hooks/backup` → 10 req / 1 hour per IP → Block.
- **Upload**: `/_serverFn/*upload*` → 50 req / 10 min per IP → Block.
- **Глобально**: 600 req / 1 min per IP → Challenge (anti-DDoS baseline).

### 6. DDoS protection
- **DDoS Protection = On** (включено по умолчанию, не отключать override-ами).
- **Under Attack Mode** — оставить выключенным, включать вручную при инциденте.

### 7. Page Shield / прочее
- **Page Shield = On** — мониторинг внешних скриптов (совпадает с нашей CSP `default-src 'self'`).
- **Hotlink Protection = Off** (мешает корректным `og:image`).
- **Email Obfuscation = Off** (не нужно, мешает React-гидрации).
- **Rocket Loader = Off** (ломает TanStack Start hydration).
- **Auto Minify JS = Off** (Vite уже минифицирует, повторная минификация может ломать SSR-маркеры).

### 8. Совместимость с прокси
- Worker уже стоит за Cloudflare → `CF-Connecting-IP` всегда выставляется. Если фронтите дополнительным reverse proxy, убедитесь, что он **не перетирает** `CF-Connecting-IP` и `X-Forwarded-For`.
- Не используйте `Transform Rules` для удаления security-заголовков, которые мы ставим в `src/server.ts`.

### 9. Уведомления
- Notifications → подписаться на: *DDoS Attack Alerts*, *WAF Alert*, *Origin Error Rate*, *HTTP Error Rate*.

## Что НЕ нужно делать
- Не отключать оранжевое облако на основном домене.
- Не включать **Always Online** для приватных страниц (кэширует HTML аутентифицированных пользователей).
- Не использовать **Flexible SSL** (только Full strict).
- Не добавлять `Vary: Cookie` глобально — убьёт кэш HTML.
