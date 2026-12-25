// Cloudflare Pages Function: POST /api/hq-track
// First-party, 100% Vietnam-Google-isolated event collector writing to Cloudflare D1 (env.DB)
// Automatically filters bots, scanner probes, and private HQ ignored IPs (stored in D1 `hq_ignored_ips`).

let schemaReady = false;

const BOT_RE = /bot|crawl|spider|slurp|mediapartners|adsbot|lighthouse|headless|phantom|puppeteer|playwright|wget|curl|python-requests|go-http-client|oai-searchbot|chatgpt-user|perplexitybot|claudebot|bytespider|ahrefs|semrush|zgrab|masscan|nuclei|nikto|sqlmap|nmap/i;
const SCANNER_PATH_RE = /^\/(wp-admin|wp-login|wp-content|wp-includes|wp-json|xmlrpc\.php|phpmyadmin|pma|admin|administrator|cgi-bin|\.env|\.git|\.well-known\/security|vendor\/phpunit)|\.(php|asp|aspx|jsp|env|sql|bak)$/i;
const ALLOWED_TYPES = new Set(["rfq_submit", "whatsapp_click", "email_click", "phone_click", "page_view"]);

function clip(val, max = 200) {
  if (val === null || val === undefined) return "";
  return String(val).trim().slice(0, max);
}

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS hq_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        event_type TEXT NOT NULL,
        target_region TEXT DEFAULT '',
        contact_target TEXT DEFAULT '',
        page_path TEXT DEFAULT '',
        page_lang TEXT DEFAULT '',
        country TEXT DEFAULT '',
        city TEXT DEFAULT '',
        traffic_source TEXT DEFAULT '',
        utm_source TEXT DEFAULT '',
        utm_campaign TEXT DEFAULT '',
        has_gclid INTEGER DEFAULT 0,
        rfq_category TEXT DEFAULT '',
        rfq_volume TEXT DEFAULT '',
        rfq_terms TEXT DEFAULT '',
        referrer TEXT DEFAULT '',
        user_agent TEXT DEFAULT '',
        ip TEXT DEFAULT ''
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_hq_events_created_at ON hq_events(created_at DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_hq_events_type ON hq_events(event_type)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS hq_ignored_ips (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ip TEXT NOT NULL UNIQUE,
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )
    `)
  ]);
  // Safe migration for existing hq_events tables created before `ip` column existed
  try {
    await db.prepare("ALTER TABLE hq_events ADD COLUMN ip TEXT DEFAULT ''").run();
  } catch (e) {}
  schemaReady = true;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const headers = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow"
  };

  if (!env || !env.DB) {
    return new Response(null, { status: 204, headers });
  }

  const ua = request.headers.get("User-Agent") || "";
  if (BOT_RE.test(ua)) {
    return new Response(null, { status: 204, headers });
  }

  let body;
  try {
    const raw = await request.text();
    if (!raw || raw.length > 8192) {
      return new Response(null, { status: 400, headers });
    }
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400, headers });
  }

  const eventType = clip(body.event_type, 32);
  if (!ALLOWED_TYPES.has(eventType)) {
    return new Response(null, { status: 400, headers });
  }

  const pagePath = clip(body.page_path, 200);
  if (SCANNER_PATH_RE.test(pagePath)) {
    return new Response(null, { status: 204, headers });
  }

  const clientIp = clip(request.headers.get("CF-Connecting-IP") || "", 64);
  const cf = request.cf || {};
  const country = clip(cf.country || request.headers.get("CF-IPCountry") || "", 8).toUpperCase();
  const city = clip(cf.city || "", 80);

  try {
    await ensureSchema(env.DB);

    // Check private HQ ignored IP library — silently drop internal/VPN/server traffic
    if (clientIp) {
      const ignored = await env.DB.prepare("SELECT 1 FROM hq_ignored_ips WHERE ip = ? LIMIT 1")
        .bind(clientIp)
        .first();
      if (ignored) {
        return new Response(null, { status: 204, headers });
      }
    }

    await env.DB.prepare(`
      INSERT INTO hq_events (
        created_at, event_type, target_region, contact_target,
        page_path, page_lang, country, city,
        traffic_source, utm_source, utm_campaign, has_gclid,
        rfq_category, rfq_volume, rfq_terms, referrer, user_agent, ip
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      new Date().toISOString(),
      eventType,
      clip(body.target_region, 24),
      clip(body.contact_target, 120),
      pagePath,
      clip(body.page_lang, 12),
      country,
      city,
      clip(body.traffic_source, 40),
      clip(body.utm_source, 80),
      clip(body.utm_campaign, 120),
      body.has_gclid ? 1 : 0,
      clip(body.rfq_category, 100),
      clip(body.rfq_volume, 60),
      clip(body.rfq_terms, 60),
      clip(body.referrer, 240),
      clip(ua, 180),
      clientIp
    ).run();
  } catch (err) {
    console.error("hq-track insert error:", err && err.message ? err.message : err);
  }

  return new Response(null, { status: 204, headers });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "Allow": "POST, OPTIONS",
      "Cache-Control": "no-store"
    }
  });
}
