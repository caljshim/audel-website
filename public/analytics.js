/*
 * Vercel Web Analytics for the public pages only. Loaded before
 * /_vercel/insights/script.js. A page that isn't listed here is never
 * reported, and a listed one is reported as its plain path: no query string
 * and no #fragment, so ids and tokens stay in the browser.
 */
(function () {
  var PAGES = {
    "/": "/",
    "/home.html": "/",
    "/privacy": "/privacy",
    "/privacy.html": "/privacy",
    "/privacy/health": "/privacy/health",
    "/privacy-health.html": "/privacy/health",
    "/terms": "/terms",
    "/terms.html": "/terms",
    "/terms/arbitration": "/terms/arbitration",
    "/terms-arbitration.html": "/terms/arbitration",
    "/support": "/support",
    "/support.html": "/support"
  };
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va("beforeSend", function (event) {
    var url = new URL(event.url);
    if (!Object.prototype.hasOwnProperty.call(PAGES, url.pathname)) return null;
    return { type: event.type, url: url.origin + PAGES[url.pathname] };
  });
})();
