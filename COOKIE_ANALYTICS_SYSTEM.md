# OMIRO Cookie Consent and First-Party Analytics System

Status: local implementation ready for owner approval and push. No live claim until deployed and verified.

## Principles

- Necessary cookies only before a choice.
- Analytics, Preferences and Marketing default off.
- Accept all, Reject non-essential and Customize have equal access.
- No fingerprinting, dark pattern, advertising cookies or sale of personal data.
- GA4 script is not loaded until Analytics consent is granted.
- Rejecting a category deletes that category's OMIRO cookies in the browser.
- Cookie settings can be reopened from the persistent button or `?cookie-settings=1`.

## Cookies

| Cookie | Category | Purpose | Expiry |
|---|---|---|---|
| `omiro_consent` | Necessary | Consent version, category choices, update time | 180 days |
| `omiro_visitor` | Analytics | Anonymous returning visitor ID | 365 days |
| `omiro_session` | Analytics | Anonymous sliding session ID | About 30 minutes |
| `_ga`, `_ga_*` | Analytics | GA4 measurement after consent | Set by Google |
| `omiro_prefs` | Preferences | Theme, last category, reading progress | 180 days |
| `omiro_feedback_context` | Preferences | Feedback rating, source and page context | 30 days |
| `omiro_campaign_first` | Marketing | First UTM attribution and landing page | 90 days |
| `omiro_campaign_last` | Marketing | Last UTM attribution and landing page | 30 days |

All OMIRO cookies use `Path=/`, `SameSite=Lax`, and `Secure` on HTTPS.

## Events

Existing GA4 events preserved to avoid duplicates:

- `page_view`
- `button_click`
- `whatsapp_click`
- `coffee_click`, `support_click`, `download_click`, `resource_click`
- `scroll_depth` at 25, 50, 75 and 100 percent
- `article_engaged_read` at 75 percent article progress plus 30 visible seconds

New or expanded events:

- `article_read_progress` at 25, 50, 75 and 100 percent of article body
- `outbound_click` with destination domain
- `internal_link_click` with destination path
- `category_click` with category slug
- `search_use` with shortened search term; obvious email and long number patterns removed
- `feedback_open`
- `feedback_submit` with rating only, never form text or contact details
- `email_click`
- `time_on_page_bucket` with 0-9, 10-29, 30-59, 60-119, 120-299 or 300+ seconds
- `consent_update` in dataLayer; sent to GA4 only through later consented events

Events also carry content type, category, author, article slug, publish and modified dates, language, word count, page path and title when available. With Marketing consent, last UTM source, medium and campaign are attached.

## Data flow

Current flow after Analytics consent:

1. Browser creates anonymous first-party visitor and session IDs.
2. Event is pushed to `window.dataLayer`.
3. Event is sent to GA4.
4. If `ANALYTICS_ENDPOINT` is later configured, the same event JSON is sent with `navigator.sendBeacon` to that collector.

`ANALYTICS_ENDPOINT` is intentionally blank. Do not enable it until a same-origin collector, authentication or abuse controls, retention job and database ingestion are deployed and tested. A cross-origin endpoint would also need an explicit CSP `connect-src` update and privacy review.

## Admin database mapping

Agency OS schema: `DATABASE_SCHEMA.sql` in the OMIRO Agency OS files.

| Browser data | Database table | Mapping |
|---|---|---|
| `omiro_visitor` | `visitors` | `visitor_key`, first/last seen, language, consent status, internal flag |
| `omiro_session` | `sessions` | Visitor, start/end, landing/exit URL, referrer, UTM fields, counts, duration |
| `page_view` | `pageviews` | Session, visitor, viewed time, URL, title, category, scroll depth, time on page |
| Other events | `events` | Session, visitor, occurred time, event name, page URL, label, destination, numeric value, properties JSON |
| Consent choice | `consent_records` | Pseudonymous visitor reference when available, consent type, granted flag, recorded/withdrawn time, source |
| Feedback form | `feedback_submissions` | Submitted business/contact fields from Web3Forms or future webhook, kept separate from analytics events |
| GA4 aggregate API | `analytics_ga4` | Date, channel, sessions, engaged sessions, users, views, key events |
| Search Console API | `seo_metrics_search_console` | Date, page, query, impressions, clicks, CTR, position |
| Bing API | `bing_metrics` | Date, URL, impressions, clicks and index data when available |
| Sync jobs | `data_sources`, `sync_runs` | Source status, last sync, records imported, errors |

Future ingestion options, in order:

1. GA4 Data API aggregate import for reporting.
2. Same-origin first-party collector writing validated events to the database.
3. Web3Forms webhook or Gmail import for feedback submissions.
4. Search Console and Bing scheduled API imports.

## Privacy and retention

- Consent: 180 days.
- Visitor cookie: 365 days.
- Session cookie: about 30 minutes.
- Preferences: 180 days.
- Feedback context: 30 days.
- Campaign first touch: 90 days; last touch: 30 days.
- Raw event retention should be reviewed before collector launch. Aggregate or delete raw pseudonymous events when no longer needed.
- Feedback and lead PII stays restricted and separate from analytics.
- Never collect passwords, OTPs, payment card details or private documents in analytics.
- Deletion requests are tracked in `data_deletion_requests` and completed with proof.

## Files

- `assets/analytics.js`: consent UI, cookie handling, GA4 gate, first-party IDs and events.
- `assets/site-config.js`: GA4 ID and blank optional first-party endpoint.
- `cookie-policy.html`: public cookie list and controls.
- `privacy.html`: updated analytics, feedback, retention and deletion sections.
- `feedback.html`: analytics script tags added only; existing local feedback changes preserved.
- `.htaccess`: not touched. Current CSP already allows GA4 and same-origin connections.

## Deployment notes

- Existing pages reference `analytics.js?v=ui5`; JS is served with revalidation headers, so the updated file should be fetched after deploy. New cookie and feedback pages reference `v=ui6`.
- Verify live after push: first visit banner, reject sets no analytics cookies, accept sets IDs, customize saves categories, cookie settings reopens, GA4 DebugView receives one page_view and no duplicate events.
- Register new GA4 custom dimensions before relying on reports: visitor_id, session_id, category_slug, search_term, destination_domain, time_bucket, feedback_rating, percent_read.
