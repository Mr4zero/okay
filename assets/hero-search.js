/* Omiro homepage hero search + trending sync.
   Search index is loaded lazily on first focus or input so the homepage stays light.
   Trending pills follow the latest cards that liquid-glass.js syncs from blog.html. */
(function () {
  var input = document.getElementById('heroSearchInput');
  var box = document.getElementById('heroSearchResults');
  var clearBtn = document.getElementById('heroSearchClear');
  var form = document.getElementById('heroSearchForm');
  if (!input || !box || !form) return;
  input.setAttribute('aria-expanded','false'); input.setAttribute('aria-controls','heroSearchResults'); box.setAttribute('role','listbox'); box.setAttribute('aria-live','polite');
  var INDEX = null;
  var loading = null;
  function displayTitle(s) {
    return String(s || '').replace(/\bWi Fi\b/g, 'Wi-Fi')
      .replace(/\bUSB C\b/g, 'USB-C').replace(/\bE Reader\b/g, 'E-reader');
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadIndex() {
    if (INDEX) return Promise.resolve(INDEX);
    if (!loading) {
      loading = fetch('/assets/search-index.json', { credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error('search index ' + r.status); return r.json(); })
        .then(function (data) { INDEX = data; return data; })
        .catch(function () { loading = null; return null; });
    }
    return loading;
  }
  function run(q) {
    q = q.trim().toLowerCase();
    clearBtn.hidden = !q;
    if (q.length < 2) { box.innerHTML = ''; input.setAttribute('aria-expanded','false'); return; }
    if (!INDEX) {
      box.innerHTML = '<div class="search-empty">Loading search...</div>';
      loadIndex().then(function (data) {
        if (!data) {
          box.innerHTML = '<div class="search-empty">Search could not load. Please try again.</div>';
          return;
        }
        if (input.value.trim().toLowerCase() === q) run(q);
      });
      return;
    }
    var words = q.split(/\s+/);
    var scored = [];
    INDEX.forEach(function (it) {
      var title = it.t.toLowerCase(), cat = it.c.toLowerCase();
      var hay = title + ' ' + cat + ' ' + it.d.toLowerCase(), score = 0;
      words.forEach(function (w) {
        if (title.indexOf(w) > -1) score += 3;
        if (cat.indexOf(w) > -1) score += 2;
        if (hay.indexOf(w) > -1) score += 1;
      });
      if (score >= words.length) scored.push({ it: it, score: score });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    if (!scored.length) {
      box.innerHTML = '<div class="search-empty">No results for &ldquo;' + esc(q) + '&rdquo;. Try a shorter word, for example AI, Python or hosting.</div>';
      return;
    }
    var top = scored.slice(0, 8);
    input.setAttribute('aria-expanded','true'); box.innerHTML = '<p class="search-count">' + scored.length + ' result' + (scored.length === 1 ? '' : 's') + ' found</p>' + top.map(function (r) {
      return '<a role="option" class="search-result" href="' + esc(r.it.u) + '"><span class="search-result-cat">' + esc(r.it.c) + '</span><h3>' + esc(displayTitle(r.it.t)) + '</h3><p>' + esc(displayTitle(r.it.d)) + '</p></a>';
    }).join('');
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); run(input.value); });
  input.addEventListener('focus', loadIndex, { once: true });
  var timer = null;
  input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { run(input.value); }, 180);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { input.value = ''; run(''); input.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      var items = box.querySelectorAll('.search-result'); if (!items.length) return;
      e.preventDefault(); (e.key === 'ArrowDown' ? items[0] : items[items.length - 1]).focus();
    }
  });
  box.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    var items = Array.prototype.slice.call(box.querySelectorAll('.search-result'));
    var i = items.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    var next = e.key === 'ArrowDown' ? items[i + 1] : items[i - 1];
    if (next) next.focus(); else input.focus();
  });
  clearBtn.addEventListener('click', function () { input.value = ''; run(''); input.focus(); });

  /* Keep trending pills in sync with the latest cards synced from blog.html. */
  var marquee = document.getElementById('trendingMarquee');
  var latest = document.getElementById('homeLatest');
  function pill(card, duplicate) {
    var slug = card.getAttribute('data-slug');
    var title = card.getAttribute('data-title');
    var cat = card.getAttribute('data-category');
    if (!slug || !title) return '';
    return '<a ' + (duplicate ? 'tabindex="-1" ' : '') + 'class="trend-pill" href="/blog/' + esc(slug) + '.html">' +
      (cat ? '<span class="trend-cat">' + esc(cat) + '</span>' : '') + esc(title) + '</a>';
  }
  function syncTrending() {
    if (!marquee || !latest) return;
    var cards = Array.prototype.slice.call(latest.querySelectorAll('[data-post-card]'), 0, 8);
    if (cards.length < 3) return;
    var first = cards.map(function (c) { return pill(c, false); }).join('');
    var second = cards.map(function (c) { return pill(c, true); }).join('');
    if (!first) return;
    marquee.innerHTML = '<div class="trend-track">' +
      '<div class="trend-set"><span class="trend-pill trend-label" aria-hidden="true">Trending</span>' + first + '</div>' +
      '<div class="trend-set" aria-hidden="true"><span class="trend-pill trend-label" aria-hidden="true">Trending</span>' + second + '</div></div>';
  }
  if (marquee && latest && 'MutationObserver' in window) {
    new MutationObserver(syncTrending).observe(latest, { childList: true });
  }
})();
