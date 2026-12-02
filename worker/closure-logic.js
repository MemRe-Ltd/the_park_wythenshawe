import bankHolidays from "../practice/bank-holidays.json" with { type: "json" };

const LONDON_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Add practice-confirmed exceptional dates here as YYYY-MM-DD: true (closed)
// or false (open despite weekend/bank holiday). Leave empty until confirmed.
export const DATE_OVERRIDES = Object.freeze({});
export const BANK_HOLIDAY_DATES = Object.freeze(bankHolidays.events.map(({ date }) => date));

export function londonDate(instant) {
  const parts = Object.fromEntries(
    LONDON_DATE_FORMATTER.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isClosedOn(date, holidays = BANK_HOLIDAY_DATES, overrides = DATE_OVERRIDES) {
  if (Object.hasOwn(overrides, date)) return overrides[date];
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6 || holidays.includes(date);
}

export const CLOSURE_MARKUP =
  '<div class="park-closure-banner" role="status" aria-label="Reception closure information" style="display:block;width:100%;box-sizing:border-box;background:#ffeb3b;color:#212b32;padding:12px 16px;border-bottom:2px solid #212b32;font-family:inherit;font-size:inherit;line-height:inherit"><div class="nhsuk-width-container" style="max-width:960px;margin:0 auto"><p style="margin:0"><strong>Routine reception is closed.</strong> If you need urgent medical help, call <a class="nhsuk-link" href="tel:111">111</a>. If it’s a life-threatening emergency, call <a class="nhsuk-link" href="tel:999">999</a>.</p></div></div>';

export function createAssetRequest(request) {
  const headers = new Headers(request.headers);
  for (const name of [
    "If-None-Match",
    "If-Modified-Since",
    "If-Match",
    "If-Unmodified-Since",
    "Range",
    "If-Range",
  ]) {
    headers.delete(name);
  }
  return new Request(request, { headers });
}
