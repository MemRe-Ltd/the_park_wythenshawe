# Automatic reception closure banner

The local Cloudflare Worker preview adds a full-width bright yellow urgent-help bar to every HTML page, including the HTML 404 page, when the London date is a Saturday, Sunday or England and Wales bank holiday. It says “Routine reception is closed” and provides 111/999 phone links, so the message distinguishes routine enquiries from booked Saturday extended access. The bar follows the skip link in the page order, keeping that link as the first keyboard target. CSS, images, documents, redirects and other non-HTML responses pass through unchanged. The Worker checks the response content type, so even a missing dotted URL that returns an HTML 404 can show the bar. HTML responses are not cached so a closed-day bar cannot remain after the London date changes. Weekday after-hours behavior is not included.

The project has no production hosting integration for this Worker. To preview it, first run `npm run build:demo`, then run `npx wrangler dev --local --port 8790 --assets _preview`. Passing `_preview` explicitly makes Wrangler serve the ignored build output during local preview. Open any page at <http://localhost:8790/>; the bar appears on all HTML pages on closure days, including <http://localhost:8790/404.html>. This local configuration reads static files from `_preview`; it does not publish or deploy anything. Preview protections from the Eleventy build remain in the assets, including noindex and no-follow headers.

## Bank holiday source data

`practice/bank-holidays.json` contains the `england-and-wales` events from the official [GOV.UK bank holidays JSON](https://www.gov.uk/bank-holidays.json), downloaded on 2 December 2026. Dates are committed so the Worker makes no external request when a patient visits. The snapshot contains official event dates from 2021 through 2029.

To refresh it, download the official JSON, keep the `england-and-wales` division and its `events`, record the retrieval date in the file, and review the diff against the source. Keep its title, date and notes values intact. Add newly published future dates as soon as GOV.UK provides them. Check the covered year range periodically; if the current or next calendar year is missing, refresh before relying on future closures. The Worker treats Saturday and Sunday as closed even when bank-holiday data has ended.

Rare practice-confirmed exceptions can be entered in `DATE_OVERRIDES` in `worker/closure-logic.js` using `YYYY-MM-DD: true` for closed or `YYYY-MM-DD: false` for open. An override takes precedence over weekends and bank holidays. Add an automated test and document the confirmed source when making an exception. The map is empty until such a date is confirmed.

This logic does not infer weekday reception hours or after-hours closures. The banner and its calendar require practice review before any live use. See the related open safety action in the hazard log.
