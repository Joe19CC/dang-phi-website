/**
 * Centralized Analytics & Conversion Tracking Config for dang-phi.com
 * Paste your real IDs below (leave empty string "" to disable any tool).
 * Events pushed to window.dataLayer automatically:
 *   - b2b_rfq_submit        (when B2B quote form is submitted)
 *   - b2b_rfq_thank_you     (on /thank-you/ conversion page load)
 *   - b2b_whatsapp_click    (when buyer clicks Vietnam or Thailand WhatsApp)
 *   - b2b_email_click       (when buyer clicks mailto: link)
 *   - b2b_phone_click       (when buyer clicks tel: link)
 */
window.DANG_PHI_TRACKING = {
  GTM_ID: "GTM-PMFXH8GB", // Clean Vietnam corporate GTM (fires GA4 G-G9SG7RQXNM + B2B events)
  GA4_ID: "",             // Managed inside GTM-PMFXH8GB to prevent duplicate page_view counts
  CLARITY_ID: ""          // Optional: paste Microsoft Clarity ID here
};

(function () {
  window.dataLayer = window.dataLayer || [];
  var cfg = window.DANG_PHI_TRACKING || {};

  // 1. Google Tag Manager
  if (cfg.GTM_ID) {
    window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    var gtm = document.createElement("script");
    gtm.async = true;
    gtm.src = "https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(cfg.GTM_ID);
    document.head.appendChild(gtm);
  }

  // 2. Direct GA4 (if not loaded inside GTM)
  if (cfg.GA4_ID && !cfg.GTM_ID) {
    var ga = document.createElement("script");
    ga.async = true;
    ga.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.GA4_ID);
    document.head.appendChild(ga);
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", cfg.GA4_ID);
  }

  // 3. Microsoft Clarity (free heatmaps & session recordings)
  if (cfg.CLARITY_ID) {
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, "clarity", "script", cfg.CLARITY_ID);
  }

  // Track email & phone micro-conversions
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href.indexOf("mailto:") === 0) {
      window.dataLayer.push({ event: "b2b_email_click", contact_email: href.replace("mailto:", ""), page_path: window.location.pathname });
    } else if (href.indexOf("tel:") === 0) {
      window.dataLayer.push({ event: "b2b_phone_click", contact_phone: href.replace("tel:", ""), page_path: window.location.pathname });
    }
  });
})();
