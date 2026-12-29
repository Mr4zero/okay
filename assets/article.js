/* Omiro article enhancements: TOC, updated line,
   author box and tags. Shared by every blog post; content untouched. */
(function () {
  "use strict";
  var panel = document.querySelector(".post-panel");
  var body = document.querySelector(".post-body");
  if (!panel || !body) return;

  function slugify(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
  }


  /* updated line next to the publish date */
  var meta = panel.querySelector(".blog-meta");
  if (meta && !meta.querySelector(".post-updated") && !/Updated/.test(meta.textContent)) {
    var upd = document.createElement("span");
    upd.className = "post-updated";
    upd.innerHTML = '<span aria-hidden="true">·</span> Updated <time datetime="2026-12-24">24 Dec 2026</time>';
    meta.appendChild(upd);
  }

  /* author name links to the author page */
  if (meta) {
    meta.childNodes.forEach(function (node) {
      if (node.nodeType === 1 && node.textContent.trim() === "By Omiro") {
        node.innerHTML = 'By <a class="post-author-link" href="/author/omiro.html">Omiro</a>';
      }
    });
  }

  /* table of contents from H2 headings */
  var headings = Array.prototype.slice.call(body.querySelectorAll("h2"));
  if (headings.length >= 3 && !body.querySelector(".post-toc")) {
    var seen = {};
    var items = headings.map(function (h) {
      var id = h.id || slugify(h.textContent);
      if (seen[id]) id = id + "-" + (++seen[id]); else seen[id] = 1;
      h.id = id;
      return '<li><a href="#' + id + '">' + h.textContent.trim() + "</a></li>";
    });
    var toc = document.createElement("nav");
    toc.className = "post-toc";
    toc.setAttribute("aria-label", "Table of contents");
    toc.innerHTML = "<h2>In this guide</h2><ol>" + items.join("") + "</ol>";
    var intro = body.querySelector(".post-intro");
    if (intro) intro.insertAdjacentElement("afterend", toc);
    else body.insertBefore(toc, body.firstChild);
  }

  /* tags + author box before the share row */
  var share = panel.querySelector(".post-share");
  var anchor = share || panel.querySelector(".post-coffee");
  var category = panel.getAttribute("data-category") || "";
  var catSlug = category.toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  var tags = (panel.getAttribute("data-tags") || category).split(",").map(function (t) { return t.trim(); }).filter(Boolean);
  if (anchor && tags.length && !panel.querySelector(".post-tags")) {
    var tagBox = document.createElement("div");
    tagBox.className = "post-tags";
    tagBox.setAttribute("aria-label", "Article tags");
    tagBox.innerHTML = "<span>Tags</span>" + tags.map(function (t) {
      return '<span class="post-tag">' + t + "</span>";
    }).join("");
    anchor.parentNode.insertBefore(tagBox, anchor);
  }
  if (anchor && !panel.querySelector(".author-box")) {
    var box = document.createElement("aside");
    box.className = "author-box";
    box.innerHTML =
      '<span class="omiro-logo-wrap"><video class="omiro-logo-anim author-logo-anim" autoplay muted loop playsinline preload="auto" poster="/omiro-logo-poster-v3.png" width="56" height="56" aria-hidden="true" tabindex="-1"><source src="/omiro-logo-animation-v3.webm" type="video/webm"></video><img class="omiro-logo-fallback author-logo-anim" src="/omiro-logo-poster-v3.png" alt="Omiro logo" width="56" height="56"></span>' +
      '<div><p class="author-box-name">Written by <a href="/author/omiro.html">Omiro</a></p>' +
      "<p>Omiro is a tech publication covering AI, startups, apps, security, gadgets, design, web development and SEO, with original analysis written for builders, designers and founders. " +
      "Sources are linked and limits stated plainly.</p>" +
      '<p class="author-box-links"><a href="/author/omiro.html">All articles by Omiro</a> · ' +
      '<a href="/editorial-policy.html">Editorial policy</a> · ' +
      '<a href="https://instagram.com/omiro.pk" target="_blank" rel="noopener noreferrer">@omiro.pk</a></p></div>';
    anchor.parentNode.insertBefore(box, anchor);
  }
})();

/* mobile table cards: label each cell from its header (2026-12-30) */
(function(){var tables=document.querySelectorAll(".post-body table");tables.forEach(function(tb){
  var heads=Array.prototype.map.call(tb.querySelectorAll("thead th"),function(th){return th.textContent.trim();});
  if(!heads.length){var fr=tb.querySelector("tr");if(fr)heads=Array.prototype.map.call(fr.querySelectorAll("th"),function(th){return th.textContent.trim();});}
  tb.querySelectorAll("tbody tr, tr").forEach(function(tr){
    Array.prototype.forEach.call(tr.querySelectorAll("td"),function(td,i){if(heads[i]&&!td.getAttribute("data-label"))td.setAttribute("data-label",heads[i]);});
  });
});})();
