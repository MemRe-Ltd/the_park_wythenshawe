import { CLOSURE_MARKUP, createAssetRequest, isClosedOn, londonDate } from "./closure-logic.js";

function withUncachedHeaders(headers) {
  const result = new Headers(headers);
  result.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  result.set("CDN-Cache-Control", "no-store");
  result.set("Cloudflare-CDN-Cache-Control", "no-store");
  result.delete("ETag");
  result.delete("Last-Modified");
  result.delete("Expires");
  return result;
}

function uncachedHtmlResponse(request, response, closed) {
  let body = response.body;
  if (closed && request.method === "GET") {
    let skipLinkFound = false;
    const transformed = new HTMLRewriter()
      .on("a.nhsuk-skip-link", {
        element(element) {
          skipLinkFound = true;
          element.after(CLOSURE_MARKUP, { html: true });
        },
      })
      .on('header[role="banner"]', {
        element(element) {
          // Generated pages include a skip link. If a future HTML error page
          // does not, place the bar before its header instead.
          if (!skipLinkFound) element.before(CLOSURE_MARKUP, { html: true });
        },
      })
      .transform(response);
    body = transformed.body;
    response = transformed;
  }
  const headers = withUncachedHeaders(response.headers);
  return new Response(request.method === "HEAD" ? null : body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isHtmlResponse(response) {
  return response.headers.get("content-type")?.toLowerCase().includes("text/html");
}

export default {
  async fetch(request, env) {
    if (!["GET", "HEAD"].includes(request.method)) return env.ASSETS.fetch(request);

    // Start with the original request so real asset ranges and validators keep
    // their normal behavior. Only retry conditional or partial responses when
    // needed to discover whether the complete response is HTML.
    let response = await env.ASSETS.fetch(request);
    if (response.status >= 300 && response.status < 400 && response.status !== 304) return response;

    if (response.status === 304 || response.status === 206) {
      const completeResponse = await env.ASSETS.fetch(createAssetRequest(request));
      if (
        completeResponse.status >= 300 &&
        completeResponse.status < 400 &&
        completeResponse.status !== 304
      )
        return response;
      if (isHtmlResponse(completeResponse)) response = completeResponse;
      else return response;
    }

    if (!isHtmlResponse(response)) return response;

    const closed = isClosedOn(londonDate(new Date()));
    return uncachedHtmlResponse(request, response, closed);
  },
};
