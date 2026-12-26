/* Omiro.pk | Google Analytics 4 (ready to switch on)
   ID assets/site-config.js mein likho. Events:
   page_view (har page + SPA route change), button_click (har button/link,
   label + location ke saath), coffee_click, support_click, download_click,
   resource_click, popup_shown, popup_closed, copy_details, scroll_depth. */
(function () {
  "use strict";
  var id = (window.OMIRO_CONFIG && window.OMIRO_CONFIG.GA4_MEASUREMENT_ID || "").trim();
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;

  var enabled = /^G-[A-Z0-9]+$/i.test(id);
  if (enabled) {
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    document.head.appendChild(s);
    gtag("js", new Date());
    gtag("config", id, { send_page_view: false });
  }

  function track(name, params) {
    var payload = params || {};
    payload.page_path = location.pathname + location.search;
    payload.page_title = document.title;
    if (enabled) gtag("event", name, payload);
    if (/[?&]ga_debug=1/.test(location.search)) console.log("[analytics]", name, payload);
  }
  window.omiroTrack = track;

  var lastPath = "";
  function pageView() {
    var path = location.pathname + location.search;
    if (path === lastPath) return;
    lastPath = path;
    track("page_view", { page_location: location.href });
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
    if (el.closest(".coffee-popup")) return "coffee_popup";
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
    if (el.classList.contains("coffee-button")) track("coffee_click", { button_location: loc });
    else if (el.classList.contains("support-button")) track("support_click", { button_location: loc });
    else if (el.classList.contains("download-button")) track("download_click", { button_label: label });
    else if (el.closest(".card")) track("resource_click", { button_label: label, link_url: el.href || "" });
    else if (el.classList.contains("theme-toggle")) track("theme_toggle", { button_label: label });
  }, true);

  var depths = [25, 50, 75, 100], sentDepths = {};
  function resetScrollDepth() { sentDepths = {}; }
  var scrollTicking = false;
  window.addEventListener("scroll", function () {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(function () {
      scrollTicking = false;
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", pageView);
  } else {
    pageView();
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
    setTimeout(function () {
      img.src = n === 0 ? smaller(src) : src.split("#")[0] + "#retry" + n;
    }, n === 0 ? 400 : 2500);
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
