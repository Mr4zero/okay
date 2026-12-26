/* Omiro.pk | Liquid Glass runtime (blog-only)
   - homepage sections rendered from /blog.html (single source of truth,
     licensed external thumbnails parsed from blog cards; no generated/stored images)
   - specular highlight follows the pointer on glass surfaces */
(function () {
  "use strict";
  var GLASS_SELECTOR = ".topbar,.hero,.faq,footer,.blog-card,.blog-hero,.post-panel,.featured-story,.side-story,.headlines-panel,.inbrief,.newsletter,button,.nav a,.support-button,.coffee-button";

  function track(name, params) {
    if (window.omiroTrack) window.omiroTrack(name, params || {});
  }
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
  function metaHTML(p) {
    return '<p class="blog-meta"><a class="blog-tag" href="/category/' + catSlug(p.category) + '.html">' +
      escHtml(p.category) + '</a><time datetime="' + escHtml(p.date) + '">' + escHtml(formatDate(p)) +
      '</time><span aria-hidden="true">·</span><span>' + escHtml(p.reading) + "</span></p>";
  }
  function thumbHTML(p, cls) {
    if (!p.img) return "";
    return '<a class="' + cls + '" href="' + escHtml(p.url) + '" aria-hidden="true" tabindex="-1">' +
      '<img' + (p.imgFit === "logo" ? ' class="img-logo" data-img-fit="logo"' : "") +
      ' src="' + escHtml(p.img) + '" alt="' + escHtml(p.imgAlt || ("Illustrative photo for: " + p.title)) +
      '" width="1200" height="675" loading="lazy" decoding="async"></a>';
  }
  function cardHTML(p) {
    return '<article class="blog-card text-card">' + thumbHTML(p, "card-thumb") + '<div class="blog-card-body">' + metaHTML(p) +
      '<h3><a href="' + escHtml(p.url) + '">' + escHtml(p.title) + "</a></h3>" +
      "<p>" + escHtml(p.excerpt) + "</p>" +
      '<a class="blog-read" href="' + escHtml(p.url) + '">Read the guide →</a></div></article>';
  }

  /* ---------- copy helper for support details ---------- */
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

  /* ---------- homepage sections, synced from /blog.html ---------- */
  function parsePosts(doc) {
    var nodes = doc.querySelectorAll("[data-post-card]");
    var seen = {}, posts = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], slug = el.getAttribute("data-slug");
      if (!slug) continue;
      if (seen[slug]) {
        /* The headline item comes first without an image; the later
           card for the same slug carries the real thumbnail, merge it. */
        var dup = seen[slug], dupImg = el.querySelector("img");
        if (!dup.img && dupImg) {
          dup.img = dupImg.getAttribute("src") || "";
          dup.imgAlt = dupImg.getAttribute("alt") || "";
          dup.imgFit = dupImg.getAttribute("data-img-fit") ||
            (dupImg.classList.contains("img-logo") ? "logo" : "");
        }
        continue;
      }
      var titleEl = el.querySelector("h2 a, h3 a, .headline-title");
      var excerptEl = el.querySelector(".blog-card-body > p:not(.blog-meta), .featured-body > p:not(.blog-meta), .side-story > div > p:not(.blog-meta)");
      var timeEl = el.querySelector("time");
      var imgEl = el.querySelector("img");
      var post = {
        slug: slug, url: "/blog/" + slug + ".html",
        title: el.getAttribute("data-title") || (titleEl ? titleEl.textContent.trim() : slug),
        excerpt: el.getAttribute("data-excerpt") || (excerptEl ? excerptEl.textContent.trim() : ""),
        category: el.getAttribute("data-category") || "",
        date: el.getAttribute("data-date") || (timeEl ? timeEl.getAttribute("datetime") : ""),
        dateText: timeEl ? timeEl.textContent.trim() : "",
        reading: el.getAttribute("data-reading") || "",
        img: imgEl ? imgEl.getAttribute("src") : "",
        imgAlt: imgEl ? imgEl.getAttribute("alt") : "",
        imgFit: imgEl ? (imgEl.getAttribute("data-img-fit") ||
          (imgEl.classList.contains("img-logo") ? "logo" : "")) : ""
      };
      seen[slug] = post;
      posts.push(post);
    }
    return posts;
  }
  /* ---------- Top Story rotation: a new latest article every 10 minutes ----------
     Selection is time based, so a reload inside the same 10 minute slot
     shows the same story, and the next slot shows the next article.
     While the page stays open a timer aligned to the slot boundary
     swaps the story with a short fade. */
  var TOP_STORY_SLOT_MS = 10 * 60 * 1000;
  var topStoryPool = [], topStoryTimer = 0, topStorySlot = -1, topStoryFading = false;
  function topStorySlotNow() { return Math.floor(Date.now() / TOP_STORY_SLOT_MS); }
  function renderTopStory(post, pool, index) {
    var panel = document.querySelector(".hero-feature");
    if (!panel || !post) return;
    var media = panel.querySelector(".hero-feature-media");
    var img = media ? media.querySelector("img") : null;
    if (media) media.href = post.url;
    if (img && post.img) {
      img.removeAttribute("data-img-retry");
      img.src = post.img;
      img.className = post.imgFit === "logo" ? "img-logo" : "";
      if (post.imgFit === "logo") img.setAttribute("data-img-fit", "logo");
      else img.removeAttribute("data-img-fit");
    }
    var meta = panel.querySelector(".hero-feature-meta");
    if (meta) {
      meta.innerHTML = '<a href="/category/' + catSlug(post.category) + '.html">' +
        escHtml(post.category) + '</a><span aria-hidden="true">·</span>' +
        '<time datetime="' + escHtml(post.date) + '">' + escHtml(formatDate(post)) + "</time>" +
        '<span aria-hidden="true">·</span><span>' + escHtml(post.reading) + "</span>";
    }
    var title = panel.querySelector(".hero-feature-title a");
    if (title) { title.href = post.url; title.textContent = post.title; }
    var excerpt = panel.querySelector(".hero-feature-excerpt");
    if (excerpt) {
      var text = post.excerpt || "";
      excerpt.textContent = text.length > 150 ?
        text.slice(0, 150).replace(/\s+\S*$/, "") + "…" : text;
    }
    var more = panel.querySelector(".hero-feature-more");
    if (more && pool.length > 2) {
      var next = [pool[(index + 1) % pool.length], pool[(index + 2) % pool.length]];
      more.innerHTML = next.map(function (p) {
        return '<li><a href="' + escHtml(p.url) + '"><span>' + escHtml(p.category) +
          "</span>" + escHtml(p.title) + "</a></li>";
      }).join("");
    }
    panel.setAttribute("aria-label", "Top story: " + post.title);
    /* Preload the next story image so the swap never flashes empty. */
    var upcoming = pool[(index + 1) % pool.length];
    if (upcoming && upcoming.img) { var pre = new Image(); pre.src = upcoming.img; }
  }
  function applyTopStory(fade) {
    if (topStoryPool.length < 2 || topStoryFading) return;
    var slot = topStorySlotNow();
    if (slot === topStorySlot && !fade) return;
    topStorySlot = slot;
    var index = ((slot % topStoryPool.length) + topStoryPool.length) % topStoryPool.length;
    var panel = document.querySelector(".hero-feature");
    var reduced = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fade || reduced || !panel) {
      renderTopStory(topStoryPool[index], topStoryPool, index);
      return;
    }
    topStoryFading = true;
    panel.classList.add("is-fading");
    setTimeout(function () {
      renderTopStory(topStoryPool[index], topStoryPool, index);
      panel.classList.remove("is-fading");
      topStoryFading = false;
    }, 350);
  }
  function scheduleTopStory() {
    if (topStoryTimer) clearTimeout(topStoryTimer);
    var delay = TOP_STORY_SLOT_MS - (Date.now() % TOP_STORY_SLOT_MS) + 50;
    topStoryTimer = setTimeout(function () {
      applyTopStory(true);
      scheduleTopStory();
    }, delay);
  }
  function initTopStory(posts) {
    var pool = (posts || []).filter(function (p) {
      return p && p.title && p.url && p.img;
    }).slice(0, 8);
    if (pool.length < 2) return;
    topStoryPool = pool;
    topStorySlot = -1;
    applyTopStory(false);
    scheduleTopStory();
  }
  document.addEventListener("visibilitychange", function () {
    /* Timers sleep in hidden tabs; catch up to the current slot on return. */
    if (!document.hidden && topStoryPool.length) {
      applyTopStory(false);
      scheduleTopStory();
    }
  });

  function renderHome(posts) {
    if (!posts.length) return;
    initTopStory(posts);
    var bySlug = {};
    posts.forEach(function (p) { bySlug[p.slug] = p; });
    var featured = document.getElementById("homeFeatured");
    if (featured) {
      var f = posts[0], side = posts.slice(1, 3), headlines = posts.slice(3, 8);
      featured.innerHTML =
        '<article class="featured-story text-featured">' + thumbHTML(f, "featured-cover") + '<div class="featured-body">' + metaHTML(f) +
          '<h3><a href="' + escHtml(f.url) + '">' + escHtml(f.title) + "</a></h3>" +
          "<p>" + escHtml(f.excerpt) + "</p>" +
          '<a class="blog-read" href="' + escHtml(f.url) + '">Read the guide →</a></div></article>' +
        '<div class="side-stories">' + side.map(function (p) {
          return '<article class="side-story text-side">' + thumbHTML(p, "side-story-cover") + '<div>' + metaHTML(p) +
            '<h3><a href="' + escHtml(p.url) + '">' + escHtml(p.title) + "</a></h3>" +
            "<p>" + escHtml(p.excerpt) + "</p>" +
            '<a class="blog-read" href="' + escHtml(p.url) + '">Read the guide →</a></div></article>';
        }).join("") + "</div>" +
        '<aside class="headlines-panel" aria-label="Top headlines"><h3>Top Headlines</h3>' +
        '<ol class="headlines-list">' + headlines.map(function (p) {
          var thumb = p.img ?
            '<a class="headline-thumb" href="' + escHtml(p.url) + '" aria-hidden="true" tabindex="-1">' +
            '<img class="headline-thumb-img' + (p.imgFit === "logo" ? " img-logo" : "") + '"' +
            (p.imgFit === "logo" ? ' data-img-fit="logo"' : "") +
            ' src="' + escHtml(p.img) + '" alt="' + escHtml(p.imgAlt || ("Illustrative photo for: " + p.title)) +
            '" width="160" height="120" loading="lazy" decoding="async"></a>' : "";
          return "<li>" + thumb + '<div class="headline-body">' +
            '<a class="headline-cat" href="/category/' + catSlug(p.category) + '.html">' + escHtml(p.category) + "</a>" +
            '<a class="headline-title" href="' + escHtml(p.url) + '">' + escHtml(p.title) + "</a>" +
            '<span class="headline-meta">' + escHtml(formatDate(p)) + " · " + escHtml(p.reading) + "</span></div></li>";
        }).join("") + "</ol>" +
        '<a class="blog-read headlines-all" href="/blog.html">View all articles →</a></aside>';
    }
    var latest = document.getElementById("homeLatest");
    if (latest) latest.innerHTML = posts.slice(0, 9).map(cardHTML).join(""); /* Latest = newest first, duplication with Top stories is intentional */
    var popular = document.getElementById("homePopular");
    if (popular) {
      var picks = ["liquid-glass-ui-design-guide","best-free-ai-ui-design-tools",
        "otp-verification-screen-design","signup-form-design-tips"];
      popular.innerHTML = picks.map(function (s) { return bySlug[s] ? cardHTML(bySlug[s]) : ""; }).join("");
    }
    var blocks = document.getElementById("homeCategories");
    if (blocks) {
      var cats = ["AI Tools","UI Design","Web Development","UX Design"];
      blocks.innerHTML = cats.map(function (cat) {
        var items = posts.filter(function (p) { return p.category === cat; }).slice(0, 3);
        if (!items.length) return "";
        return '<section class="home-cat-block" aria-label="' + escHtml(cat) + '">' +
          '<div class="news-head"><div><p class="eyebrow">CATEGORY</p><h3>' + escHtml(cat) + "</h3></div>" +
          '<a class="blog-read" href="/category/' + catSlug(cat) + '.html">See more →</a></div>' +
          '<div class="blog-grid">' + items.map(cardHTML).join("") + "</div></section>";
      }).join("");
    }
    var brief = document.getElementById("homeInBrief");
    if (brief) {
      brief.innerHTML = posts.slice(0, 5).map(function (p) {
        var short = p.excerpt.length > 110 ? p.excerpt.slice(0, 110).replace(/\s+\S*$/, "") + "…" : p.excerpt;
        return '<li><a href="' + escHtml(p.url) + '"><strong>' + escHtml(p.title) + "</strong></a><span>" +
          escHtml(short) + "</span></li>";
      }).join("");
    }
  }
  var homeFetch = null; /* Item 4: one in-flight request, ever. */
  function fetchBlog(attempt) {
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 8000) : 0;
    return fetch("/blog.html", { cache: "no-cache", signal: controller ? controller.signal : undefined })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        /* Item 21: retry with exponential backoff, 600ms then 2400ms. */
        if (attempt >= 2) throw err;
        return new Promise(function (resolve) {
          setTimeout(resolve, 600 * Math.pow(4, attempt));
        }).then(function () { return fetchBlog(attempt + 1); });
      });
  }
  function initHome() {
    var featured = document.getElementById("homeFeatured");
    if (!featured || homeFetch) return;
    /* Start rotation from the static latest cards already on the page,
       so it works even if the blog refresh below fails. */
    initTopStory(parsePosts(document));
    if (!window.fetch || !window.DOMParser) return;
    homeFetch = fetchBlog(0)
      .then(function (html) {
        if (!html) return;
        renderHome(parsePosts(new DOMParser().parseFromString(html, "text/html")));
      })
      .catch(function () {
        /* Item 5: honest error state with retry. The static fallback
           cards already on the page stay visible either way. */
        homeFetch = null;
        if (document.querySelector(".home-retry")) return;
        var box = document.createElement("div");
        box.className = "home-retry";
        box.setAttribute("role", "alert");
        box.innerHTML = "<p>Latest articles could not refresh just now. " +
          "The articles below are still readable.</p>" +
          '<button type="button">Try again</button>';
        featured.parentNode.insertBefore(box, featured);
        box.querySelector("button").addEventListener("click", function () {
          box.remove(); initHome();
        });
      });
  }

  function init() {
    document.documentElement.classList.add("lg-on");
    initHome();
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
    window.__LIQUID_GLASS__ = { version: "ios27-glass-blog-4.1" };
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else { init(); }
})();
