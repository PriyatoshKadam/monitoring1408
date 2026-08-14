# GA4FIX — Complete Detection Logic Reference

Every number and condition below is pulled directly from the current code, not from memory — this is what's actually running, not an approximation of it.

---

## 0. The end-to-end flow — how everything connects

**Real-time path (runs on every single event, no waiting):**
1. `monitor.js` sits in the visitor's browser, patching `fetch`/`XHR`/`sendBeacon`/the `Image.src` setter, plus wrapping `gtag()`/`fbq()`/`ttq.track()` at the call site.
2. Every observed tag fire gets batched client-side and flushed to `/api/ingest` every 4 seconds (or immediately on tab close/hide).
3. `/api/ingest` validates the site's API key, inserts one row per event into `tag_events`, then — in the same request, before responding — runs every **instant check** below against that row.
4. Any check that fires calls `raiseAlert()`, which first checks a **15-minute flood guard** (same site + vendor + event + rule_type deduped) before inserting into `alerts` and pushing to Slack/email.
5. Every insert is also pushed live to the dashboard over Server-Sent Events — no polling.

**Scheduled path (background cron jobs, independent of any single visitor):**

| Job | Interval | What it does |
|---|---|---|
| Anomaly detection | every 5 min | Section 8 |
| GTM container diff | every 60 sec | Section 7 |
| Baseline recompute | nightly, 3am | recalculates the "normal" numbers Section 8 compares against |
| Event registry / silent-event check | every 30 min | Section 11 |
| Synthetic browser checks | every 10 min, off by default | Section 10 |

---

## 1. Ad blocker detection

Two separate signals, combined — neither alone is enough.

**Signal A — is an ad blocker present at all, in this browser?**
A hidden `<div>` is created with classic ad-related class names (`adsbox`, `ad-banner`, etc. — the same names public blocklists target with CSS-hiding rules). After 200ms (giving the blocklist's CSS time to actually apply), the script checks if that div got hidden (`offsetHeight === 0`, `display: none`, etc.). This is the same well-known technique many "please disable your ad blocker" banners use.

**Signal B — did this specific request fail with no real server response?**
Distinguishes a genuine block (`fetch` throws, XHR `status === 0`, `sendBeacon` returns `false`, an `Image` fires `onerror`) from a real server-side error (an actual HTTP status code came back, meaning the request reached the server — the ad blocker did not stop it).

**Decision:** only if both are true, `failure_reason = "likely_blocked_by_adblocker"`.

**Server-side:** gets its own alert type, `adblocker_blocked`, at warning severity — deliberately separate from the generic `http_error` (critical), since this isn't a bug on the site.

**Known, disclosed limitation:** browsers deliberately never tell JS why a request failed (a privacy protection against fingerprinting installed extensions). This is the closest signal obtainable client-side, not a certainty.

---

## 2. Duplicate / double-firing detection

The foundational signal: every event carries `session_hash` (a random ID generated once per page load — refreshing always gets a new one) and a client-side timestamp captured the moment the event actually happened, not when the batch was sent or when the server received it.

**Tier 1 — transaction_id match.** If two `status: ok` events for the same vendor share the same `transaction_id`, checked across the last 7 days (not just the current page), that's unambiguous — a transaction ID should never legitimately repeat. Result: `duplicate_transaction`, critical, fires immediately regardless of timing.

**Tier 2 — item_id match.** Same vendor + event name + item_id, same session_hash (same page load), both `status: ok`. Result: `duplicate_item_event`, warning. No timing check needed — being on the same page load is already the meaningful constraint.

**Tier 3 — generic fallback.** Same vendor + event name + session_hash + page_path + parameter fingerprint (an empty fingerprint matches another empty one — that's the "no parameters at all" case). Then a timing check:
- 1500ms or less apart if the event carried parameters, flagged
- 400ms or less apart if it carried none, flagged (tighter window, since there's no other distinguishing signal)

Result: `duplicate_firing`, warning.

**What never gets flagged, by construction:**
- A refresh: new session_hash, never compared against the old one
- An SPA route change: different page_path, treated as a new legitimate virtual pageview
- Two different item_ids on the identical URL: different real things being tracked

**Disclosed, unfixable limitation:** a parameterless event firing twice within ~350ms could be a real firing bug, or a very fast deliberate double-click. No available signal (not params, not timing) distinguishes these — a genuine information gap in what a browser exposes, not a gap in the logic.

---

## 3. Missing required parameters

A small hardcoded map: `purchase` requires `revenue_value` + `currency`; `add_to_cart` requires `revenue_value`. If the event fires without them, result: `missing_param`, critical (these are the fields GA4 itself will silently discard the event over server-side, with no warning to the site owner).

---

## 4. Consent — three distinct checks, each catching a different failure mode

**a. Consent mismatch.** The site's own `gtag('consent', 'update', ...)` call reported `analytics_storage: denied`, but the tag fired anyway. Result: `consent_mismatch`, warning.

**b. Consent Mode signal missing entirely.** Different from (a): this is when the real outgoing request carries no `gcs`/`gcd` parameter at all (checked directly on the URL, ground truth, independent of whatever the page's own JS reported). Usually means Consent Mode was never wired up on this page at all. Result: `consent_not_implemented`, warning.

**c. CMP not wired to Google Consent Mode.** The cookie banner itself (OneTrust, Cookiebot, CookieYes, or Osano, read directly from each one's own JS API) recorded the visitor declined analytics, but that decision never reached Google's consent signal. This is the single most common real-world consent bug: a CMP gets installed and configured, but nobody writes the code connecting its decision to `gtag('consent', 'update', ...)`. Result: `cmp_not_wired`, critical (a compliance risk, not just a data-quality one).

---

## 5. Unknown script / Magecart-style detection

Every `<script src>` hostname on the page gets compared against a per-site allowlist. Any domain not on that list is logged as a script_finding. If it's specifically on a checkout/cart/payment page (matched via a path regex), result: `unknown_script`, critical.

---

## 6. GTM container-load detection

Two signals, since one alone proved unreliable in testing:
- Secondary: watching `dataLayer.push` for `gtm.js`/`gtm.load` event names
- Primary, more reliable: checking `window.google_tag_manager[containerId]`, the same object real tag-debugging tools check, after a 10-second wait

If a `gtmContainerId` is configured for the site and neither signal appears, result: `gtm_not_loaded`, critical.

---

## 7. GTM container change detection (the "probable cause" engine)

Every 60 seconds, the public `gtm.js?id=...` file is fetched and its `resource` block extracted via brace-counting (walking the string and tracking open/close brace depth, respecting string literals), not a regex — a regex boundary guess was confirmed broken against real containers.

**The identity problem:** real GTM tags in this public export have no name field, only a numeric `tag_id` and an internal `function` string (`__gaawe` for a GA4 event tag, `__googtag` for the Google tag config, etc.). Tags are matched between two snapshots by `tag_id`.

**The false-positive problem:** comparing the entire raw tag object flagged every tag on the container as "modified" on any publish, confirmed by fetching the same live container twice with zero real changes and finding zero differences, then simulating a real single-tag pause and finding all 20 tags falsely flagged. The fix: only compare a meaningful signature, the `function` type plus every `vtp_*` (visible template parameter) field, ignoring shared bookkeeping fields that shift on any publish regardless of which tag was actually touched. Re-verified after the fix: zero false positives with no changes, exactly one flagged tag when exactly one tag is paused.

Each genuine change (tag_added / tag_removed / tag_modified) raises its own standalone alert, not just a probable_cause note on some other alert, with severity info for additions/modifications and warning for removals. The dedup key includes the specific tag's identity, so a publish touching three different tags produces three alerts, not one that swallows the other two.

**Friendly names, optional:** if the site has completed the GTM OAuth flow (a separate, real Google API integration, not the public export), a lookup replaces "#13 (gaawe)" with the tag's actual configured name in the alert message. Without it, the numeric label is what you get, a real, disclosed limitation of the public-export approach.

---

## 8. Statistical anomaly detection (catches slow drift, not just hard failures)

Every 5 minutes: group the last 5 minutes of events by vendor + event name, and compare against `tag_baselines`, a per-site, per-vendor, per-event table bucketed by day-of-week and hour-of-day, recomputed nightly from the trailing 7 days.

- Skipped entirely if the baseline's average fire count is below 3, not enough history to judge yet.
- `fail_rate_spike` (critical): current success rate is more than 25 percentage points below the baseline's success rate for this exact hour/day-of-week.
- `volume_drift` (warning): fire count's z-score relative to the baseline's mean/stddev is below -2.

This is what catches a tag that's still firing, just at 40% of its normal rate all afternoon, something no single-event check would ever notice.

---

## 9. Per-vendor script load time

`PerformanceObserver({type: 'resource'})` entries are matched to a vendor by URL pattern, and each script's real, measured load and parse duration is recorded. Explicitly not presented as "milliseconds added to LCP" — that specific claim needs cross-site comparison (pages with a tag present vs. absent) at a scale one deployment's own traffic can't produce honestly. This is a direct measurement instead, aggregated as average and p75 per vendor over 24 hours.

---

## 10. Synthetic browser checks — off by default

A real headless Chromium visit, scheduled every 10 minutes, only if `ENABLE_SYNTHETIC_CHECKS=true` (default off — this genuinely broke a real Render deploy when Playwright's system dependencies couldn't be installed without root access on the native buildpack).

The check attempts to click a consent banner using common OneTrust/Cookiebot selectors, confirmed via a real test against a live site that this does not work universally; some custom banners won't match any generic selector. Because of that confirmed gap:
- A consent-gated vendor (GA4, Ads, Meta, TikTok, LinkedIn) missing from the synthetic visit results in warning, with the message explicitly noting the consent-click uncertainty
- A non-gated vendor missing results in critical — a clean, ad-blocker-free browser not seeing it is a much stronger signal

The comparison baseline: a vendor counts as "should be present" if it appeared in real-user traffic during at least 12 of the last 24 hourly buckets.

---

## 11. New-event and silent-event detection

**New event detected:** every successful event upserts into an `event_registry` table (site_id, vendor, event_name, unique). Postgres's xmax = 0 trick on the upsert's return value distinguishes a genuine first-ever INSERT from an update to an existing row, a true first-time occurrence results in `new_event_detected`, info.

**Event gone silent:** every 30 minutes, each registry entry's trailing-7-day average daily hit count is recalculated. If an event that was meaningfully active (3 or more hits/day average) hasn't fired in the last 48 hours, result: `event_gone_silent`, critical, with the message stating how many hours it's actually been silent.

---

## Severity summary, at a glance

| Severity | Rule types |
|---|---|
| Critical | http_error, missing_param, cmp_not_wired, unknown_script, gtm_not_loaded, duplicate_transaction, fail_rate_spike, event_gone_silent, synthetic non-gated vendor missing |
| Warning | adblocker_blocked, consent_mismatch, consent_not_implemented, duplicate_item_event, duplicate_firing, volume_drift, gtm_change_tag_removed, synthetic consent-gated vendor missing |
| Info | gtm_change_tag_added, gtm_change_tag_modified, new_event_detected |

Every alert, regardless of type, passes through the same 15-minute flood guard before delivery — one flapping tag can never spam the channel with the same alert repeatedly.
