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
  function displayTitle(s) {
    return String(s || "")
      .replace(/\bWi Fi\b/g, "Wi-Fi")
      .replace(/\bUSB C\b/g, "USB-C")
      .replace(/\bE Reader\b/g, "E-reader")
      .replace(/\be Reader\b/g, "e-reader");
  }
  function normalizeVisibleTitles(root) {
    var nodes = (root || document).querySelectorAll(
      "h1,h2 a,h3 a,.headline-title,.portal-headline-title,.trend-pill,.hero-feature-title a"
    );
    Array.prototype.forEach.call(nodes, function (node) {
      if (node.children.length) return;
      var next = displayTitle(node.textContent);
      if (next !== node.textContent) node.textContent = next;
    });
  }
  function markBrokenImages(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll("img"), function (img) {
      function broken() { img.classList.add("is-broken"); img.setAttribute("aria-hidden", "true"); }
      img.addEventListener("error", broken, { once: true });
      if (img.complete && img.naturalWidth === 0 && img.currentSrc) broken();
    });
  }
  function catSlug(cat) {
    var slug = String(cat || "").toLowerCase().replace(/&/g, " ")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    /* The Free Tools category page lives at the older free-resources slug. */
    return slug === "free-tools" ? "free-resources" : slug;
  }
  function freshnessLabel(p) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.date || "");
    if (!m) return "";
    var then = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((today - then) / 86400000);
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days > 1 && days <= 14) return days + " days ago";
    return "";
  }
  function formatDate(p) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.date || "");
    if (!m) return p.dateText || p.date || "";
    var months = ["January","February","March","April","May","June","July",
      "August","September","October","November","December"];
    var base = parseInt(m[3], 10) + " " + months[parseInt(m[2], 10) - 1] + " " + m[1];
    var fresh = freshnessLabel(p);
    return fresh ? base + " · " + fresh : base;
  }
  function metaHTML(p) {
    return '<p class="blog-meta"><a class="blog-tag" href="/category/' + catSlug(p.category) + '.html">' +
      escHtml(p.category) + '</a><time datetime="' + escHtml(p.date) + '">' + escHtml(formatDate(p)) +
      '</time> · <span>' + escHtml(p.reading) + "</span></p>";
  }
  /* ui68 portal: keep the licensed thumbnail srcset from blog.html, but
     Wikimedia thumbnails only exist at standard widths (500/960/1280);
     any other width returns HTTP 400 and blanks the card. */
  function cleanSrcset(ss) {
    return String(ss || "").split(",").map(function (e) { return e.trim(); })
      .filter(function (e) {
        if (!e) return false;
        var url = e.split(/\s+/)[0];
        return url.indexOf("wikimedia.org") === -1 ||
          /\/(500|960|1280)px-/.test(url);
      }).join(", ");
  }
  function imgAttrs(p, eager) {
    var ss = cleanSrcset(p.imgSrcset);
    return (p.imgFit === "logo" ? ' class="img-logo" data-img-fit="logo"' : "") +
      ' src="' + escHtml(p.img) + '" alt="' + escHtml(p.imgAlt || ("Illustrative photo for: " + p.title)) +
      '" width="1200" height="675" loading="' + (eager ? "eager" : "lazy") + '"' + (eager ? ' fetchpriority="high"' : '') + ' decoding="async"' +
      (ss ? ' srcset="' + escHtml(ss) + '" sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw"' : "");
  }
  function thumbHTML(p, cls) {
    if (!p.img) return "";
    return '<a class="' + cls + '" href="' + escHtml(p.url) + '" aria-hidden="true" tabindex="-1">' +
      "<img" + imgAttrs(p, false) + "></a>";
  }
  function cardHTML(p, extra) {
    return '<article class="blog-card text-card' + (extra ? " portal-extra" : "") + '"' +
      (extra ? " hidden" : "") + ">" + thumbHTML(p, "card-thumb") + '<div class="blog-card-body">' + metaHTML(p) +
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
    var docs = Array.isArray(doc) ? doc : [doc];
    var nodes = [];
    docs.forEach(function (d) { Array.prototype.forEach.call(d.querySelectorAll("[data-post-card]"), function (n) { nodes.push(n); }); });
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
          dup.imgSrcset = dupImg.getAttribute("srcset") || "";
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
        slug: slug, url: "/blog/" + ({"nadra-proof-of-life-pak-identity-guide":"nadra-proof-of-life-pakid-deadline-guide","nadra-proof-of-life-december-31-2026-pensioners":"nadra-proof-of-life-pakid-deadline-guide"}[slug] || slug) + ".html", /* ui81 canonical slug aliases */
        title: displayTitle(el.getAttribute("data-title") || (titleEl ? titleEl.textContent.trim() : slug)),
        excerpt: displayTitle(el.getAttribute("data-excerpt") || (excerptEl ? excerptEl.textContent.trim() : "")),
        category: el.getAttribute("data-category") || "",
        date: el.getAttribute("data-date") || (timeEl ? timeEl.getAttribute("datetime") : ""),
        dateText: timeEl ? timeEl.textContent.trim() : "",
        reading: el.getAttribute("data-reading") || "",
        img: imgEl ? imgEl.getAttribute("src") : "",
        imgAlt: imgEl ? imgEl.getAttribute("alt") : "",
        imgSrcset: imgEl ? (imgEl.getAttribute("srcset") || "") : "",
        imgFit: imgEl ? (imgEl.getAttribute("data-img-fit") ||
          (imgEl.classList.contains("img-logo") ? "logo" : "")) : ""
      };
      seen[slug] = post;
      posts.push(post);
    }
    posts.sort(function(a,b){return String(b.date||"").localeCompare(String(a.date||""));});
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

  /* ui68 portal homepage: hero 1+4, Latest grid with Show More, Top
     Headlines, Popular, category bands (featured + list) and In Brief.
     Latest always starts with the newest articles (overlapping the
     Top stories hero by design); every other section is allocated
     distinct articles so no other thumbnail repeats on the homepage. Synced from /blog.html, the single source of truth. */
  function heroCardHTML(p, big) {
    return '<a class="portal-hero-card' + (big ? " portal-hero-big" : "") + '" href="' + escHtml(p.url) + '">' +
      "<img" + imgAttrs(p, true) + '><span class="portal-hero-shade" aria-hidden="true"></span>' +
      '<span class="portal-hero-text"><span class="portal-kicker">' + escHtml(p.category) + " · " +
      escHtml(formatDate(p)) + " · " + escHtml(p.reading) + "</span><strong>" + escHtml(p.title) + "</strong>" +
      (big ? '<span class="portal-hero-excerpt">' + escHtml((p.excerpt || "").slice(0, 150)) + "</span>" : "") +
      "</span></a>";
  }
  function renderHome(posts) {
    /* ui69 portal sync guard: only the portal homepage is synced,
       and only when every portal container exists, so a partial
       deploy can never half-overwrite the static homepage. */
    if (!posts.length) return;
    if (!document.querySelector('.portal-home')) return;
    if (!document.getElementById('homeHero') ||
        !document.getElementById('homeLatest') ||
        !document.getElementById('homeLatestMore') ||
        !document.getElementById('homeCategories')) return;
    var bySlug = {};
    posts.forEach(function (p) { bySlug[p.slug] = p; });
    var used = {};
    function take(items, n) {
      var out = [];
      for (var i = 0; i < items.length && out.length < n; i++) {
        var p = items[i];
        if (used[p.slug] || !p.img) continue;
        used[p.slug] = true; out.push(p);
      }
      return out;
    }
    var hero = take(posts, 5);
    /* Latest tab must always start with the newest articles, even though
       Top stories (hero) shows the same newest five. Allocate Latest
       independently from the date-sorted list, then mark its slugs used
       so Headlines/Popular/bands/In Brief still never repeat a card. */
    var latestPosts = posts.filter(function (p) { return p.img; }).slice(0, 16);
    latestPosts.forEach(function (p) { used[p.slug] = true; });
    var headlinePosts = take(posts, 5);
    var popularPosts = take(posts, 4); /* Latest first. Old articles are promoted only with verified demand data, which is not available here. */
    var cats = ["AI", "Startups", "Hosting", "Web Development", "SEO", "Security"];
    var bands = cats.map(function (cat) {
      return { cat: cat, items: take(posts.filter(function (p) { return p.category === cat; }), 4) };
    }).filter(function (b) { return b.items.length >= 2; });
    var briefPosts = take(posts, 5);

    var heroEl = document.getElementById("homeHero");
    if (heroEl && hero.length === 5) {
      heroEl.innerHTML = heroCardHTML(hero[0], true) +
        '<div class="portal-hero-side">' +
        hero.slice(1).map(function (p) { return heroCardHTML(p, false); }).join("") + "</div>";
    }
    var latest = document.getElementById("homeLatest");
    if (latest) {
      latest.innerHTML = latestPosts.map(function (p, i) { return cardHTML(p, i >= 8); }).join("");
      var moreBtn = document.getElementById("homeLatestMore");
      if (moreBtn) {
        moreBtn.setAttribute("aria-expanded", "false");
        moreBtn.textContent = "Show more articles";
        moreBtn.hidden = latestPosts.length <= 8;
        moreBtn.style.display = moreBtn.hidden ? "none" : "flex";
      }
    }
    var featured = document.getElementById("homeFeatured");
    if (featured) {
      featured.innerHTML = '<ol class="portal-headlines-list">' + headlinePosts.map(function (p) {
        return "<li>" + thumbHTML(p, "portal-headline-thumb") +
          '<div class="portal-headline-body">' +
          '<a class="portal-headline-cat" href="/category/' + catSlug(p.category) + '.html">' + escHtml(p.category) + "</a>" +
          '<a class="portal-headline-title" href="' + escHtml(p.url) + '">' + escHtml(p.title) + "</a>" +
          '<span class="portal-headline-meta"><time datetime="' + escHtml(p.date) + '">' +
          escHtml(formatDate(p)) + "</time> · " + escHtml(p.reading) + "</span></div></li>";
      }).join("") + "</ol>";
    }
    var popular = document.getElementById("homePopular");
    if (popular) popular.innerHTML = popularPosts.map(function (p) { return cardHTML(p, false); }).join("");
    var blocks = document.getElementById("homeCategories");
    if (blocks) {
      blocks.innerHTML = bands.map(function (b) {
        var rows = b.items.slice(1).map(function (p) {
          return '<li><a href="' + escHtml(p.url) + '"><img class="portal-band-thumb" src="' + escHtml(p.img) + '" alt="' + escHtml(p.alt || p.title) + '" width="224" height="168" loading="lazy" decoding="async"><span class="portal-band-meta">' +
            escHtml(p.category) + " · " + escHtml(formatDate(p)) + " · " + escHtml(p.reading) +
            "</span><strong>" + escHtml(p.title) + "</strong></a></li>";
        }).join("");
        return '<section class="portal-band" aria-label="' + escHtml(b.cat) + '">' +
          '<div class="news-head"><div><p class="eyebrow">CATEGORY</p><h2>' + escHtml(b.cat) + "</h2></div>" +
          '<a class="blog-read" href="/category/' + catSlug(b.cat) + '.html">Read more →</a></div>' +
          '<div class="portal-band-grid">' + cardHTML(b.items[0], false) +
          '<ul class="portal-band-list">' + rows + "</ul></div></section>";
      }).join("");
    }
    var brief = document.getElementById("homeInBrief");
    if (brief) {
      brief.innerHTML = briefPosts.map(function (p) {
        var short = p.excerpt.length > 110 ? p.excerpt.slice(0, 110).replace(/\s+\S*$/, "") + "…" : p.excerpt;
        return '<li><a href="' + escHtml(p.url) + '"><strong>' + escHtml(p.title) + "</strong></a><span>" +
          escHtml(short) + "</span></li>";
      }).join("");
    }
  }
  var homeFetch = null; /* Item 4: one in-flight request, ever. */
  function fetchBlog(attempt, url) {
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 8000) : 0;
    return fetch(url || "/blog.html", { cache: "no-store", signal: controller ? controller.signal : undefined })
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
        }).then(function () { return fetchBlog(attempt + 1, url); });
      });
  }
  function initHome() {
    var featured = document.getElementById("homeFeatured");
    if (!featured || homeFetch) return;
    if (!window.fetch || !window.DOMParser) return;
    homeFetch = Promise.all([fetchBlog(0, "/blog.html"), fetchBlog(0, "/blog-page-2.html"), fetchBlog(0, "/blog-page-3.html")])
      .then(function (pages) {
        if (!pages[0]) return;
        renderHome(parsePosts(pages.map(function (html) {
          return new DOMParser().parseFromString(html, "text/html");
        })));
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
    normalizeVisibleTitles(document);
    markBrokenImages(document);
    document.addEventListener("submit", function (e) {
      var btn = e.target.querySelector('button[type="submit"],input[type="submit"]');
      if (!btn || btn.disabled) return;
      btn.classList.add("is-loading");
      btn.setAttribute("aria-busy", "true");
      setTimeout(function () {
        btn.classList.remove("is-loading");
        btn.removeAttribute("aria-busy");
      }, 4000);
    });
    document.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("#homeLatestMore") : null;
      if (!btn) return;
      var grid = document.getElementById("homeLatest");
      if (!grid) return;
      var expanded = btn.getAttribute("aria-expanded") === "true";
      var extras = grid.querySelectorAll(".portal-extra");
      for (var i = 0; i < extras.length; i++) extras[i].hidden = expanded;
      btn.setAttribute("aria-expanded", expanded ? "false" : "true");
      btn.textContent = expanded ? "Show more articles" : "Show fewer articles";
      track("home_latest_show_more", { expanded: expanded ? "false" : "true" });
    });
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
