/* OBORD privacy choices: first-visit notice and Privacy settings.
   Three optional features: visit counting with Cloudflare Web Analytics (no
   cookies; never loaded when the browser sends Global Privacy Control or Do Not
   Track), the live research feed (the visitor's browser contacts Europe PMC,
   Crossref, and OpenAlex), and remembering the light or dark theme.
   All are on by default. The choice itself is kept in this browser only. */
(function () {
  "use strict";
  var KEY = "obord-privacy";
  var defaults = { feed: true, theme: true, count: true, decided: false };
  var CF_TOKEN = "9e3003b010624316afc08406bc409684";

  function read() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v && typeof v === "object") return { feed: v.feed !== false, theme: v.theme !== false, count: v.count !== false, decided: !!v.decided }; } catch (e) {}
    return { feed: defaults.feed, theme: defaults.theme, count: defaults.count, decided: false };
  }
  function write(c) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ feed: !!c.feed, theme: !!c.theme, count: !!c.count, decided: true }));
      if (!c.theme) localStorage.removeItem("obord-theme");
    } catch (e) {}
  }
  var choice = read();

  // Apply a remembered theme early, only when the visitor allows it.
  if (choice.theme) { try { var t = localStorage.getItem("obord-theme"); if (t) document.documentElement.setAttribute("data-theme", t); } catch (e) {} }

  // Global Privacy Control and Do Not Track always turn visit counting off.
  function signalOff() { return navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1"; }
  function loadCounter() {
    if (!read().count || signalOff() || document.querySelector("script[data-cf-beacon]")) return;
    var s = document.createElement("script");
    s.type = "module"; s.defer = true;
    s.src = "https://static.cloudflareinsights.com/beacon.min.js?token=" + CF_TOKEN;
    s.setAttribute("data-cf-beacon", JSON.stringify({ token: CF_TOKEN }));
    document.head.appendChild(s);
  }

  window.OBORDPrivacy = {
    countAllowed: function () { return read().count && !signalOff(); },
    feedAllowed: function () { return read().feed; },
    themeAllowed: function () { return read().theme; },
    rememberTheme: function (t) { if (read().theme) { try { localStorage.setItem("obord-theme", t); } catch (e) {} } },
    open: openSettings
  };

  var privacyHref = (document.documentElement.getAttribute("data-root") || "") + "privacy.html";

  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }

  function save(c) { write(c); location.reload(); }

  function showNotice() {
    var n = el("div", { "class": "privacy-notice", role: "region", "aria-label": "Privacy notice" },
      '<h2>Your privacy on OBORD</h2>' +
      '<p>OBORD sets no cookies and collects no personal information. Three optional features go beyond showing the page: counting visits with Cloudflare Web Analytics, which uses no cookies; the live research feed, which your browser requests from Europe PMC, Crossref, and OpenAlex; and remembering your light or dark theme in this browser. <a href="' + privacyHref + '">Read the Privacy Notice</a>.</p>' +
      '<div class="row"><button type="button" class="btn primary" id="pn-keep">Keep on</button><button type="button" class="btn" id="pn-off">Turn off</button><button type="button" class="btn" id="pn-settings">Settings</button></div>');
    document.body.appendChild(n);
    n.querySelector("#pn-keep").addEventListener("click", function () { write({ feed: true, theme: true, count: true }); n.remove(); });
    n.querySelector("#pn-off").addEventListener("click", function () { save({ feed: false, theme: false, count: false }); });
    n.querySelector("#pn-settings").addEventListener("click", function () { n.remove(); openSettings(); });
  }

  function openSettings() {
    var c = read();
    var d = el("dialog", { "class": "psettings", "aria-labelledby": "ps-h" },
      '<h2 id="ps-h">Privacy settings</h2>' +
      '<label class="opt"><input type="checkbox" id="ps-count"' + (c.count ? " checked" : "") + '><div><strong>Count my visits</strong><span>Cloudflare Web Analytics records the page, the referring site, and your country, device, and browser for OBORD\'s visit totals. It uses no cookies and does not track you. It never runs when your browser sends Global Privacy Control or Do Not Track.</span></div></label>' +
      '<label class="opt"><input type="checkbox" id="ps-feed"' + (c.feed ? " checked" : "") + '><div><strong>Live research feed</strong><span>Your browser requests the newest studies from Europe PMC, Crossref, and OpenAlex, which receive your IP address as with any web request.</span></div></label>' +
      '<label class="opt"><input type="checkbox" id="ps-theme"' + (c.theme ? " checked" : "") + '><div><strong>Remember my theme</strong><span>Your light or dark choice is stored in this browser only and never sent to OBORD.</span></div></label>' +
      '<p style="font-size:.86rem;color:var(--muted);margin:0 0 8px">OBORD sets no cookies. With all three turned off, the site contacts no outside service and stores only this choice. <a href="' + privacyHref + '">Privacy Notice</a></p>' +
      '<div class="row"><button type="button" class="btn" id="ps-cancel">Cancel</button><button type="button" class="btn primary" id="ps-save">Save</button></div>');
    document.body.appendChild(d);
    d.querySelector("#ps-cancel").addEventListener("click", function () { d.close(); d.remove(); });
    d.querySelector("#ps-save").addEventListener("click", function () { save({ count: d.querySelector("#ps-count").checked, feed: d.querySelector("#ps-feed").checked, theme: d.querySelector("#ps-theme").checked }); });
    d.addEventListener("close", function () { if (d.parentNode) d.remove(); });
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    d.querySelector("#ps-count").focus();
  }

  function wire() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-privacy-settings]"), function (b) { b.addEventListener("click", openSettings); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-theme-toggle]"), function (b) {
      b.addEventListener("click", function () {
        var root = document.documentElement, cur = root.getAttribute("data-theme");
        if (cur !== "dark" && cur !== "light") cur = (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
        var next = cur === "dark" ? "light" : "dark";
        root.setAttribute("data-theme", next); window.OBORDPrivacy.rememberTheme(next);
      });
    });
    if (!read().decided) showNotice();
    loadCounter();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
