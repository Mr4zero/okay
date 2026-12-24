/* Omiro.pk — Liquid Glass runtime (lean)
   - specular highlight follows the pointer on glass surfaces
   - "Support" + "Coffee" buttons in header + footer (all original
     buttons/links left exactly as they were); Coffee opens the
     support page in a new tab
   - coffee popup once per session after 10s (never repeats/blocks), close (x) top-right
   - guide popup safety: Escape closes, scroll locks while open */
(function () {
  "use strict";
  var SUPPORT_HREF = "mailto:omiro.pk@aol.com?subject=Support%20Omiro";
  var COFFEE_HREF = "/support.html";
  var BLOG_HREF = "/blog.html";
  var GLASS_SELECTOR = ".topbar,.hero,.catalog,.card,.upload-panel,.faq,footer,.search,.guide-modal,.coffee-card,.blog-card,.blog-hero,.post-panel,button,.nav a,.support-button,.coffee-button";

  function track(name, params) {
    if (window.omiroTrack) window.omiroTrack(name, params || {});
  }

  function makeButton(className, href, text, attr) {
    var a = document.createElement("a");
    a.className = className;
    a.href = href;
    a.textContent = text;
    a.setAttribute(attr, "1");
    return a;
  }

  function injectButtons() {
    /* Blog goes before Support so the order stays:
       Resources, FAQ, Follow, Blog, Support, Coffee */
    function addBlog(container) {
      if (!container || container.querySelector("[data-lg-blog]")) return;
      var blog = makeButton("", BLOG_HREF, "Blog", "data-lg-blog");
      var support = container.querySelector("[data-lg-support]");
      if (support) container.insertBefore(blog, support);
      else container.appendChild(blog);
    }
    var nav = document.querySelector(".topbar .nav");
    addBlog(nav);
    if (nav && !nav.querySelector("[data-lg-support]")) {
      nav.appendChild(makeButton("support-button", SUPPORT_HREF, "Support", "data-lg-support"));
    }
    if (nav && !nav.querySelector("[data-lg-coffee]")) {
      var coffee = makeButton("coffee-button", COFFEE_HREF, "☕ Coffee", "data-lg-coffee");
      coffee.target = "_blank"; coffee.rel = "noopener";
      nav.appendChild(coffee);
    }
    var footer = document.querySelector("footer");
    addBlog(footer);
    if (footer && !footer.querySelector("[data-lg-support]")) {
      footer.appendChild(makeButton("support-button", SUPPORT_HREF, "Support", "data-lg-support"));
    }
    if (footer && !footer.querySelector("[data-lg-coffee]")) {
      var fCoffee = makeButton("coffee-button", COFFEE_HREF, "☕ Coffee", "data-lg-coffee");
      fCoffee.target = "_blank"; fCoffee.rel = "noopener";
      footer.appendChild(fCoffee);
    }
  }

  /* ---------- coffee popup ---------- */
  var BANK = {
    title: "Usama",
    account: "024775266592",
    iban: "PK57RQMI0000024775266592",
    bank: "Raqami Bank PK"
  };

  function detailRow(label, value, copyValue) {
    return '<div class="coffee-row"><span>' + label + '</span>' +
      '<strong>' + value + '</strong>' +
      '<button type="button" class="coffee-copy" data-copy="' + copyValue +
      '" aria-label="Copy ' + label + '">Copy</button></div>';
  }

  function buildPopup() {
    var wrap = document.createElement("div");
    wrap.className = "coffee-popup-backdrop";
    wrap.innerHTML =
      '<section class="coffee-popup" role="dialog" aria-modal="true" aria-labelledby="coffee-title">' +
        '<button type="button" class="coffee-close" aria-label="Close">✕</button>' +
        '<div class="coffee-brand"><img src="/omiro-mark.png" alt="Omiro logo"><b>omiro.pk</b></div>' +
        '<div class="coffee-cup" aria-hidden="true">☕</div>' +
        '<h2 id="coffee-title">Buy us a coffee</h2>' +
        '<p>If Omiro&rsquo;s free resources helped you and you find it appropriate, ' +
        'you can support us with a coffee. Every contribution helps us keep ' +
        'creating free guides for everyone. Thank you!</p>' +
        '<div class="coffee-bank">' +
          '<div class="coffee-bank-logo"><img src="/raqami-logo.webp" alt="Raqami Islamic Digital Bank logo"></div>' +
          detailRow("Account title", BANK.title, BANK.title) +
          detailRow("Account number", BANK.account, BANK.account) +
          detailRow("IBAN", BANK.iban, BANK.iban) +
          detailRow("Bank", BANK.bank, BANK.bank) +
        '</div>' +
        '<a class="coffee-open-page" href="' + COFFEE_HREF + '" target="_blank" rel="noopener">Open support page</a>' +
      '</section>';
    return wrap;
  }

  var popupEl = null;
  function closePopup(reason) {
    if (!popupEl) return;
    popupEl.remove();
    popupEl = null;
    if (!document.querySelector(".modal-backdrop")) {
      document.documentElement.style.overflow = "";
    }
    track("popup_closed", { popup_name: "coffee", close_reason: reason || "close_button" });
  }

  function showPopup(trigger) {
    if (popupEl || document.querySelector(".modal-backdrop")) return;
    if (/support\.html$/.test(location.pathname)) return;
    popupEl = buildPopup();
    document.body.appendChild(popupEl);
    document.documentElement.style.overflow = "hidden";
    popupEl.querySelector(".coffee-close").addEventListener("click", function () { closePopup("close_button"); });
    popupEl.addEventListener("click", function (e) { if (e.target === popupEl) closePopup("backdrop"); });
    popupEl.querySelectorAll(".coffee-copy").forEach(function (btn) {
      btn.addEventListener("click", function () { copyText(btn.getAttribute("data-copy"), btn); });
    });
    var closeBtn = popupEl.querySelector(".coffee-close");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    track("popup_shown", { popup_name: "coffee", trigger: trigger || "load" });
  }

  function copyText(text, btn) {
    function done() {
      var old = btn.textContent;
      btn.textContent = "Copied ✓";
      setTimeout(function () { btn.textContent = old; }, 1600);
      track("copy_details", { detail: btn.getAttribute("aria-label") || "" });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      ta.remove(); done();
    }
  }
  window.omiroCopy = copyText;


  /* ---------- replace temporary-upload block with a useful section ----------
     Visitors come for free resources; a temporary upload that vanishes on
     refresh helps nobody. This section turns that space into resource
     requests, custom-work enquiries and coffee support. */
  function replaceUploadPanel() {
    var panel = document.querySelector(".upload-panel");
    if (!panel || panel.hasAttribute("data-lg-request")) return;
    panel.setAttribute("data-lg-request", "1");
    panel.classList.add("request-panel");
    panel.innerHTML =
      '<p class="eyebrow">REQUEST &amp; CUSTOM WORK</p>' +
      '<h2>Can&rsquo;t find what you need?</h2>' +
      '<p class="request-lead">Tell Omiro what you are looking for. Request a free resource, ' +
      'get a component or website built for your project, or support the free guides with a coffee.</p>' +
      '<div class="request-grid">' +
        '<article class="request-card"><div class="request-icon" aria-hidden="true">🧩</div>' +
          '<h3>Request a free resource</h3>' +
          '<p>Missing a UI component or guide? Ask for it and it may join the free library for everyone.</p>' +
          '<a class="request-btn" href="mailto:omiro.pk@aol.com?subject=Resource%20request%20for%20Omiro&body=Assalamualaikum%20Omiro%2C%0A%0AI%20would%20like%20to%20request%20this%20resource%3A%0A%0A">Request a resource</a></article>' +
        '<article class="request-card"><div class="request-icon" aria-hidden="true">💻</div>' +
          '<h3>Build with Omiro</h3>' +
          '<p>Need a premium website, custom software or a ready-to-use component for your own project?</p>' +
          '<a class="request-btn" href="mailto:omiro.pk@aol.com?subject=Project%20enquiry%20for%20Omiro&body=Assalamualaikum%20Omiro%2C%0A%0AI%20want%20to%20build%3A%0A%0A">Start a project</a></article>' +
        '<article class="request-card"><div class="request-icon" aria-hidden="true">☕</div>' +
          '<h3>Support free guides</h3>' +
          '<p>If a free resource saved your time, a small coffee helps Omiro keep creating more.</p>' +
          '<a class="coffee-button" href="/support.html" target="_blank" rel="noopener">☕ Buy us a coffee</a></article>' +
      '</div>';
  }

  /* ---------- homepage latest blog, synced from /blog.html ----------
     blog.html is the single source of truth: the homepage fetches it,
     reads the newest 8 posts from [data-post-card] elements (deduped
     by data-slug, so featured/side/headline/popular repeats on the
     blog page cannot break sync) and renders a featured layout:
     1 large featured story + 2 side stories + headlines list.
     Publish a post on blog.html and it appears here automatically. */
  var homeBlogHTML = null;
  var homeBlogFetching = false;
  function escHtml(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function catSlug(cat) {
    return String(cat || "").toLowerCase().replace(/&/g, " ")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function formatDate(p) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.date || "");
    if (!m) return p.dateText || p.date || "";
    var months = ["January","February","March","April","May","June","July",
      "August","September","October","November","December"];
    return parseInt(m[3], 10) + " " + months[parseInt(m[2], 10) - 1] + " " + m[1];
  }
  function postMetaHTML(p) {
    return '<p class="blog-meta"><a class="blog-tag" href="/category/' + catSlug(p.category) + '.html">' +
      escHtml(p.category) + '</a><time datetime="' + escHtml(p.date) + '">' + escHtml(formatDate(p)) +
      '</time><span aria-hidden="true">·</span><span>' + escHtml(p.reading) + "</span></p>";
  }
  function buildHomeBlogHTML(posts) {
    if (!posts.length) return "";
    var f = posts[0];
    var side = posts.slice(1, 3);
    var headlines = posts.slice(3, 8);
    var html =
      '<div class="featured-layout home-featured">' +
      '<article class="featured-story">' +
        '<a class="featured-cover" href="' + escHtml(f.url) + '" aria-label="Read: ' + escHtml(f.title) + '">' +
        '<img src="' + escHtml(f.img) + '" alt="' + escHtml(f.alt) + '" width="1200" height="630"></a>' +
        '<div class="featured-body">' + postMetaHTML(f) +
        '<h3><a href="' + escHtml(f.url) + '">' + escHtml(f.title) + "</a></h3>" +
        "<p>" + escHtml(f.excerpt) + "</p>" +
        '<a class="blog-read" href="' + escHtml(f.url) + '">Read the guide →</a></div></article>' +
      '<div class="side-stories">' + side.map(function (p) {
        return '<article class="side-story">' +
          '<a class="side-story-cover" href="' + escHtml(p.url) + '">' +
          '<img src="' + escHtml(p.img) + '" alt="' + escHtml(p.alt) + '" loading="lazy" width="1200" height="630"></a>' +
          "<div>" + postMetaHTML(p) +
          '<h3><a href="' + escHtml(p.url) + '">' + escHtml(p.title) + "</a></h3>" +
          "<p>" + escHtml(p.excerpt) + "</p>" +
          '<a class="blog-read" href="' + escHtml(p.url) + '">Read the guide →</a></div></article>';
      }).join("") + "</div>" +
      '<aside class="headlines-panel" aria-label="Top headlines"><h3>Top Headlines</h3>' +
      '<ol class="headlines-list">' + headlines.map(function (p) {
        return "<li>" +
          '<a class="headline-cat" href="/category/' + catSlug(p.category) + '.html">' + escHtml(p.category) + "</a>" +
          '<a class="headline-title" href="' + escHtml(p.url) + '">' + escHtml(p.title) + "</a>" +
          '<span class="headline-meta">' + escHtml(formatDate(p)) + " · " + escHtml(p.reading) + "</span></li>";
      }).join("") + "</ol>" +
      "</aside>" +
      "</div>";
    return html;
  }
  function parseBlogPosts(doc) {
    var nodes = doc.querySelectorAll("[data-post-card]");
    var seen = {};
    var posts = [];
    for (var i = 0; i < nodes.length && posts.length < 8; i++) {
      var el = nodes[i];
      var slug = el.getAttribute("data-slug");
      if (!slug || seen[slug]) continue;
      seen[slug] = true;
      var titleEl = el.querySelector("h2 a, h3 a, .headline-title");
      var imgEl = el.querySelector("img");
      var excerptEl = el.querySelector(".blog-card-body > p:not(.blog-meta), .featured-body > p:not(.blog-meta), .side-story > div > p:not(.blog-meta)");
      var timeEl = el.querySelector("time");
      posts.push({
        slug: slug,
        url: "/blog/" + slug + ".html",
        title: el.getAttribute("data-title") || (titleEl ? titleEl.textContent.trim() : slug),
        excerpt: el.getAttribute("data-excerpt") ||
          (excerptEl && !excerptEl.classList.contains("blog-meta") ? excerptEl.textContent.trim() : ""),
        img: el.getAttribute("data-img") || (imgEl ? imgEl.getAttribute("src") : ""),
        alt: el.getAttribute("data-alt") || (imgEl ? imgEl.getAttribute("alt") : ""),
        category: el.getAttribute("data-category") || "",
        date: el.getAttribute("data-date") || (timeEl ? timeEl.getAttribute("datetime") : ""),
        dateText: timeEl ? timeEl.textContent.trim() : (el.getAttribute("data-date") || ""),
        reading: el.getAttribute("data-reading") || ""
      });
    }
    return posts;
  }
  function injectLatestBlog() {
    if (location.pathname !== "/" && location.pathname !== "/index.html") return;
    if (document.querySelector(".home-blog")) return;
    var faq = document.querySelector(".faq");
    var footer = document.querySelector("footer");
    var anchor = faq || footer;
    if (!anchor || !anchor.parentNode) return;
    if (homeBlogHTML) {
      var section = document.createElement("section");
      section.className = "home-blog";
      section.setAttribute("aria-label", "Latest blog posts");
      section.innerHTML =
        '<div class="home-blog-head"><div>' +
          '<p class="eyebrow">FROM THE BLOG</p>' +
          '<h2>Latest guides &amp; articles</h2>' +
          '<p class="home-blog-lead">Fresh UI/UX, AI tools, web development and SEO guides from Omiro — updated automatically with every new post.</p>' +
        '</div><a class="home-blog-all" href="/blog.html">View all articles →</a></div>' +
        homeBlogHTML;
      anchor.parentNode.insertBefore(section, anchor);
      return;
    }
    if (homeBlogFetching || !window.fetch || !window.DOMParser) return;
    homeBlogFetching = true;
    fetch("/blog.html", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (html) {
        homeBlogFetching = false;
        if (!html) return;
        var doc = new DOMParser().parseFromString(html, "text/html");
        var posts = parseBlogPosts(doc);
        if (!posts.length) return;
        homeBlogHTML = buildHomeBlogHTML(posts);
        injectLatestBlog();
      })
      .catch(function () { homeBlogFetching = false; });
  }

  function injectHeroCtas() {
    var hero = document.querySelector(".hero");
    if (!hero || hero.querySelector("[data-lg-hero-ctas]")) return;
    var wrap = document.createElement("div");
    wrap.className = "hero-ctas";
    wrap.setAttribute("data-lg-hero-ctas", "1");
    wrap.innerHTML =
      '<a class="hero-cta" href="#explore">Explore resources</a>' +
      '<a class="hero-cta hero-cta-ghost" href="/blog.html">Read the blog</a>';
    hero.appendChild(wrap);
  }
  function fixCatalogNote() {
    var note = document.querySelector(".catalog-note");
    if (!note) return;
    var fixed = note.textContent.replace(/^(\d+)\s*guides/, "$1 guides");
    if (fixed !== note.textContent) note.textContent = fixed;
  }
  function injectFooterExtra() {
    var footer = document.querySelector("footer");
    if (!footer || footer.querySelector("[data-lg-footer-extra]")) return;
    var extra = document.createElement("div");
    extra.className = "footer-extra";
    extra.setAttribute("data-lg-footer-extra", "1");
    extra.innerHTML =
      '<span class="footer-trending">Trending</span>' +
      '<a href="/category/ai-tools.html">AI Tools</a>' +
      '<a href="/category/ui-design.html">UI Design</a>' +
      '<a href="/category/web-development.html">Web Development</a>' +
      '<a href="/category/seo.html">SEO</a>' +
      '<span class="footer-dot" aria-hidden="true">·</span>' +
      '<a href="/about.html">About</a>' +
      '<a href="/editorial-policy.html">Editorial Policy</a>' +
      '<a href="/privacy.html">Privacy</a>' +
      '<a href="/feed.xml">RSS</a>';
    footer.appendChild(extra);
  }

  function syncModal() {
    var modal = document.querySelector(".modal-backdrop");
    if (modal) document.documentElement.style.overflow = "hidden";
    else if (!popupEl) document.documentElement.style.overflow = "";
    if (modal) {
      var close = modal.querySelector(".modal-close");
      if (close && document.activeElement !== close) close.focus({ preventScroll: true });
    }
  }

  function init() {
    document.documentElement.classList.add("lg-on");
    injectButtons();
    injectHeroCtas();
    fixCatalogNote();
    injectFooterExtra();
    replaceUploadPanel();
    injectLatestBlog();
    syncModal();

    var pending = 0;
    var root = document.getElementById("root");
    if (root) {
      new MutationObserver(function () {
        clearTimeout(pending);
        pending = setTimeout(function () { injectButtons(); injectHeroCtas(); fixCatalogNote(); injectFooterExtra(); replaceUploadPanel(); injectLatestBlog(); syncModal(); }, 80);
      }).observe(root, { childList: true, subtree: true });
    }

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (popupEl) { closePopup("escape"); return; }
      var backdrop = document.querySelector(".modal-backdrop");
      if (backdrop) backdrop.click();
    });

    /* coffee popup: once per browser session, after a 10s delay.
       Never repeats, so it cannot repeatedly interrupt or block content.
       Coffee buttons in header/footer stay accessible at all times. */
    setTimeout(function () {
      try {
        if (sessionStorage.getItem("omiro-coffee-shown")) return;
        sessionStorage.setItem("omiro-coffee-shown", "1");
      } catch (e) { /* storage unavailable: still show only this once */ }
      showPopup("session_once");
    }, 10000);

    if (window.matchMedia && window.matchMedia("(pointer:fine)").matches) {
      var raf = 0, last = null;
      document.addEventListener("pointermove", function (e) {
        last = e;
        if (raf) return;
        raf = requestAnimationFrame(function () {
          raf = 0;
          if (!last || !last.target || !last.target.closest) return;
          var t = last.target.closest(GLASS_SELECTOR);
          if (!t) return;
          var r = t.getBoundingClientRect();
          if (!r.width || !r.height) return;
          t.style.setProperty("--mx", (((last.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
          t.style.setProperty("--my", (((last.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
        });
      }, { passive: true });
    }

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && document.querySelector(".app.dark")) meta.setAttribute("content", "#101a36");

    window.__LIQUID_GLASS__ = { version: "ios27-soft-coffee-ga4-3.2", showCoffeePopup: showPopup };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
