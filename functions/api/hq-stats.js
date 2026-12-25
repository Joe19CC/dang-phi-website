// Cloudflare Pages Function: GET & POST /api/hq-stats
// Protected by encrypted Cloudflare Pages Secret `HQ_DASHBOARD_KEY`

let schemaReady = false;

const SECURITY_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff"
};

async function sha256Bytes(text) {
  const data = new TextEncoder().encode(String(text || ""));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(buf);
}

async function verifyKey(provided, expected) {
  if (!provided || !expected) return false;
  const a = await sha256Bytes(provided.trim());
  const b = await sha256Bytes(expected.trim());
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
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
        user_agent TEXT DEFAULT ''
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_hq_events_created_at ON hq_events(created_at DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_hq_events_type ON hq_events(event_type)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS hq_rfq_leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        recipient TEXT NOT NULL,
        target_region TEXT DEFAULT '',
        company TEXT NOT NULL,
        business_email TEXT NOT NULL,
        category TEXT DEFAULT '',
        volume TEXT DEFAULT '',
        terms TEXT DEFAULT '',
        message TEXT DEFAULT '',
        page_path TEXT DEFAULT '',
        page_lang TEXT DEFAULT '',
        source_url TEXT DEFAULT '',
        country TEXT DEFAULT '',
        city TEXT DEFAULT '',
        traffic_source TEXT DEFAULT '',
        has_gclid INTEGER DEFAULT 0,
        email_status TEXT DEFAULT 'pending',
        email_error TEXT DEFAULT ''
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_hq_rfq_created_at ON hq_rfq_leads(created_at DESC)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS hq_ignored_ips (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ip TEXT NOT NULL UNIQUE,
        note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )
    `)
  ]);
  try {
    await db.prepare("ALTER TABLE hq_events ADD COLUMN ip TEXT DEFAULT ''").run();
  } catch (e) {}
  schemaReady = true;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: SECURITY_HEADERS });
}

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!env || !env.DB || !env.HQ_DASHBOARD_KEY) {
    return jsonResponse({ error: "服务端数据库或访问密钥尚未绑定，请先检查 Cloudflare Pages 绑定设置。" }, 503);
  }

  const providedKey = request.headers.get("X-HQ-Key") || "";
  const ok = await verifyKey(providedKey, env.HQ_DASHBOARD_KEY);
  if (!ok) {
    return jsonResponse({ error: "访问密码错误，请重新输入。" }, 401);
  }

  const url = new URL(request.url);
  const daysRaw = parseInt(url.searchParams.get("days") || "30", 10);
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(daysRaw, 3650) : 30;
  const sinceIso = days >= 3650
    ? "2020-01-01T00:00:00.000Z"
    : new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  try {
    await ensureSchema(env.DB);

    const [
      summaryRes,
      regionRes,
      countryRes,
      sourceRes,
      pageRes,
      dailyRes,
      heatmapRes,
      eventsRes,
      rfqRes,
      ignoredRes
    ] = await env.DB.batch([
      env.DB.prepare(`
        SELECT
          SUM(CASE WHEN event_type = 'rfq_submit' THEN 1 ELSE 0 END) AS rfq_submit,
          SUM(CASE WHEN event_type = 'whatsapp_click' THEN 1 ELSE 0 END) AS whatsapp_click,
          SUM(CASE WHEN event_type = 'email_click' THEN 1 ELSE 0 END) AS email_click,
          SUM(CASE WHEN event_type = 'phone_click' THEN 1 ELSE 0 END) AS phone_click,
          SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS page_view,
          SUM(CASE WHEN event_type != 'page_view' THEN 1 ELSE 0 END) AS total_leads,
          SUM(CASE WHEN has_gclid = 1 AND event_type != 'page_view' THEN 1 ELSE 0 END) AS ads_leads,
          SUM(CASE WHEN has_gclid = 1 AND event_type = 'page_view' THEN 1 ELSE 0 END) AS ads_views
        FROM hq_events
        WHERE created_at >= ?
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          COALESCE(NULLIF(target_region, ''), 'general') AS region,
          SUM(CASE WHEN event_type = 'rfq_submit' THEN 1 ELSE 0 END) AS rfq_submit,
          SUM(CASE WHEN event_type = 'whatsapp_click' THEN 1 ELSE 0 END) AS whatsapp_click,
          SUM(CASE WHEN event_type = 'email_click' THEN 1 ELSE 0 END) AS email_click,
          SUM(CASE WHEN event_type = 'phone_click' THEN 1 ELSE 0 END) AS phone_click,
          COUNT(*) AS total
        FROM hq_events
        WHERE created_at >= ? AND event_type != 'page_view'
        GROUP BY region
        ORDER BY total DESC
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          COALESCE(NULLIF(country, ''), 'UNKNOWN') AS country,
          SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
          SUM(CASE WHEN event_type != 'page_view' THEN 1 ELSE 0 END) AS leads
        FROM hq_events
        WHERE created_at >= ?
        GROUP BY country
        ORDER BY leads DESC, views DESC
        LIMIT 20
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          COALESCE(NULLIF(traffic_source, ''), 'direct') AS source,
          SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
          SUM(CASE WHEN event_type != 'page_view' THEN 1 ELSE 0 END) AS leads
        FROM hq_events
        WHERE created_at >= ?
        GROUP BY source
        ORDER BY leads DESC, views DESC
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          COALESCE(NULLIF(page_path, ''), '/') AS page_path,
          SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
          SUM(CASE WHEN event_type != 'page_view' THEN 1 ELSE 0 END) AS leads
        FROM hq_events
        WHERE created_at >= ?
        GROUP BY page_path
        ORDER BY leads DESC, views DESC
        LIMIT 20
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          substr(datetime(created_at, '+8 hours'), 1, 10) AS day,
          SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
          SUM(CASE WHEN event_type != 'page_view' THEN 1 ELSE 0 END) AS leads,
          SUM(CASE WHEN has_gclid = 1 THEN 1 ELSE 0 END) AS ads
        FROM hq_events
        WHERE created_at >= ?
        GROUP BY day
        ORDER BY day ASC
        LIMIT 90
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          CAST(strftime('%w', datetime(created_at, '+8 hours')) AS INTEGER) AS dow,
          CAST(strftime('%H', datetime(created_at, '+8 hours')) AS INTEGER) AS hour,
          SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
          SUM(CASE WHEN event_type != 'page_view' THEN 1 ELSE 0 END) AS leads
        FROM hq_events
        WHERE created_at >= ?
        GROUP BY dow, hour
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          id, created_at, event_type, target_region, contact_target,
          page_path, page_lang, country, city,
          traffic_source, utm_source, utm_campaign, has_gclid,
          rfq_category, rfq_volume, rfq_terms, referrer
        FROM hq_events
        WHERE created_at >= ?
        ORDER BY id DESC
        LIMIT 250
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT
          id, created_at, recipient, target_region, company, business_email,
          category, volume, terms, message, page_path, country, city,
          traffic_source, has_gclid, email_status, email_error
        FROM hq_rfq_leads
        WHERE created_at >= ?
        ORDER BY id DESC
        LIMIT 100
      `).bind(sinceIso),

      env.DB.prepare(`
        SELECT id, ip, note, created_at
        FROM hq_ignored_ips
        ORDER BY id DESC
        LIMIT 200
      `)
    ]);

    return jsonResponse({
      generated_at: new Date().toISOString(),
      viewer_ip: request.headers.get("CF-Connecting-IP") || "",
      days,
      summary: summaryRes.results[0] || {},
      by_region: regionRes.results || [],
      by_country: countryRes.results || [],
      by_source: sourceRes.results || [],
      by_page: pageRes.results || [],
      daily: dailyRes.results || [],
      heatmap: heatmapRes.results || [],
      events: eventsRes.results || [],
      rfq_leads: rfqRes.results || [],
      ignored_ips: ignoredRes.results || []
    });
  } catch (err) {
    console.error("hq-stats query error:", err && err.message ? err.message : err);
    return jsonResponse({ error: "读取数据库失败：" + (err && err.message ? err.message : "unknown") }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.DB || !env.HQ_DASHBOARD_KEY) {
    return jsonResponse({ error: "服务端未完成绑定。" }, 503);
  }

  const providedKey = request.headers.get("X-HQ-Key") || "";
  const ok = await verifyKey(providedKey, env.HQ_DASHBOARD_KEY);
  if (!ok) {
    return jsonResponse({ error: "访问密码错误。" }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "无效请求体。" }, 400);
  }

  await ensureSchema(env.DB);

  if (body.action === "delete" && Number.isInteger(body.id)) {
    await env.DB.prepare("DELETE FROM hq_events WHERE id = ?").bind(body.id).run();
    return jsonResponse({ ok: true, deleted_id: body.id });
  }

  if (body.action === "delete_rfq" && Number.isInteger(body.id)) {
    await env.DB.prepare("DELETE FROM hq_rfq_leads WHERE id = ?").bind(body.id).run();
    return jsonResponse({ ok: true, deleted_rfq_id: body.id });
  }

  if (body.action === "purge_junk") {
    const res = await env.DB.prepare(`
      DELETE FROM hq_events
      WHERE page_path LIKE '/wp-%'
         OR page_path LIKE '%.php%'
         OR page_path LIKE '/.env%'
         OR page_path LIKE '/.git%'
         OR page_path LIKE '/phpmyadmin%'
         OR page_path LIKE '/xmlrpc%'
    `).run();
    return jsonResponse({ ok: true, purged: res && res.meta ? res.meta.changes : 0 });
  }

  if (body.action === "add_ignore_ip" && typeof body.ip === "string") {
    const cleanIp = body.ip.trim().slice(0, 64);
    const cleanNote = String(body.note || "").trim().slice(0, 120);
    if (!cleanIp || !/^[0-9a-fA-F:.]+$/.test(cleanIp)) {
      return jsonResponse({ error: "请输入有效的 IPv4 或 IPv6 地址。" }, 400);
    }
    await env.DB.prepare(`
      INSERT INTO hq_ignored_ips (ip, note, created_at)
      VALUES (?, ?, ?)
      ON CONFLICT(ip) DO UPDATE SET note = excluded.note
    `).bind(cleanIp, cleanNote, new Date().toISOString()).run();

    let purged = 0;
    if (body.purge_history) {
      const del = await env.DB.prepare("DELETE FROM hq_events WHERE ip = ?").bind(cleanIp).run();
      purged = del && del.meta ? del.meta.changes : 0;
    }
    return jsonResponse({ ok: true, ip: cleanIp, purged });
  }

  if (body.action === "remove_ignore_ip" && Number.isInteger(body.id)) {
    await env.DB.prepare("DELETE FROM hq_ignored_ips WHERE id = ?").bind(body.id).run();
    return jsonResponse({ ok: true, removed_id: body.id });
  }

  return jsonResponse({ error: "不支持的操作。" }, 400);
}
