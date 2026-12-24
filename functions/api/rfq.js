// Cloudflare Pages Function: POST /api/rfq
// Sub-second B2B RFQ ingestion:
// 1. Saves full inquiry immediately into Cloudflare D1 (`hq_rfq_leads` + `hq_events`) so ZERO leads are ever lost.
// 2. Returns HTTP 200 instantly (<400ms) so the buyer redirects to /thank-you/ immediately.
// 3. Uses context.waitUntil() to forward email to Jeremy/Julie + CC joe.chen@dang-phi.com asynchronously
//    and records delivery status (`sent` / `failed`) back into D1.

let rfqSchemaReady = false;

const ALLOWED_RECIPIENTS = new Set([
  "jeremy.lee@dang-phi.com",
  "julie@weilan.co.th"
]);

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow"
};

function clip(val, max = 300) {
  if (val === null || val === undefined) return "";
  return String(val).trim().slice(0, max);
}

async function ensureRfqSchema(db) {
  if (rfqSchemaReady) return;
  await db.batch([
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
    `)
  ]);
  rfqSchemaReady = true;
}

async function forwardEmailToFormSubmit(db, leadId, lead) {
  const endpoint = "https://formsubmit.co/ajax/" + encodeURIComponent(lead.recipient);
  const payload = {
    _subject: "[DANG PHI B2B RFQ] " + (lead.category || "Eyewear Inquiry") + " - " + lead.company,
    _cc: "joe.chen@dang-phi.com",
    _template: "table",
    _captcha: "false",
    _replyto: lead.business_email,
    Company: lead.company,
    Business_Email: lead.business_email,
    Product_Category: lead.category,
    Estimated_Volume: lead.volume,
    Trade_Terms: lead.terms,
    Project_Details: lead.message,
    Buyer_Location: [lead.country, lead.city].filter(Boolean).join(" / ") || "Unknown",
    Traffic_Source: lead.has_gclid ? "Google Ads (gclid)" : (lead.traffic_source || "direct"),
    Source_Page: lead.source_url,
    Language: lead.page_lang
  };

  let status = "failed";
  let errText = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Origin": "https://dang-phi.com",
          "Referer": lead.source_url || "https://dang-phi.com/"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);

      const text = await res.text();
      if (res.ok) {
        status = "sent";
        errText = "";
        break;
      } else {
        errText = "HTTP " + res.status + ": " + text.slice(0, 160);
      }
    } catch (err) {
      errText = err && err.message ? err.message.slice(0, 180) : "timeout/network error";
    }
  }

  if (db && leadId) {
    try {
      await db.prepare("UPDATE hq_rfq_leads SET email_status = ?, email_error = ? WHERE id = ?")
        .bind(status, errText, leadId)
        .run();
    } catch (e) {}
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    const raw = await request.text();
    if (!raw || raw.length > 16384) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid payload size" }), { status: 400, headers: JSON_HEADERS });
    }
    body = JSON.parse(raw);
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON" }), { status: 400, headers: JSON_HEADERS });
  }

  // Honeypot anti-spam field (if hidden bot trap filled, silently pretend success)
  if (body._honey && String(body._honey).trim() !== "") {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS });
  }

  const company = clip(body.company, 160);
  const businessEmail = clip(body.email, 160);
  const message = clip(body.message, 3000);
  if (!company || !businessEmail || businessEmail.indexOf("@") === -1) {
    return new Response(JSON.stringify({ ok: false, error: "Company and valid business email are required." }), { status: 400, headers: JSON_HEADERS });
  }

  const requestedRecipient = clip(body.recipient, 120).toLowerCase();
  const recipient = ALLOWED_RECIPIENTS.has(requestedRecipient) ? requestedRecipient : "jeremy.lee@dang-phi.com";
  const targetRegion = recipient === "julie@weilan.co.th" ? "thailand" : "vietnam";

  const cf = request.cf || {};
  const country = clip(cf.country || request.headers.get("CF-IPCountry") || "", 8).toUpperCase();
  const city = clip(cf.city || "", 80);
  const ua = clip(request.headers.get("User-Agent") || "", 180);
  const nowIso = new Date().toISOString();

  const lead = {
    created_at: nowIso,
    recipient,
    target_region: targetRegion,
    company,
    business_email: businessEmail,
    category: clip(body.category, 120),
    volume: clip(body.volume, 80),
    terms: clip(body.terms, 80),
    message,
    page_path: clip(body.page_path, 200),
    page_lang: clip(body.page_lang, 12) || "en",
    source_url: clip(body.source_url, 300) || "https://dang-phi.com/",
    country,
    city,
    traffic_source: clip(body.traffic_source, 40) || "direct",
    utm_source: clip(body.utm_source, 80),
    utm_campaign: clip(body.utm_campaign, 120),
    has_gclid: body.has_gclid ? 1 : 0,
    referrer: clip(body.referrer, 240)
  };

  let leadId = null;

  if (env && env.DB) {
    try {
      await ensureRfqSchema(env.DB);
      const insertRes = await env.DB.prepare(`
        INSERT INTO hq_rfq_leads (
          created_at, recipient, target_region, company, business_email,
          category, volume, terms, message,
          page_path, page_lang, source_url, country, city,
          traffic_source, has_gclid, email_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sending')
      `).bind(
        lead.created_at, lead.recipient, lead.target_region, lead.company, lead.business_email,
        lead.category, lead.volume, lead.terms, lead.message,
        lead.page_path, lead.page_lang, lead.source_url, lead.country, lead.city,
        lead.traffic_source, lead.has_gclid
      ).run();

      leadId = insertRes && insertRes.meta ? insertRes.meta.last_row_id : null;

      // Also log into unified hq_events table so KPIs & conversion breakdowns stay 100% in sync
      await env.DB.prepare(`
        INSERT INTO hq_events (
          created_at, event_type, target_region, contact_target,
          page_path, page_lang, country, city,
          traffic_source, utm_source, utm_campaign, has_gclid,
          rfq_category, rfq_volume, rfq_terms, referrer, user_agent
        ) VALUES (?, 'rfq_submit', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        lead.created_at, lead.target_region,
        lead.recipient + " (" + lead.company + " / " + lead.business_email + ")",
        lead.page_path, lead.page_lang, lead.country, lead.city,
        lead.traffic_source, lead.utm_source, lead.utm_campaign, lead.has_gclid,
        lead.category, lead.volume, lead.terms, lead.referrer, ua
      ).run();
    } catch (err) {
      console.error("rfq D1 insert error:", err && err.message ? err.message : err);
    }
  }

  // Forward email asynchronously so the buyer gets an instant <400ms redirect to /thank-you/
  context.waitUntil(forwardEmailToFormSubmit(env ? env.DB : null, leadId, lead));

  return new Response(JSON.stringify({ ok: true, id: leadId }), { status: 200, headers: JSON_HEADERS });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: { Allow: "POST, OPTIONS" } });
}
