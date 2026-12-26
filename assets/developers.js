/* Omiro Developer Hub: client search, category filter and code copy. */
(function () {
  "use strict";
  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) { /* clipboard unavailable */ }
      document.body.removeChild(ta);
      done();
    }
  }
  document.querySelectorAll("[data-copy-code]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var target = document.getElementById(btn.getAttribute("data-copy-code"));
      if (!target) return;
      copyText(target.textContent.trim(), function () {
        var old = btn.textContent;
        btn.textContent = "Copied";
        btn.classList.add("is-copied");
        setTimeout(function () { btn.textContent = old; btn.classList.remove("is-copied"); }, 1800);
        if (window.omiroTrack) window.omiroTrack("copy_details", { detail: "developer_code" });
      });
    });
  });
  var search = document.querySelector("[data-dev-search]");
  var cards = Array.prototype.slice.call(document.querySelectorAll("[data-dev-card]"));
  if (!search || !cards.length) return;
  var filters = Array.prototype.slice.call(document.querySelectorAll("[data-dev-filter]"));
  var count = document.querySelector("[data-dev-count]");
  var empty = document.querySelector("[data-dev-empty]");
  var activeFilter = "all";
  function apply() {
    var query = search.value.trim().toLowerCase();
    var visible = 0;
    cards.forEach(function (card) {
      var matchesCategory = activeFilter === "all" || card.getAttribute("data-category") === activeFilter;
      var haystack = (card.getAttribute("data-search") || "") + " " + card.textContent.toLowerCase();
      var matchesSearch = !query || haystack.indexOf(query) !== -1;
      var show = matchesCategory && matchesSearch;
      card.hidden = !show;
      if (show) visible++;
    });
    if (count) {
      count.textContent = visible === cards.length
        ? "Showing all " + cards.length + " guides."
        : "Showing " + visible + " of " + cards.length + " guides.";
    }
    if (empty) empty.hidden = visible !== 0;
  }
  search.addEventListener("input", apply);
  filters.forEach(function (btn) {
    btn.addEventListener("click", function () {
      activeFilter = btn.getAttribute("data-dev-filter") || "all";
      filters.forEach(function (other) {
        var isActive = other === btn;
        other.classList.toggle("is-active", isActive);
        other.setAttribute("aria-pressed", isActive ? "true" : "false");
      });
      apply();
    });
  });
  apply();
})();
