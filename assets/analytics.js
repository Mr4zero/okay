/* Omiro.pk | Consent-first first-party analytics + Google Analytics 4.
   Non-essential cookies and GA4 stay off until the visitor chooses.
   Events: page_view, button_click, outbound_click, internal_link_click,
   category_click, email_click, whatsapp_click, search_use,
   feedback_open, feedback_submit, article_read_progress, scroll_depth,
   time_on_page_bucket, article_engaged_read. Every event also carries content dimensions
   (content_type, content_category, content_author, article_slug,
   publish_date, modified_date, content_language, word_count) read
   from the page meta tags, JSON-LD schema and .post-panel data
   attributes. Register them in GA4 Admin > Custom definitions,
   see GA4-SETUP.txt. */
(function () {
  "use strict";
  var id = (window.OMIRO_CONFIG && window.OMIRO_CONFIG.GA4_MEASUREMENT_ID || "").trim();
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;

  /* Internal traffic safeguard, no IP addresses involved.
     Owner visits any page once with ?omiro_internal=1 on each
     device/browser; the flag is kept in localStorage and every
     event from that browser is then sent with
     traffic_type: "internal" so the GA4 internal-traffic data
     filter can exclude it. ?omiro_internal=0 clears the flag.
     The filter itself must still be defined and activated in
     GA4 Admin, see GA4-SETUP.txt. */
  var INTERNAL_KEY = "omiro_internal";
  try {
    var flag = new URLSearchParams(location.search).get(INTERNAL_KEY);
    if (flag === "1") localStorage.setItem(INTERNAL_KEY, "1");
    else if (flag === "0") localStorage.removeItem(INTERNAL_KEY);
  } catch (e) { /* storage unavailable: treat as normal traffic */ }
  var isInternal = false;
  try { isInternal = localStorage.getItem(INTERNAL_KEY) === "1"; } catch (e) {}

  var gaConfigured = /^G-[A-Z0-9]+$/i.test(id);
  var gaLoaded = false;
  var endpoint = (window.OMIRO_CONFIG && window.OMIRO_CONFIG.ANALYTICS_ENDPOINT || "").trim();

  /* ---------- Cookie consent (necessary always, rest opt-in) ---------- */
  var CONSENT_COOKIE = "omiro_consent";
  var CONSENT_VERSION = 1;
  function cookieGet(name) {
    var parts = document.cookie ? document.cookie.split("; ") : [];
    for (var i = 0; i < parts.length; i++) {
      var eq = parts[i].indexOf("=");
      if (eq > -1 && parts[i].slice(0, eq) === name) {
        try { return decodeURIComponent(parts[i].slice(eq + 1)); } catch (e) { return parts[i].slice(eq + 1); }
      }
    }
    return "";
  }
  function cookieSet(name, value, days) {
    var maxAge = Math.round(days * 86400);
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = name + "=" + encodeURIComponent(value) + "; Max-Age=" + maxAge +
      "; Path=/; SameSite=Lax" + secure;
  }
  function cookieDelete(name) {
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = name + "=; Max-Age=0; Path=/; SameSite=Lax" + secure;
    document.cookie = name + "=; Max-Age=0; Path=/; Domain=" + location.hostname + "; SameSite=Lax" + secure;
    document.cookie = name + "=; Max-Age=0; Path=/; Domain=." + location.hostname + "; SameSite=Lax" + secure;
  }
  function parseJson(value, fallback) {
    try { return value ? JSON.parse(value) : fallback; } catch (e) { return fallback; }
  }
  var consent = parseJson(cookieGet(CONSENT_COOKIE), null);
  if (!consent || consent.version !== CONSENT_VERSION) consent = null;
  function hasConsent(category) { return !!(consent && consent[category]); }
  function anonymousId(prefix) {
    var value = "";
    try { value = window.crypto && crypto.randomUUID ? crypto.randomUUID() : ""; } catch (e) {}
    if (!value) value = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
    return prefix + "_" + value;
  }
  function ensureAnalyticsIds() {
    if (!hasConsent("analytics")) return {};
    var visitor = cookieGet("omiro_visitor");
    if (!visitor) { visitor = anonymousId("v"); cookieSet("omiro_visitor", visitor, 365); }
    var session = cookieGet("omiro_session");
    if (!session) session = anonymousId("s");
    cookieSet("omiro_session", session, 30 / 1440); /* 30 minute sliding session */
    return { visitor_id: visitor, session_id: session };
  }
  function captureCampaign() {
    if (!hasConsent("marketing")) return;
    var q = new URLSearchParams(location.search);
    var keys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
    var campaign = {};
    keys.forEach(function (key) { if (q.get(key)) campaign[key] = q.get(key).slice(0, 100); });
    if (!Object.keys(campaign).length) return;
    campaign.landing_page = location.pathname;
    campaign.captured_at = new Date().toISOString();
    if (!cookieGet("omiro_campaign_first")) cookieSet("omiro_campaign_first", JSON.stringify(campaign), 90);
    cookieSet("omiro_campaign_last", JSON.stringify(campaign), 30);
  }
  function preferenceData() { return parseJson(cookieGet("omiro_prefs"), {}); }
  function savePreferences(patch) {
    if (!hasConsent("preferences")) return;
    var prefs = preferenceData();
    Object.keys(patch || {}).forEach(function (key) { prefs[key] = patch[key]; });
    prefs.updated_at = new Date().toISOString();
    cookieSet("omiro_prefs", JSON.stringify(prefs), 180);
  }
  function capturePreferences() {
    if (!hasConsent("preferences")) return;
    var patch = {};
    try { if (localStorage.getItem("omiro-theme")) patch.theme = localStorage.getItem("omiro-theme"); } catch (e) {}
    var panel = document.querySelector(".post-panel");
    if (panel && panel.getAttribute("data-category")) patch.last_category = panel.getAttribute("data-category").slice(0, 80);
    var q = new URLSearchParams(location.search);
    if (location.pathname.indexOf("feedback") > -1 || q.get("rating") || q.get("source")) {
      var rating = parseInt(q.get("rating"), 10);
      cookieSet("omiro_feedback_context", JSON.stringify({
        rating: rating >= 0 && rating <= 10 ? rating : null,
        source: (q.get("source") || "direct").slice(0, 50),
        guide_url: location.pathname,
        captured_at: new Date().toISOString()
      }), 30);
    }
    if (Object.keys(patch).length) savePreferences(patch);
  }
  function deleteCategoryCookies() {
    if (!hasConsent("analytics")) {
      ["omiro_visitor", "omiro_session", "_ga", "_gid", "_gat"].forEach(cookieDelete);
      document.cookie.split("; ").forEach(function (part) {
        var name = part.split("=")[0];
        if (/^_ga_/.test(name)) cookieDelete(name);
      });
    }
    if (!hasConsent("preferences")) ["omiro_prefs", "omiro_feedback_context"].forEach(cookieDelete);
    if (!hasConsent("marketing")) ["omiro_campaign_first", "omiro_campaign_last"].forEach(cookieDelete);
  }
  function loadGA() {
    if (!gaConfigured || gaLoaded || !hasConsent("analytics")) return;
    gaLoaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    document.head.appendChild(s);
    gtag("consent", "default", {
      analytics_storage: "granted", ad_storage: "denied",
      ad_user_data: "denied", ad_personalization: "denied"
    });
    gtag("js", new Date());
    var config = { send_page_view: false, anonymize_ip: true };
    if (isInternal) config.traffic_type = "internal";
    gtag("config", id, config);
  }
  function applyConsent() {
    deleteCategoryCookies();
    captureCampaign();
    capturePreferences();
    if (hasConsent("analytics")) {
      ensureAnalyticsIds();
      loadGA();
      pageView();
    }
  }
  function saveConsent(choices) {
    consent = {
      version: CONSENT_VERSION, necessary: true,
      analytics: !!choices.analytics, preferences: !!choices.preferences,
      marketing: !!choices.marketing, updated_at: new Date().toISOString()
    };
    cookieSet(CONSENT_COOKIE, JSON.stringify(consent), 180);
    window.dataLayer.push({ event: "consent_update", consent_analytics: consent.analytics,
      consent_preferences: consent.preferences, consent_marketing: consent.marketing });
    hideConsentUi();
    applyConsent();
  }

  var consentUi = null;
  function hideConsentUi() {
    if (consentUi) consentUi.remove();
    consentUi = null;
    showCookieSettingsButton();
  }
  function showCookieSettingsButton() {
    if (!document.body || document.querySelector(".omiro-cookie-settings")) return;
    var button = document.createElement("button");
    button.type = "button";
    button.className = "omiro-cookie-settings";
    button.setAttribute("aria-label", "Cookie settings");
    button.title = "Cookie settings";
    button.innerHTML =
      '<svg class="omiro-cookie-settings-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' +
      '<path d="M21 12.8A9 9 0 1 1 11.2 3a3.5 3.5 0 0 0 3.3 4.5A3.5 3.5 0 0 0 19 10a3.6 3.6 0 0 0 2 2.8Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<circle cx="8.5" cy="10" r="1.15" fill="currentColor"/><circle cx="12" cy="15.5" r="1.15" fill="currentColor"/><circle cx="16" cy="16.5" r="1.15" fill="currentColor"/></svg>' +
      '<span class="omiro-cookie-settings-label">Cookie settings</span>';
    button.addEventListener("click", function () { showConsentUi(true); });
    document.body.appendChild(button);
  }
  function showConsentUi(customize) {
    if (!document.body) return;
    if (consentUi) consentUi.remove();
    var current = consent || { analytics: false, preferences: false, marketing: false };
    consentUi = document.createElement("section");
    consentUi.className = "omiro-consent";
    consentUi.setAttribute("role", "dialog");
    consentUi.setAttribute("aria-label", "Cookie choices");
    consentUi.innerHTML =
      '<div class="omiro-consent-card">' +
      '<h2>Your cookie choices</h2>' +
      '<p>We use necessary cookies to remember this choice. With your permission, analytics cookies help us see which guides are useful, preference cookies remember reading choices, and marketing cookies remember campaign sources. We do not use fingerprinting or sell personal data. Read our <a href="/cookie-policy.html">Cookie Policy</a>.</p>' +
      '<div class="omiro-consent-options" ' + (customize ? '' : 'hidden') + '>' +
      '<label><span><strong>Necessary</strong><small>Required for consent and security. Always on.</small></span><input type="checkbox" checked disabled></label>' +
      '<label><span><strong>Analytics</strong><small>Anonymous visitor, session and reading events.</small></span><input type="checkbox" data-consent="analytics" ' + (current.analytics ? 'checked' : '') + '></label>' +
      '<label><span><strong>Preferences</strong><small>Theme, category, reading progress and feedback context.</small></span><input type="checkbox" data-consent="preferences" ' + (current.preferences ? 'checked' : '') + '></label>' +
      '<label><span><strong>Marketing</strong><small>First and last campaign source. No advertising cookies are loaded.</small></span><input type="checkbox" data-consent="marketing" ' + (current.marketing ? 'checked' : '') + '></label>' +
      '</div>' +
      '<div class="omiro-consent-actions">' +
      '<button type="button" class="omiro-consent-reject">Reject non-essential</button>' +
      '<button type="button" class="omiro-consent-customize">' + (customize ? 'Save choices' : 'Customize') + '</button>' +
      '<button type="button" class="omiro-consent-accept">Accept all</button>' +
      '</div></div>';
    document.body.appendChild(consentUi);
    consentUi.querySelector(".omiro-consent-accept").addEventListener("click", function () {
      saveConsent({ analytics: true, preferences: true, marketing: true });
    });
    consentUi.querySelector(".omiro-consent-reject").addEventListener("click", function () {
      saveConsent({ analytics: false, preferences: false, marketing: false });
    });
    consentUi.querySelector(".omiro-consent-customize").addEventListener("click", function () {
      var options = consentUi.querySelector(".omiro-consent-options");
      if (options.hidden) { showConsentUi(true); return; }
      saveConsent({
        analytics: consentUi.querySelector('[data-consent="analytics"]').checked,
        preferences: consentUi.querySelector('[data-consent="preferences"]').checked,
        marketing: consentUi.querySelector('[data-consent="marketing"]').checked
      });
    });
  }
  function injectConsentStyles() {
    if (document.querySelector("#omiro-consent-styles")) return;
    var style = document.createElement("style");
    style.id = "omiro-consent-styles";
    style.textContent =
      ".omiro-consent{position:fixed;inset:auto 16px 16px 16px;z-index:9999;display:flex;justify-content:center;font-family:Arial,Helvetica,sans-serif}" +
      ".omiro-consent-card{width:min(760px,100%);box-sizing:border-box;background:#fff;color:#172033;border:1px solid #c7ddfb;border-radius:20px;box-shadow:0 18px 50px rgba(2,6,23,.25);padding:20px}" +
      ".omiro-consent h2{margin:0 0 8px;color:#071a38;font-size:22px}.omiro-consent p{margin:0;line-height:1.55;font-size:15px}" +
      ".omiro-consent a{color:#1767d8;font-weight:700}.omiro-consent-options{display:grid;gap:8px;margin-top:16px}" +
      ".omiro-consent-options[hidden]{display:none}.omiro-consent-options label{display:flex;justify-content:space-between;gap:16px;align-items:center;background:#eff6ff;border:1px solid #dbeafe;border-radius:14px;padding:12px}" +
      ".omiro-consent-options small{display:block;color:#52627a;margin-top:3px;line-height:1.4}.omiro-consent-options input{width:22px;height:22px;flex:0 0 auto}" +
      ".omiro-consent-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.omiro-consent-actions button{border-radius:999px;padding:12px 18px;font-weight:700;cursor:pointer;border:1px solid #1767d8}" +
      ".omiro-consent .omiro-consent-actions button.omiro-consent-reject,.omiro-consent .omiro-consent-actions button.omiro-consent-customize{background:#fff!important;color:#0b3b8f!important}.omiro-consent .omiro-consent-actions button.omiro-consent-accept{background:#1767d8!important;color:#fff!important}" +
      ".omiro-cookie-settings{position:fixed;left:10px;bottom:10px;z-index:9998;display:inline-flex;align-items:center;gap:7px;box-sizing:border-box;border:1px solid #c7ddfb;background:#fff;color:#0b3b8f;border-radius:999px;padding:9px 13px;font:700 13px Arial,sans-serif;box-shadow:0 8px 24px rgba(2,6,23,.16);cursor:pointer}" +
      ".omiro-cookie-settings-icon{display:none;flex:0 0 auto}.omiro-cookie-settings:focus-visible{outline:3px solid #1767d8;outline-offset:2px}" +
      "@media(max-width:760px){.omiro-cookie-settings{left:max(10px,env(safe-area-inset-left));bottom:calc(10px + env(safe-area-inset-bottom));width:44px;height:44px;min-height:44px;padding:0;border-radius:50%;justify-content:center}" +
      ".omiro-cookie-settings-icon{display:block}.omiro-cookie-settings-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
      "body{padding-bottom:calc(64px + env(safe-area-inset-bottom))}html{scroll-padding-bottom:calc(64px + env(safe-area-inset-bottom))}}" +
      "@media(max-width:600px){.omiro-consent{inset:auto 10px 10px 10px}.omiro-consent-card{padding:16px;border-radius:16px}.omiro-consent-actions{display:grid}.omiro-consent-actions button{width:100%}}";
    document.head.appendChild(style);
  }
  function initConsentUi() {
    injectConsentStyles();
    var forceOpen = /[?&]cookie-settings=1/.test(location.search);
    if (!consent || forceOpen) showConsentUi(false);
    else showCookieSettingsButton();
    applyConsent();
  }
  window.omiroConsent = {
    get: function () { return consent; },
    open: function () { injectConsentStyles(); showConsentUi(true); },
    set: saveConsent
  };

  /* Keep owner/debug flags out of reported paths, keep UTMs. */
  function cleanSearch() {
    try {
      var q = new URLSearchParams(location.search);
      q.delete(INTERNAL_KEY);
      q.delete("ga_debug");
      var rest = q.toString();
      return rest ? "?" + rest : "";
    } catch (e) { return location.search; }
  }
  function cleanPath() { return location.pathname + cleanSearch(); }

  function metaContent(selector) {
    var el = document.querySelector(selector);
    return el ? (el.getAttribute("content") || "").trim() : "";
  }
  function schemaArticle() {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      var data;
      try { data = JSON.parse(scripts[i].textContent); } catch (e) { continue; }
      var nodes = Array.isArray(data) ? data : (data["@graph"] || [data]);
      for (var j = 0; j < nodes.length; j++) {
        var type = nodes[j] && nodes[j]["@type"];
        if (type === "Article" || type === "BlogPosting" || type === "NewsArticle") return nodes[j];
      }
    }
    return {};
  }
  function dateOnly(value) {
    var match = String(value || "").match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : "";
  }

  /* Content dimensions, recomputed on every page_view so SPA route
     changes report the new page. Empty values are omitted, never
     invented: a page without schema simply sends fewer dimensions. */
  var dimensions = null;
  function contentDimensions() {
    var schema = schemaArticle();
    var panel = document.querySelector(".post-panel");
    var ogType = metaContent('meta[property="og:type"]');
    var path = location.pathname;
    var type = "page";
    if (ogType === "article" || panel) type = "article";
    else if (path === "/" || path === "/index.html") type = "home";
    else if (/^\/(blog\.html|blog-page-\d+\.html)$/.test(path)) type = "blog_index";
    else if (path.indexOf("/category/") === 0) type = "category";
    else if (path.indexOf("/author/") === 0) type = "author";
    else if (/services\.html$/.test(path)) type = "service";

    var author = metaContent('meta[name="author"]');
    if (!author && schema.author && schema.author.name) author = schema.author.name;
    var dims = {
      content_type: type,
      content_category: (panel && panel.getAttribute("data-category")) ||
        schema.articleSection ||
        metaContent('meta[property="article:section"]') || "",
      content_author: author || "",
      publish_date: dateOnly(schema.datePublished ||
        metaContent('meta[property="article:published_time"]')),
      modified_date: dateOnly(schema.dateModified ||
        metaContent('meta[property="article:modified_time"]')),
      content_language: document.documentElement.lang || schema.inLanguage || ""
    };
    if (type === "article") {
      dims.article_slug = path.split("/").pop().replace(/\.html$/, "");
    }
    var words = parseInt(schema.wordCount, 10);
    if (words > 0) dims.word_count = words;
    Object.keys(dims).forEach(function (key) {
      if (typeof dims[key] === "string") dims[key] = dims[key].slice(0, 100);
      if (!dims[key]) delete dims[key];
    });
    return dims;
  }

  function track(name, params) {
    var payload = {};
    var dims = dimensions || (dimensions = contentDimensions());
    Object.keys(dims).forEach(function (key) { payload[key] = dims[key]; });
    Object.keys(params || {}).forEach(function (key) { payload[key] = params[key]; });
    payload.page_path = cleanPath();
    payload.page_title = document.title;
    if (isInternal) payload.traffic_type = "internal";
    if (/[?&]ga_debug=1/.test(location.search)) payload.debug_mode = true;
    if (!hasConsent("analytics")) return;
    var ids = ensureAnalyticsIds();
    payload.visitor_id = ids.visitor_id;
    payload.session_id = ids.session_id;
    if (hasConsent("marketing")) {
      var lastCampaign = parseJson(cookieGet("omiro_campaign_last"), {});
      ["utm_source", "utm_medium", "utm_campaign"].forEach(function (key) {
        if (lastCampaign[key]) payload[key] = lastCampaign[key];
      });
    }
    window.dataLayer.push(Object.assign({ event: name }, payload));
    if (gaConfigured) { loadGA(); gtag("event", name, payload); }
    if (endpoint && navigator.sendBeacon) {
      try {
        navigator.sendBeacon(endpoint, new Blob([JSON.stringify({
          event_name: name, occurred_at: new Date().toISOString(), properties: payload
        })], { type: "application/json" }));
      } catch (e) {}
    }
    if (payload.debug_mode) console.log("[analytics]", name, payload);
  }
  window.omiroTrack = track;

  var lastPath = "";
  function pageView() {
    var path = cleanPath();
    if (path === lastPath) return;
    lastPath = path;
    dimensions = contentDimensions();
    resetEngagedRead();
    track("page_view", { page_location: location.origin + path });
    resetScrollDepth();
  }

  /* SPA route changes (React router uses history API) */
  ["pushState", "replaceState"].forEach(function (method) {
    var original = history[method];
    history[method] = function () {
      var result = original.apply(this, arguments);
      setTimeout(pageView, 60);
      return result;
    };
  });
  window.addEventListener("popstate", function () { setTimeout(pageView, 60); });

  function labelOf(el) {
    return (el.getAttribute("aria-label") || el.innerText || el.textContent || el.href || "")
      .replace(/\s+/g, " ").trim().slice(0, 80);
  }
  function locationOf(el) {
    if (el.closest(".topbar")) return "header";
    if (el.closest("footer")) return "footer";
    if (el.closest(".card")) return "resource_card";
    return "page";
  }

  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("a,button,[role='button'],summary") : null;
    if (!el) return;
    var label = labelOf(el);
    var loc = locationOf(el);
    track("button_click", { button_label: label, button_location: loc, link_url: el.href || "" });
    if (el.href && el.href.indexOf("wa.me/") > -1) track("whatsapp_click", { button_label: label, button_location: loc, link_url: el.href });
    if (el.href && /^mailto:/i.test(el.getAttribute("href") || "")) track("email_click", { button_label: label, button_location: loc });
    if (el.href && /\/feedback\.html(?:[?#]|$)/.test(el.href)) track("feedback_open", { button_label: label, button_location: loc, link_url: el.href });
    if (el.href) {
      try {
        var destination = new URL(el.href, location.href);
        if (/^https?:$/.test(destination.protocol)) {
          if (destination.hostname !== location.hostname && destination.hostname !== "wa.me") {
            track("outbound_click", { button_label: label, button_location: loc, link_url: destination.href, destination_domain: destination.hostname });
          } else {
            track("internal_link_click", { button_label: label, button_location: loc, link_url: destination.pathname });
            if (destination.pathname.indexOf("/category/") === 0) {
              var category = destination.pathname.split("/").pop().replace(/\.html$/, "");
              track("category_click", { category_slug: category, button_label: label, button_location: loc });
              savePreferences({ last_category: category });
            }
          }
        }
      } catch (e) {}
    }
    if (el.classList.contains("coffee-button")) track("coffee_click", { button_location: loc });
    else if (el.classList.contains("support-button")) track("support_click", { button_location: loc });
    else if (el.classList.contains("download-button")) track("download_click", { button_label: label });
    else if (el.closest(".card")) track("resource_click", { button_label: label, link_url: el.href || "" });
    else if (el.classList.contains("theme-toggle")) {
      track("theme_toggle", { button_label: label });
      setTimeout(function () {
        try { savePreferences({ theme: localStorage.getItem("omiro-theme") || "" }); } catch (e) {}
      }, 0);
    }
  }, true);

  var depths = [25, 50, 75, 100], sentDepths = {}, sentArticleDepths = {};
  function resetScrollDepth() { sentDepths = {}; sentArticleDepths = {}; }

  /* article_engaged_read: fires once per article view, only when
     BOTH conditions are met, in any order:
       1. the reader has scrolled through at least 75% of the
          article body (.post-body, not the whole page with its
          header, related stories and footer), and
       2. the page has been visible for at least 30 seconds.
     Scrolling straight to the bottom does not fire it, and
     leaving the tab open unread does not fire it either.
     Tune ENGAGED_SECONDS here if the owner wants a stricter read. */
  var ENGAGED_SECONDS = 30;
  var engagedFired = false, visibleSeconds = 0, maxArticlePct = 0, lastTick = Date.now(), lastSavedProgress = -1;
  function resetEngagedRead() {
    engagedFired = false;
    visibleSeconds = 0;
    maxArticlePct = 0;
    lastTick = Date.now();
  }
  function articleProgress() {
    var body = document.querySelector(".post-body") ||
      document.querySelector(".post-panel");
    if (!body || !body.offsetHeight) return 0;
    var top = body.getBoundingClientRect().top + window.scrollY;
    var seen = window.scrollY + window.innerHeight - top;
    return Math.max(0, Math.min(100, Math.round((seen / body.offsetHeight) * 100)));
  }
  function checkEngagedRead() {
    if (!dimensions || dimensions.content_type !== "article") return;
    maxArticlePct = Math.max(maxArticlePct, articleProgress());
    depths.forEach(function (depth) {
      if (maxArticlePct >= depth && !sentArticleDepths[depth]) {
        sentArticleDepths[depth] = true;
        track("article_read_progress", { percent_read: depth });
      }
    });
    if (hasConsent("preferences") && maxArticlePct > 0 && (maxArticlePct >= lastSavedProgress + 5 || maxArticlePct === 100)) {
      lastSavedProgress = maxArticlePct;
      savePreferences({ reading_progress: {
        article_slug: dimensions.article_slug || location.pathname,
        percent: maxArticlePct, updated_at: new Date().toISOString()
      }});
    }
    if (!engagedFired && maxArticlePct >= 75 && visibleSeconds >= ENGAGED_SECONDS) {
      engagedFired = true;
      track("article_engaged_read", {
        scroll_percent: maxArticlePct,
        engaged_seconds: Math.round(visibleSeconds)
      });
    }
  }
  /* Visible-time clock: background tabs do not count as reading. */
  setInterval(function () {
    var now = Date.now();
    if (document.visibilityState === "visible") {
      visibleSeconds += Math.min((now - lastTick) / 1000, 2);
    }
    lastTick = now;
    checkEngagedRead();
  }, 1000);

  var scrollTicking = false;
  window.addEventListener("scroll", function () {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(function () {
      scrollTicking = false;
      checkEngagedRead();
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 0) return;
      var pct = Math.round((window.scrollY / max) * 100);
      depths.forEach(function (d) {
        if (pct >= d && !sentDepths[d]) {
          sentDepths[d] = true;
          track("scroll_depth", { percent_scrolled: d });
        }
      });
    });
  }, { passive: true });

  function safeSearchTerm(value) {
    return String(value || "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
      .replace(/(?:\+?\d[\s-]?){7,}\d/g, "[number]").replace(/\s+/g, " ").trim().slice(0, 80);
  }
  document.addEventListener("submit", function (event) {
    var form = event.target;
    if (!form || !form.querySelector) return;
    var search = form.querySelector('input[type="search"],input[name="q"],input[name="query"],input[name="search"]');
    if (search && search.value.trim()) {
      track("search_use", { search_term: safeSearchTerm(search.value), search_length: search.value.trim().length });
    }
    var isFeedback = /feedback/.test(location.pathname) || /feedback/.test(form.id || "") ||
      /feedback/.test(form.className || "") || /web3forms/.test(form.action || "");
    if (isFeedback && (!form.checkValidity || form.checkValidity())) {
      var rating = form.querySelector('input[name="rating"]:checked,input[name="nps_rating"]:checked');
      track("feedback_submit", { feedback_rating: rating ? parseInt(rating.value, 10) : null });
    }
  }, true);
  var searchTimer = null;
  document.addEventListener("input", function (event) {
    var el = event.target;
    if (!el || !(el.type === "search" || /^(q|query|search)$/.test(el.name || ""))) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      if (el.value.trim().length >= 3) {
        track("search_use", { search_term: safeSearchTerm(el.value), search_length: el.value.trim().length });
      }
    }, 900);
  }, true);

  var pageStartedAt = Date.now(), timeBucketSent = false;
  function sendTimeBucket() {
    if (timeBucketSent) return;
    var seconds = Math.round(visibleSeconds || ((Date.now() - pageStartedAt) / 1000));
    var bucket = seconds >= 300 ? "300+" : seconds >= 120 ? "120-299" :
      seconds >= 60 ? "60-119" : seconds >= 30 ? "30-59" : seconds >= 10 ? "10-29" : "0-9";
    timeBucketSent = true;
    track("time_on_page_bucket", { time_bucket: bucket, visible_seconds: seconds });
  }
  window.addEventListener("pagehide", sendTimeBucket);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") sendTimeBucket();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initConsentUi);
  } else {
    initConsentUi();
  }
})();

/* Omiro image resilience (2026-12-26): external licensed images sometimes
   fail on first load (Wikimedia 429 rate-limit when many cards load at
   once, slow network). Retry once with a smaller variant, then once more
   after a delay, so cards do not stay blank. Same licensed image, only
   the CDN size parameter changes. */
(function () {
  function smaller(src) {
    if (src.indexOf("thumb.wikimedia.org") > -1) return src.replace(/\/\d+px-/, "/500px-");
    if (src.indexOf("images.unsplash.com") > -1) return src.replace(/w=\d+/, "w=640");
    if (src.indexOf("images.pexels.com") > -1) return src.replace(/w=\d+/, "w=640");
    return src;
  }
  function retry(img) {
    var n = parseInt(img.getAttribute("data-img-retry") || "0", 10);
    if (n >= 2 || !/^https:\/\//.test(img.src)) return;
    img.setAttribute("data-img-retry", String(n + 1));
    var src = img.src;
    /* Exponential backoff with jitter (item 21): 400ms, then 1600ms,
       each plus up to 250ms random spread so many failed cards do
       not retry the image CDN in the same instant (backpressure). */
    var delay = 400 * Math.pow(4, n) + Math.floor(Math.random() * 250);
    setTimeout(function () {
      /* If the image was swapped meanwhile (Top Story rotation),
         do not overwrite the new image with this stale retry. */
      if (img.src !== src) return;
      img.src = n === 0 ? smaller(src) : src.split("#")[0] + "#retry" + n;
    }, delay);
  }
  document.addEventListener("error", function (e) {
    if (e.target && e.target.tagName === "IMG") retry(e.target);
  }, true);
  function scan() {
    var imgs = document.querySelectorAll("img");
    for (var i = 0; i < imgs.length; i++) {
      if (imgs[i].complete && imgs[i].naturalWidth === 0 && imgs[i].src) retry(imgs[i]);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
  setTimeout(scan, 4000);
})();

/* Omiro sitewide engineering enhancements (2026-12-26).
   Static site, no backend: these cover the client-side items of the
   30-point checklist. See ENGINEERING-CHECKLIST-30.md for the audit. */
(function () {
  "use strict";
  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }
  ready(function () {
    /* Item 9: skip link plus a focusable main landmark on every page. */
    var main = document.querySelector("main");
    if (main && !document.querySelector(".skip-link")) {
      if (!main.id) main.id = "main-content";
      main.setAttribute("tabindex", "-1");
      var skip = document.createElement("a");
      skip.className = "skip-link";
      skip.href = "#" + main.id;
      skip.textContent = "Skip to content";
      document.body.insertBefore(skip, document.body.firstChild);
    }
    /* Item 10: reduced motion pauses the animated logo video. */
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.querySelectorAll("video.omiro-logo-anim").forEach(function (v) {
        v.removeAttribute("autoplay"); v.pause();
      });
    }
    /* Item 11: keep scroll position on listing pages. Returning from
       an article lands where the reader left the list. */
    var listing = /\/(blog\.html|category\/|author\/|tech-buy-sell\.html|services\.html)/.test(location.pathname) ||
      location.pathname === "/" || location.pathname === "/index.html";
    if (listing && "sessionStorage" in window) {
      var key = "omiro-scroll:" + location.pathname;
      var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      if (nav && nav.type === "back_forward") {
        var saved = parseInt(sessionStorage.getItem(key) || "0", 10);
        if (saved > 0) setTimeout(function () { window.scrollTo(0, saved); }, 60);
      }
      var ticking = false;
      window.addEventListener("scroll", function () {
        if (ticking) return; ticking = true;
        requestAnimationFrame(function () {
          ticking = false;
          try { sessionStorage.setItem(key, String(Math.round(window.scrollY))); } catch (e) {}
        });
      }, { passive: true });
    }
    /* Item 6: pressed feedback that assistive tech can also see. */
    document.addEventListener("pointerdown", function (e) {
      var el = e.target.closest && e.target.closest("button,a.request-btn,a.coffee-button,a.support-button");
      if (!el) return;
      el.classList.add("is-pressed");
      setTimeout(function () { el.classList.remove("is-pressed"); }, 220);
    }, { passive: true });
    /* Items 4, 5, 14: form validation, inline error state with a
       clear message, and a duplicate-submit guard. Forms open the
       visitor email app (mailto), nothing is stored on the site. */
    document.querySelectorAll("form").forEach(function (form) {
      form.setAttribute("novalidate", "");
      form.querySelectorAll("input,textarea").forEach(function (field) {
        if (!field.maxLength || field.maxLength < 0) {
          field.maxLength = field.tagName === "TEXTAREA" ? 2000 : 200;
        }
      });
      form.addEventListener("submit", function (e) {
        if (form.dataset.submitting === "1") { e.preventDefault(); return; }
        var problem = null;
        form.querySelectorAll("[required]").forEach(function (field) {
          var value = (field.value || "").trim();
          var bad = !value ||
            (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) ||
            (field.type === "url" && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(value));
          field.setAttribute("aria-invalid", bad ? "true" : "false");
          if (bad && !problem) problem = field;
        });
        var box = form.querySelector(".form-error");
        if (problem) {
          e.preventDefault();
          if (!box) {
            box = document.createElement("p");
            box.className = "form-error"; box.setAttribute("role", "alert");
            form.appendChild(box);
          }
          box.textContent = problem.type === "email"
            ? "Please enter a valid email address, then try again."
            : problem.type === "url"
              ? "Please enter your full website address, starting with https://, then try again."
              : "Please fill in the highlighted field, then try again.";
          problem.focus();
          return;
        }
        if (box) box.remove();
        form.dataset.submitting = "1";
        var btn = form.querySelector('[type="submit"]');
        if (btn) { btn.setAttribute("aria-busy", "true"); }
        setTimeout(function () {
          form.dataset.submitting = "";
          if (btn) btn.removeAttribute("aria-busy");
        }, 3000);
      }, true);
    });
  });
})();

/* Visible title style normalization for listing pages. */
(function () {
  function fixTitles() {
    document.querySelectorAll("h1,h2,h3,h2 a,h3 a,.headline-title,.portal-headline-title,.trend-pill,strong,a,p,li,span").forEach(function (node) {
      if (node.children.length) return;
      var next = node.textContent
        .replace(/\bWi Fi\b/g, "Wi-Fi")
        .replace(/\bUSB C\b/g, "USB-C")
        .replace(/\bE Reader\b/g, "E-reader")
        .replace(/\be Reader\b/g, "e-reader")
        .replace(/\bE reader\b/g, "E-reader")
        .replace(/\be reader\b/g, "e-reader");
      if (next !== node.textContent) node.textContent = next;
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fixTitles);
  else fixTitles();
  [300, 1000, 2500].forEach(function (ms) { setTimeout(fixTitles, ms); });
  if (window.MutationObserver) {
    var timer = null;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(fixTitles, 150);
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
})();
