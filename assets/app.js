(function () {
  // Mobile navigation toggle
  var toggle = document.querySelector("[data-menu-toggle]");
  var nav = document.querySelector("[data-nav-wrap]");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      nav.classList.toggle("open");
    });
    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Globe icon language dropdown
  var langDropdown = document.querySelector("[data-lang-dropdown]");
  var langTrigger = document.querySelector("[data-lang-trigger]");
  if (langDropdown && langTrigger) {
    langTrigger.addEventListener("click", function (e) {
      e.stopPropagation();
      var isOpen = langDropdown.classList.toggle("open");
      langTrigger.setAttribute("aria-expanded", String(isOpen));
    });
    document.addEventListener("click", function (e) {
      if (!langDropdown.contains(e.target)) {
        langDropdown.classList.remove("open");
        langTrigger.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        langDropdown.classList.remove("open");
        langTrigger.setAttribute("aria-expanded", "false");
      }
    });
  }

  // Remember explicit user language choice (header dropdown + footer flag bar)
  document.querySelectorAll(".lang-menu a, .footer-links a, .footer-lang-bar a").forEach(function (link) {
    link.addEventListener("click", function () {
      var href = link.getAttribute("href") || "";
      var map = {
        "/": "en",
        "/es/": "es",
        "/de/": "de",
        "/fr/": "fr",
        "/it/": "it",
        "/pt/": "pt",
        "/ru/": "ru",
        "/tr/": "tr",
        "/ar/": "ar",
        "/hi/": "hi",
        "/id/": "id",
        "/ja/": "ja",
        "/ko/": "ko",
        "/vi/": "vi",
        "/th/": "th"
      };
      if (map[href]) {
        try {
          localStorage.setItem("dp_lang_pref", map[href]);
        } catch (err) {}
      }
    });
  });

  // In-page B2B RFQ form submission (AJAX via FormSubmit -> auto email -> /thank-you/ conversion page)
  document.querySelectorAll("[data-rfq-form]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = new FormData(form);
      var company = (data.get("company") || "").toString().trim();
      var email = (data.get("email") || "").toString().trim();
      var category = (data.get("category") || "").toString().trim();
      var volume = (data.get("volume") || "").toString().trim();
      var terms = (data.get("terms") || "").toString().trim();
      var message = (data.get("message") || "").toString().trim();
      var statusEl = form.querySelector("[data-form-status]");
      var submitBtn = form.querySelector('button[type="submit"]');
      var toEmail = form.getAttribute("data-mailto") || "jeremy.lee@dang-phi.com";
      var customEndpoint = form.getAttribute("data-endpoint") || "";
      var endpoint = customEndpoint || "/api/rfq";
      var originalBtnText = submitBtn ? submitBtn.textContent : "";

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending...";
      }
      if (statusEl) {
        statusEl.style.color = "#1574a6";
        statusEl.textContent = "Submitting your B2B inquiry...";
      }

      // Google Ads / GA4 conversion tracking event
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: "b2b_rfq_submit",
        rfq_category: category,
        rfq_volume: volume,
        rfq_terms: terms,
        rfq_recipient: toEmail,
        page_lang: document.documentElement.lang || "en",
        page_path: window.location.pathname
      });

      var attr = {};
      try {
        var savedAttr = sessionStorage.getItem("dp_hq_attr");
        if (savedAttr) attr = JSON.parse(savedAttr);
      } catch (err) {}

      var payload = {
        recipient: toEmail,
        company: company,
        email: email,
        category: category,
        volume: volume,
        terms: terms,
        message: message,
        page_path: window.location.pathname,
        page_lang: document.documentElement.lang || "en",
        source_url: window.location.href,
        traffic_source: attr.traffic_source || "direct",
        utm_source: attr.utm_source || "",
        utm_campaign: attr.utm_campaign || "",
        has_gclid: attr.has_gclid ? 1 : 0,
        referrer: attr.referrer || ""
      };

      var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timeoutId = controller ? setTimeout(function () { controller.abort(); }, 10000) : null;

      fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      })
        .then(function (res) {
          if (timeoutId) clearTimeout(timeoutId);
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function () {
          // Redirect to dedicated Google Ads conversion confirmation page immediately
          var lang = document.documentElement.lang || "en";
          window.location.href = "/thank-you/?lang=" + encodeURIComponent(lang) + "&cat=" + encodeURIComponent(category);
        })
        .catch(function () {
          if (timeoutId) clearTimeout(timeoutId);
          // Graceful fallback to mailto if network is offline
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalBtnText;
          }
          var subject = encodeURIComponent("[B2B RFQ] " + category + " - " + company);
          var body = encodeURIComponent(
            "Company: " + company + "\n" +
            "Business Email: " + email + "\n" +
            "Product Category: " + category + "\n" +
            "Estimated Order Volume: " + volume + "\n" +
            "Preferred Trade Terms: " + terms + "\n\n" +
            "Project Details:\n" + message
          );
          if (statusEl) {
            statusEl.style.color = "#166534";
            statusEl.textContent = form.getAttribute("data-success-msg") || "Opening your email client...";
          }
          window.location.href = "mailto:" + toEmail + "?subject=" + subject + "&body=" + body;
        });
    });
  });

  // Floating WhatsApp B2B Quick-Chat Widget (Vietnam & Thailand)
  if (!document.querySelector(".wa-widget")) {
    var lang = (document.documentElement.lang || "en").toLowerCase().split("-")[0];
    var labels = {
      en: { btn: "WhatsApp B2B", title: "Direct Factory Sales on WhatsApp", vn: "Vietnam Sales · Jeremy Lee", th: "Thailand Sales · Julie Zhu", sub: "Fast OEM/ODM quote & factory audit response" },
      es: { btn: "WhatsApp B2B", title: "Ventas Directas de Fábrica", vn: "Ventas Vietnam · Jeremy Lee", th: "Ventas Tailandia · Julie Zhu", sub: "Cotización OEM/ODM rápida" },
      de: { btn: "WhatsApp B2B", title: "Direktkontakt Vertrieb", vn: "Vertrieb Vietnam · Jeremy Lee", th: "Vertrieb Thailand · Julie Zhu", sub: "Schnelle OEM/ODM-Anfrage" },
      fr: { btn: "WhatsApp B2B", title: "Contact Direct Usine", vn: "Ventes Vietnam · Jeremy Lee", th: "Ventes Thaïlande · Julie Zhu", sub: "Devis OEM/ODM rapide" },
      it: { btn: "WhatsApp B2B", title: "Vendite Dirette di Fabbrica", vn: "Vendite Vietnam · Jeremy Lee", th: "Vendite Thailandia · Julie Zhu", sub: "Preventivo OEM/ODM rapido" },
      pt: { btn: "WhatsApp B2B", title: "Vendas Diretas da Fábrica", vn: "Vendas Vietnã · Jeremy Lee", th: "Vendas Tailândia · Julie Zhu", sub: "Cotação OEM/ODM rápida" },
      ru: { btn: "WhatsApp B2B", title: "Прямые продажи с фабрики", vn: "Вьетнам · Jeremy Lee", th: "Таиланд · Julie Zhu", sub: "Быстрый расчет OEM/ODM" },
      tr: { btn: "WhatsApp B2B", title: "Doğrudan Fabrika Satış", vn: "Vietnam Satış · Jeremy Lee", th: "Tayland Satış · Julie Zhu", sub: "Hızlı OEM/ODM teklifi" },
      ar: { btn: "WhatsApp B2B", title: "مبيعات المصنع المباشرة", vn: "مبيعات فيتنام · Jeremy Lee", th: "مبيعات تايلاند · Julie Zhu", sub: "عرض سعر OEM/ODM سريع" },
      hi: { btn: "WhatsApp B2B", title: "सीधा फैक्ट्री सेल्स संपर्क", vn: "वियतनाम सेल्स · Jeremy Lee", th: "थाईलैंड सेल्स · Julie Zhu", sub: "त्वरित OEM/ODM कोटेशन" },
      id: { btn: "WhatsApp B2B", title: "Penjualan Langsung Pabrik", vn: "Penjualan Vietnam · Jeremy Lee", th: "Penjualan Thailand · Julie Zhu", sub: "Penawaran OEM/ODM cepat" },
      ja: { btn: "WhatsApp B2B", title: "工場直通WhatsApp窓口", vn: "ベトナム担当 · Jeremy Lee", th: "タイ担当 · Julie Zhu", sub: "OEM/ODMお見積り・工場監査" },
      ko: { btn: "WhatsApp B2B", title: "공장 직통 WhatsApp 상담", vn: "베트남 영업 · Jeremy Lee", th: "태국 영업 · Julie Zhu", sub: "신속한 OEM/ODM 견적 안내" },
      vi: { btn: "WhatsApp B2B", title: "Liên Hệ Trực Tiếp Nhà Máy", vn: "Kinh Doanh Việt Nam · Jeremy Lee", th: "Kinh Doanh Thái Lan · Julie Zhu", sub: "Báo giá OEM/ODM nhanh chóng" },
      th: { btn: "WhatsApp B2B", title: "ติดต่อฝ่ายขายโรงงานโดยตรง", vn: "ฝ่ายขายเวียดนาม · Jeremy Lee", th: "ฝ่ายขายไทย · Julie Zhu", sub: "ขอใบเสนอราคา OEM/ODM รวดเร็ว" }
    };
    var t = labels[lang] || labels.en;
    var prefill = encodeURIComponent("Hello, I found DANG PHI on dang-phi.com and would like to discuss a B2B OEM/ODM eyewear inquiry.");

    var widget = document.createElement("div");
    widget.className = "wa-widget";
    widget.innerHTML =
      '<div class="wa-popover" role="dialog" aria-label="' + t.title + '">' +
        '<div class="wa-pop-head"><strong>' + t.title + '</strong><span>' + t.sub + '</span></div>' +
        '<a class="wa-option" href="https://wa.me/84936653652?text=' + prefill + '" target="_blank" rel="noopener" data-wa-region="vietnam">' +
          '<span class="wa-dot">VN</span><span><strong>' + t.vn + '</strong><small>+84 936 653 652</small></span>' +
        '</a>' +
        '<a class="wa-option" href="https://wa.me/66637732643?text=' + prefill + '" target="_blank" rel="noopener" data-wa-region="thailand">' +
          '<span class="wa-dot">TH</span><span><strong>' + t.th + '</strong><small>+66 63-773-2643</small></span>' +
        '</a>' +
      '</div>' +
      '<button type="button" class="wa-fab" aria-expanded="false" aria-label="Chat on WhatsApp">' +
        '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.52 0 .2 5.32.2 11.86c0 2.09.55 4.13 1.59 5.93L0 24l6.38-1.67a11.82 11.82 0 0 0 5.68 1.45h.01c6.54 0 11.86-5.32 11.86-11.86 0-3.17-1.23-6.15-3.41-8.44zm-8.46 18.3h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.79.99 1.01-3.69-.24-.38a9.82 9.82 0 0 1-1.51-5.25c0-5.44 4.43-9.86 9.87-9.86 2.64 0 5.11 1.03 6.97 2.89a9.8 9.8 0 0 1 2.89 6.98c0 5.44-4.43 9.87-9.86 9.87zm5.41-7.39c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.65-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.44-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35z"/></svg>' +
        '<span>' + t.btn + '</span>' +
      '</button>';

    document.body.appendChild(widget);
    var fab = widget.querySelector(".wa-fab");
    fab.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = widget.classList.toggle("open");
      fab.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", function (e) {
      if (!widget.contains(e.target)) {
        widget.classList.remove("open");
        fab.setAttribute("aria-expanded", "false");
      }
    });
    widget.querySelectorAll("[data-wa-region]").forEach(function (opt) {
      opt.addEventListener("click", function () {
        var region = opt.getAttribute("data-wa-region") || "vietnam";
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({
          event: "b2b_whatsapp_click",
          wa_region: region,
          page_path: window.location.pathname
        });
        if (typeof window.dpTrackHQ === "function") {
          window.dpTrackHQ("whatsapp_click", {
            target_region: region,
            contact_target: region === "thailand" ? "Julie Zhu (+66 63-773-2643)" : "Jeremy Lee (+84 936 653 652)"
          });
        }
      });
    });
  }
})();
