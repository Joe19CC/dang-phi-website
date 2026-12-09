(function () {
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

  // Remember explicit user language choice so manual switching is always respected
  document.querySelectorAll(".lang-menu a, .footer-links a").forEach(function (link) {
    link.addEventListener("click", function () {
      var href = link.getAttribute("href") || "";
      var map = {
        "/": "en",
        "/es/": "es",
        "/de/": "de",
        "/fr/": "fr",
        "/ja/": "ja",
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

  var form = document.querySelector("[data-rfq-form]");
  if (!form) return;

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
    var endpoint = form.getAttribute("data-endpoint") || "";
    var successText = form.getAttribute("data-success-msg") || "Thank you! Your B2B inquiry is ready.";

    // Google Ads / GA4 conversion tracking hook
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: "b2b_rfq_submit",
      rfq_category: category,
      rfq_volume: volume,
      rfq_terms: terms,
      page_lang: document.documentElement.lang || "en"
    });

    if (endpoint) {
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          company: company,
          email: email,
          category: category,
          volume: volume,
          terms: terms,
          message: message,
          lang: document.documentElement.lang || "en"
        })
      })
        .then(function () {
          if (statusEl) statusEl.textContent = successText;
          form.reset();
        })
        .catch(function () {
          openMailto();
        });
    } else {
      openMailto();
    }

    function openMailto() {
      var to = form.getAttribute("data-mailto") || "jeremy.lee@dang-phi.com";
      var subject = encodeURIComponent("[B2B RFQ] " + category + " - " + company);
      var body = encodeURIComponent(
        "Company: " + company + "\n" +
        "Business Email: " + email + "\n" +
        "Product Category: " + category + "\n" +
        "Estimated Order Volume: " + volume + "\n" +
        "Preferred Trade Terms: " + terms + "\n\n" +
        "Project Details:\n" + message
      );
      if (statusEl) statusEl.textContent = successText;
      window.location.href = "mailto:" + to + "?subject=" + subject + "&body=" + body;
    }
  });
})();
