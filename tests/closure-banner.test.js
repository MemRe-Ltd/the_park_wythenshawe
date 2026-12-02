import test from "node:test";
import assert from "node:assert/strict";
import {
  BANK_HOLIDAY_DATES,
  CLOSURE_MARKUP,
  DATE_OVERRIDES,
  createAssetRequest,
  isClosedOn,
  londonDate,
} from "../worker/closure-logic.js";
import worker from "../worker/index.js";

class TestHTMLRewriter {
  handlers = [];

  on(selector, handler) {
    this.handlers.push({ selector, handler });
    return this;
  }

  transform(response) {
    const handlers = this.handlers;
    const body = new ReadableStream({
      async start(controller) {
        let output = await new Response(response.body).text();
        let foundSkip = false;
        for (const { selector, handler } of handlers) {
          if (selector === "a.nhsuk-skip-link") {
            const match = /<a\b[^>]*class="[^"]*nhsuk-skip-link[^"]*"[^>]*>[\s\S]*?<\/a>/i.exec(
              output,
            );
            if (match) {
              foundSkip = true;
              handler.element({
                after(markup) {
                  output = output.replace(match[0], `${match[0]}${markup}`);
                },
              });
            }
          } else if (selector === 'header[role="banner"]' && !foundSkip) {
            const match = /<header\b[^>]*role="banner"[^>]*>/i.exec(output);
            if (match)
              handler.element({
                before(markup) {
                  output = output.replace(match[0], `${markup}${match[0]}`);
                },
              });
          }
        }
        controller.enqueue(new TextEncoder().encode(output));
        controller.close();
      },
    });
    return {
      body,
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    };
  }
}

test("London dates change at local midnight across Friday to Saturday in BST", () => {
  assert.equal(londonDate(new Date("2026-07-03T22:59:00Z")), "2026-07-03");
  assert.equal(londonDate(new Date("2026-07-03T23:00:00Z")), "2026-07-04");
  assert.equal(isClosedOn(londonDate(new Date("2026-07-03T22:59:00Z"))), false);
  assert.equal(isClosedOn(londonDate(new Date("2026-07-03T23:00:00Z"))), true);
});

test("London dates change at local midnight across Sunday to Monday in BST", () => {
  assert.equal(londonDate(new Date("2026-07-05T22:59:00Z")), "2026-07-05");
  assert.equal(londonDate(new Date("2026-07-05T23:00:00Z")), "2026-07-06");
  assert.equal(isClosedOn(londonDate(new Date("2026-07-05T22:59:00Z"))), true);
  assert.equal(isClosedOn(londonDate(new Date("2026-07-05T23:00:00Z"))), false);
});

test("the committed GOV.UK list marks bank holidays as closed", () => {
  assert.ok(BANK_HOLIDAY_DATES.includes("2026-12-25"));
  assert.equal(isClosedOn("2026-12-25"), true);
  assert.equal(isClosedOn("2026-12-24"), false);
});

test("explicit dates can override weekend and bank-holiday rules", () => {
  assert.equal(isClosedOn("2026-07-04", [], { "2026-07-04": false }), false);
  assert.equal(isClosedOn("2026-07-06", [], { "2026-07-06": true }), true);
  assert.deepEqual(DATE_OVERRIDES, {});
});

test("the same closure bar is added to Home, Appointments, and a secondary HTML page", async () => {
  const previousDate = globalThis.Date;
  const previousRewriter = globalThis.HTMLRewriter;
  globalThis.Date = class TestDate extends previousDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-05T12:00:00Z"]));
    }
  };
  globalThis.HTMLRewriter = TestHTMLRewriter;
  try {
    for (const pathname of ["/", "/appointments/", "/about/"]) {
      const result = await worker.fetch(new Request(`https://preview.test${pathname}`), {
        ASSETS: {
          fetch: async () =>
            new Response(
              '<body><a class="nhsuk-skip-link" href="#main">Skip</a><header role="banner">Header</header><main>Page</main></body>',
              { headers: { "Content-Type": "text/html" } },
            ),
        },
      });
      assert.match(await result.text(), /Routine reception is closed/);
      assert.equal(result.headers.get("Cache-Control").includes("no-store"), true);
    }
  } finally {
    globalThis.Date = previousDate;
    globalThis.HTMLRewriter = previousRewriter;
  }
});

test("the banner is full-width yellow, plain, and includes fixed urgent phone links", () => {
  assert.match(CLOSURE_MARKUP, /background:#ffeb3b/);
  assert.match(CLOSURE_MARKUP, /Routine reception is closed/);
  assert.match(CLOSURE_MARKUP, /href="tel:111"/);
  assert.match(CLOSURE_MARKUP, /href="tel:999"/);
});

test("conditional and range headers are removed before rewriting full HTML", () => {
  const request = new Request("https://preview.test/appointments/", {
    headers: {
      "If-None-Match": '"old-version"',
      "If-Modified-Since": "Wed, 01 Jul 2026 00:00:00 GMT",
      "If-Match": '"version"',
      "If-Unmodified-Since": "Wed, 01 Jul 2026 00:00:00 GMT",
      Range: "bytes=0-10",
      "If-Range": '"version"',
    },
  });
  const assetRequest = createAssetRequest(request);
  for (const header of [
    "If-None-Match",
    "If-Modified-Since",
    "If-Match",
    "If-Unmodified-Since",
    "Range",
    "If-Range",
  ]) {
    assert.equal(assetRequest.headers.has(header), false);
  }
});

test("HTML 404 keeps its status, gets the bar after the skip target, and cannot cache stale closure state", async () => {
  const previousDate = globalThis.Date;
  const previousRewriter = globalThis.HTMLRewriter;
  globalThis.Date = class TestDate extends previousDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-05T12:00:00Z"]));
    }
  };
  globalThis.HTMLRewriter = TestHTMLRewriter;
  try {
    const html =
      '<body><a class="nhsuk-skip-link" href="#main">Skip to main content</a><header role="banner">Header</header><main>Missing</main></body>';
    let calls = 0;
    const result = await worker.fetch(
      new Request("https://preview.test/404.html", { headers: { "If-None-Match": '"yesterday"' } }),
      {
        ASSETS: {
          fetch: async (request) => {
            calls += 1;
            if (calls === 1) return new Response(null, { status: 304 });
            assert.equal(request.headers.has("If-None-Match"), false);
            return new Response(html, {
              status: 404,
              headers: { "Content-Type": "text/html", ETag: '"yesterday"' },
            });
          },
        },
      },
    );
    const body = await result.text();
    assert.equal(result.status, 404);
    assert.equal(calls, 2);
    assert.ok(
      body.indexOf('class="nhsuk-skip-link"') < body.indexOf("Routine reception is closed"),
    );
    assert.ok(body.indexOf("Routine reception is closed") < body.indexOf("<header"));
    assert.equal(result.headers.get("Cache-Control").includes("no-store"), true);
    assert.equal(result.headers.has("ETag"), false);
  } finally {
    globalThis.Date = previousDate;
    globalThis.HTMLRewriter = previousRewriter;
  }
});

test("CSS assets and redirects pass through with their original caching and status", async () => {
  const cssResponse = new Response("body{}", {
    headers: { "Content-Type": "text/css", "Cache-Control": "public, max-age=86400" },
  });
  const css = await worker.fetch(new Request("https://preview.test/assets/practice.css"), {
    ASSETS: {
      fetch: async (request) => {
        assert.equal(request.url.endsWith("/assets/practice.css"), true);
        return cssResponse;
      },
    },
  });
  assert.equal(css.status, 200);
  assert.equal(css.headers.get("Cache-Control"), "public, max-age=86400");
  assert.equal(await css.text(), "body{}");

  const redirectResponse = Response.redirect("https://preview.test/about/", 301);
  const redirect = await worker.fetch(new Request("https://preview.test/old-page"), {
    ASSETS: { fetch: async () => redirectResponse },
  });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get("Location"), "https://preview.test/about/");
});

test("a dotted missing asset with an HTML 404 gets the closure bar but real CSS 304 passes through", async () => {
  const previousDate = globalThis.Date;
  const previousRewriter = globalThis.HTMLRewriter;
  globalThis.Date = class TestDate extends previousDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-25T12:00:00Z"]));
    }
  };
  globalThis.HTMLRewriter = TestHTMLRewriter;
  try {
    const missing = await worker.fetch(new Request("https://preview.test/missing.pdf"), {
      ASSETS: {
        fetch: async () =>
          new Response(
            '<body><a class="nhsuk-skip-link" href="#main">Skip</a><header role="banner">Header</header></body>',
            {
              status: 404,
              headers: { "Content-Type": "text/html" },
            },
          ),
      },
    });
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /Routine reception is closed/);

    const original304 = new Response(null, { status: 304, headers: { ETag: '"asset"' } });
    let calls = 0;
    const css = await worker.fetch(
      new Request("https://preview.test/assets/practice.css", {
        headers: { "If-None-Match": '"asset"' },
      }),
      {
        ASSETS: {
          fetch: async () => {
            calls += 1;
            return calls === 1
              ? original304
              : new Response("body{}", { headers: { "Content-Type": "text/css" } });
          },
        },
      },
    );
    assert.equal(css.status, 304);
    assert.equal(css.headers.get("ETag"), '"asset"');
    assert.equal(css.headers.has("Cache-Control"), false);
    assert.equal(calls, 2);
  } finally {
    globalThis.Date = previousDate;
    globalThis.HTMLRewriter = previousRewriter;
  }
});
