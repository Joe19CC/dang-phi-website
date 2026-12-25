/**
 * Centralized Analytics & Conversion Tracking Config for dang-phi.com
 * Events pushed to window.dataLayer automatically (for Vietnam GTM-PMFXH8GB):
 *   - b2b_rfq_submit        (when B2B quote form is submitted)
 *   - b2b_rfq_thank_you     (on /thank-you/ conversion page load)
 *   - b2b_whatsapp_click    (when buyer clicks Vietnam or Thailand WhatsApp)
 *   - b2b_email_click       (when buyer clicks mailto: link)
 *   - b2b_phone_click       (when buyer clicks tel: link)
 *
 * Also sends a first-party, 100%-isolated beacon to Cloudflare Pages `/api/hq-track`
 * so HQ can inspect real-time Chinese contact/lead analytics at /hq-dashboard/
 * without ever touching Vietnam's Google Account.
 */
window.DANG_PHI_TRACKING = {
  GTM_ID: "GTM-PMFXH8GB", // Clean Vietnam corporate GTM (fires GA4 G-G9SG7RQXNM + B2B events)
  GA4_ID: "",             // Managed inside GTM-PMFXH8GB to prevent duplicate page_view counts
  CLARITY_ID: ""          // Optional: paste Microsoft Clarity ID here
};

(function () {
  window.dataLayer = window.dataLayer || [];
  var cfg = window.DANG_PHI_TRACKING || {};
  var path = window.location.pathname || "/";
  var isInternalDash = path.indexOf("/hq-dashboard") === 0;

  // Persist first-touch session attribution (gclid, utm_*, external referrer)
  function getSessionAttribution() {
    var attr = {
      has_gclid: 0,
      utm_source: "",
      utm_medium: "",
      utm_campaign: "",
      referrer: "",
      traffic_source: "direct"
    };
    try {
      var saved = sessionStorage.getItem("dp_hq_attr");
      if (saved) attr = Object.assign(attr, JSON.parse(saved));

      var params = new URLSearchParams(window.location.search || "");
      var gclid = params.get("gclid") || params.get("gbraid") || params.get("wbraid") || "";
      var utmSource = params.get("utm_source") || "";
      var utmMedium = params.get("utm_medium") || "";
      var utmCampaign = params.get("utm_campaign") || "";

      if (gclid) attr.has_gclid = 1;
      if (utmSource) attr.utm_source = utmSource.slice(0, 80);
      if (utmMedium) attr.utm_medium = utmMedium.slice(0, 40);
      if (utmCampaign) attr.utm_campaign = utmCampaign.slice(0, 120);

      var ref = document.referrer || "";
      if (ref && ref.indexOf("dang-phi.com") === -1 && !attr.referrer) {
        attr.referrer = ref.slice(0, 240);
      }

      var lowerRef = (attr.referrer || "").toLowerCase();
      var lowerSrc = (attr.utm_source || "").toLowerCase();
      var lowerMed = (attr.utm_medium || "").toLowerCase();

      if (attr.has_gclid || lowerMed === "cpc" || lowerMed === "ppc" || lowerMed === "paidsearch") {
        attr.traffic_source = "google_ads";
      } else if (/chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|copilot\.microsoft\.com|gemini\.google\.com/.test(lowerRef)) {
        attr.traffic_source = "ai_search";
      } else if (lowerRef.indexOf("google.") !== -1) {
        attr.traffic_source = "organic_google";
      } else if (lowerRef.indexOf("bing.com") !== -1 || lowerRef.indexOf("duckduckgo.com") !== -1 || lowerRef.indexOf("yahoo.com") !== -1) {
        attr.traffic_source = "organic_other";
      } else if (lowerSrc) {
        attr.traffic_source = "utm:" + lowerSrc.slice(0, 30);
      } else if (lowerRef) {
        attr.traffic_source = "referral";
      } else {
        attr.traffic_source = "direct";
      }

      sessionStorage.setItem("dp_hq_attr", JSON.stringify(attr));
    } catch (e) {}
    return attr;
  }

  var sessionAttr = isInternalDash ? null : getSessionAttribution();

  // First-party HQ Beacon (independent Cloudflare D1 analytics — zero Google dependency)
  window.dpTrackHQ = function (eventType, extra) {
    if (isInternalDash || !eventType) return;
    try {
      if (localStorage.getItem("dp_hq_ignore_self") === "1") return;
    } catch (e) {}
    try {
      var payload = Object.assign({
        event_type: eventType,
        page_path: window.location.pathname || "/",
        page_lang: (document.documentElement && document.documentElement.lang) || "en",
        target_region: "",
        contact_target: "",
        rfq_category: "",
        rfq_volume: "",
        rfq_terms: ""
      }, sessionAttr || {}, extra || {});

      var body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: "application/json" });
        navigator.sendBeacon("/api/hq-track", blob);
      } else if (window.fetch) {
        fetch("/api/hq-track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body,
          keepalive: true
        }).catch(function () {});
      }
    } catch (e) {}
  };

  // 1. Google Tag Manager (skip on internal HQ dashboard)
  if (cfg.GTM_ID && !isInternalDash) {
    window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    var gtm = document.createElement("script");
    gtm.async = true;
    gtm.src = "https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(cfg.GTM_ID);
    document.head.appendChild(gtm);
  }

  // 2. Direct GA4 (if not loaded inside GTM)
  if (cfg.GA4_ID && !cfg.GTM_ID && !isInternalDash) {
    var ga = document.createElement("script");
    ga.async = true;
    ga.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.GA4_ID);
    document.head.appendChild(ga);
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", cfg.GA4_ID);
  }

  // 3. Microsoft Clarity (optional)
  if (cfg.CLARITY_ID && !isInternalDash) {
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, "clarity", "script", cfg.CLARITY_ID);
  }

  // Record first-party page_view once per normal page load
  if (!isInternalDash && path.indexOf("/thank-you") !== 0) {
    window.dpTrackHQ("page_view");
  }

  // Track email & phone micro-conversions (both GTM dataLayer and first-party HQ D1)
  document.addEventListener("click", function (e) {
    if (isInternalDash) return;
    var a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href.indexOf("mailto:") === 0) {
      var mailAddr = href.replace("mailto:", "").split("?")[0];
      var mailRegion = (window.location.pathname || "").toLowerCase().indexOf("thailand") !== -1 || window.location.pathname === "/th/" ? "thailand" : "vietnam";
      window.dataLayer.push({ event: "b2b_email_click", contact_email: mailAddr, page_path: window.location.pathname });
      window.dpTrackHQ("email_click", { target_region: mailRegion, contact_target: mailAddr });
    } else if (href.indexOf("tel:") === 0) {
      var telNum = href.replace("tel:", "");
      var telRegion = telNum.indexOf("66") !== -1 ? "thailand" : "vietnam";
      window.dataLayer.push({ event: "b2b_phone_click", contact_phone: telNum, page_path: window.location.pathname });
      window.dpTrackHQ("phone_click", { target_region: telRegion, contact_target: telNum });
    } else if (href.indexOf("https://wa.me/") === 0 && !a.hasAttribute("data-wa-region")) {
      var isThWa = href.indexOf("66637732643") !== -1;
      var waReg = isThWa ? "thailand" : "vietnam";
      window.dataLayer.push({ event: "b2b_whatsapp_click", wa_region: waReg, page_path: window.location.pathname });
      window.dpTrackHQ("whatsapp_click", {
        target_region: waReg,
        contact_target: isThWa ? "Julie Zhu (+66 63-773-2643)" : "Jeremy Lee (+84 936 653 652)"
      });
    }
  });
})();
