# OMIRO App Design Playbook Audit

Date: 2026-12-29 PKT
Status: Local fixes prepared. Not pushed. Deployment planned for morning approval.
Preserved: feedback.html, .htaccess, Day 1 blog and category modifications.

## Audit evidence

- HTML files scanned: 1049.
- Visible title style occurrences in source: Wi Fi 402, USB C 102, E Reader 173.
- Images without alt: 0. Images without width: 1.
- Shared CSS had 158 distinct hex colors, many radius values and 32 centered text rules.
- Known live defects: cookie policy shell missing, featured card empty gap, sticky header translucency, oversized article images, blank related image placeholder, mobile overlap risk.

## Fixes prepared

1. Shared CSS playbook layer in assets/liquid-glass.css and assets/liquid-glass.min.css:
   semantic spacing and radius tokens, success warning error focus tokens,
   leading-edge alignment, opaque sticky header, featured layout starts at top,
   restrained card radius, consistent 16:10 card images, article hero max width
   and height, broken image fallback surface, icon sizing, 16px form text,
   44px touch targets, keyboard scroll margins, disabled and loading states,
   empty state style, focus visible, reduced motion.
2. assets/liquid-glass.js:
   visible Wi-Fi, USB-C and E-reader title normalization without mass article edits,
   broken image marking, generic submit loading feedback.
3. assets/hero-search.js:
   search result title normalization and aria-live polite status.
4. cookie-policy.html:
   hidden skip link, simple header navigation, main landmark id, related page links,
   focus states, touch targets and mobile stacking.

## Not changed

- Site footer was not changed. Footer Cookie Policy link still needs Usama approval.
- feedback.html was not edited in this batch. Its inline form already uses 16px inputs,
  visible validation, sending state and success state. Keyboard behavior still needs
  live mobile verification after deployment.
- Article metadata titles were not mass edited. Visible headings and cards normalize
  in shared JS, but SEO title tags and JSON-LD still need a coordinated source fix.
- Related article relevance is content data, not CSS. Day 1 batch already prepared
  relevant used phone cards, but live deploy was lagging at last check.

## Morning deployment checklist

Push only after HEAD check and approval:
assets/liquid-glass.css, assets/liquid-glass.min.css, assets/liquid-glass.js,
assets/hero-search.js, cookie-policy.html, DESIGN_PLAYBOOK_AUDIT.md.

After deploy verify desktop and mobile: homepage, blog, category, article,
cookie policy, feedback form keyboard, search results, sticky header scroll,
featured card gap, image placeholders, overlap and horizontal overflow.
Cache bust CSS and JS version if live pages still show old assets.
