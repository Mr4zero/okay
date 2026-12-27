/* Omiro.pk | Google Analytics 4. Events: page_view, button_click,
   coffee_click, support_click, download_click, resource_click,
   popup_shown, popup_closed, copy_details, scroll_depth. */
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
