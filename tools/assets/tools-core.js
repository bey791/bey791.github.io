/* Be Leaded free tools: shared core. DNS over HTTPS, history, share links, copy, reports, toasts.
   No dependencies. Everything runs in the visitor's browser. */
(function (w, d) {
  "use strict";
  if (w.BLT) return;

  var CF = "https://cloudflare-dns.com/dns-query?", GG = "https://dns.google/resolve?";
  var cache = {};

  function getJson(url, accept, ms) {
    var ctl = w.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 6000);
    var opts = { signal: ctl ? ctl.signal : undefined };
    if (accept) opts.headers = { accept: accept };
    return fetch(url, opts).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }, function (e) { clearTimeout(timer); throw e; });
  }

  /* One DNS question. Cloudflare first, Google if Cloudflare fails or times out. */
  function dns(name, type, opt) {
    opt = opt || {};
    var key = String(name).toLowerCase() + "|" + type;
    if (!opt.fresh && cache[key]) return cache[key];
    var q = "name=" + encodeURIComponent(name) + "&type=" + encodeURIComponent(type);
    var p = getJson(CF + q, "application/dns-json", opt.timeout).then(function (j) { j._src = "Cloudflare DNS"; return j; })
      .catch(function () { return getJson(GG + q, "", opt.timeout).then(function (j) { j._src = "Google DNS"; return j; }); })
      .then(function (j) {
        return { status: j.Status, answers: j.Answer || [], src: j._src };
      });
    cache[key] = p;
    p.catch(function () { delete cache[key]; });
    return p;
  }

  /* TXT data arrives quoted and split by Cloudflare, unquoted by Google. Join both shapes. */
  function txtJoin(s) {
    s = String(s || "");
    if (s.charAt(0) !== '"') return s;
    var out = "", m, re = /"((?:[^"\\]|\\.)*)"/g;
    while ((m = re.exec(s))) out += m[1].replace(/\\(\d{3})/g, function (_, n) { return String.fromCharCode(+n); }).replace(/\\(.)/g, "$1");
    return out;
  }

  function txt(name, opt) {
    return dns(name, "TXT", opt).then(function (r) {
      r.list = r.answers.filter(function (a) { return a.type === 16; }).map(function (a) { return txtJoin(a.data); });
      return r;
    });
  }

  /* Run promise factories with a concurrency cap. */
  function pool(items, limit, fn) {
    var i = 0, out = new Array(items.length);
    function next() {
      if (i >= items.length) return Promise.resolve();
      var k = i++;
      return Promise.resolve(fn(items[k], k)).then(function (v) { out[k] = v; }, function (e) { out[k] = { error: e }; }).then(next);
    }
    var runners = [];
    for (var n = 0; n < Math.min(limit, items.length); n++) runners.push(next());
    return Promise.all(runners).then(function () { return out; });
  }

  /* Local history, newest first. Lives only in this browser. */
  function hist(tool) {
    var key = "blt:" + tool;
    function read() { try { return JSON.parse(localStorage.getItem(key) || "[]") || []; } catch (e) { return []; } }
    function write(a) { try { localStorage.setItem(key, JSON.stringify(a)); } catch (e) {} }
    return {
      all: read,
      add: function (entry) { var a = read(); a.unshift(entry); write(a.slice(0, 30)); },
      clear: function () { try { localStorage.removeItem(key); } catch (e) {} },
      recent: function (n) {
        var seen = {}, out = [];
        read().forEach(function (e) { if (!seen[e.k]) { seen[e.k] = 1; out.push(e); } });
        return out.slice(0, n || 6);
      },
      before: function (k, t) {
        var a = read();
        for (var i = 0; i < a.length; i++) if (a[i].k === k && a[i].t < t) return a[i];
        return null;
      }
    };
  }

  function params() { try { return new URLSearchParams(w.location.search); } catch (e) { return { get: function () { return null; } }; } }
  function setParams(obj) {
    try {
      var u = new URL(w.location.href);
      u.search = "";
      Object.keys(obj).forEach(function (k) { if (obj[k] != null && obj[k] !== "") u.searchParams.set(k, obj[k]); });
      w.history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) {}
  }

  function copy(text) {
    if (w.navigator.clipboard && w.isSecureContext) {
      return w.navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    }
    return Promise.resolve(fallback());
    function fallback() {
      var t = d.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      d.body.appendChild(t); t.select();
      var ok = false; try { ok = d.execCommand("copy"); } catch (e) {}
      d.body.removeChild(t);
      return ok;
    }
  }

  var toastEl, toastT;
  function toast(msg) {
    if (!toastEl) {
      toastEl = d.createElement("div");
      toastEl.className = "t-toast tl";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      d.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.setAttribute("data-on", "");
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.removeAttribute("data-on"); }, 2200);
  }

  /* Copy buttons: any element with data-t-copy copies its value. */
  d.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-t-copy]");
    if (!b) return;
    copy(b.getAttribute("data-t-copy")).then(function (ok) {
      toast(ok ? (b.getAttribute("data-t-done") || "Copied") : "Copy failed. Select the text and copy it.");
      if (ok) { b.setAttribute("data-done", ""); setTimeout(function () { b.removeAttribute("data-done"); }, 1600); }
    });
  });

  function download(name, text, type) {
    try {
      var blob = new Blob([text], { type: type || "text/plain;charset=utf-8" });
      var a = d.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      d.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } catch (e) { toast("Download failed. Use Copy report instead."); }
  }

  var loaded = {};
  function load(src) {
    if (!loaded[src]) loaded[src] = new Promise(function (res, rej) {
      var s = d.createElement("script"); s.src = src; s.async = true; s.onload = res; s.onerror = rej; d.head.appendChild(s);
    });
    return loaded[src];
  }

  function reduced() { return !!(w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ago(t) {
    var s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    var n = Math.round(s / 86400); return n + (n === 1 ? " day ago" : " days ago");
  }
  function when(t) {
    try { return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) { return new Date(t).toISOString(); }
  }
  function cta(slug, position) {
    position = position || "results";
    return "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=tool&utm_campaign=" + encodeURIComponent(position) + "&utm_content=tools-" + encodeURIComponent(slug);
  }
  function track(name, p) { try { if (typeof w.gtag === "function") w.gtag("event", name, p || {}); } catch (e) {} }
  /* A completed tool run. tool_check stays for existing reports; tool_use is the funnel event. */
  function ran(slug, extra) {
    extra = extra || {};
    extra.tool_name = extra.tool_name || slug;
    track("tool_check", extra);
    track("tool_use", extra);
  }
  function resultCta(slug, text, opt) {
    opt = opt || {};
    var pos = opt.position || "results";
    var id = opt.id ? ' id="' + esc(opt.id) + '"' : "";
    var hid = opt.hidden ? " hidden" : "";
    var pid = opt.textId ? ' id="' + esc(opt.textId) + '"' : "";
    return '<div class="t-cta"' + id + hid + "><p" + pid + ">" + esc(text) + '</p><a class="t-btn t-btn-sm" href="' + cta(slug, pos) + '" target="_blank" rel="noopener" data-cta="' + esc(pos) + '" data-tool="' + esc(slug) + '" data-cta-position="' + esc(pos) + '">Book a 15-min teardown of these results</a></div>';
  }
  function paintCta(el, slug, text, position) {
    if (!el) return;
    position = position || "results";
    var p = el.querySelector("p");
    if (p && text != null) p.textContent = text;
    var a = el.querySelector("a");
    if (a) {
      a.href = cta(slug, position);
      a.setAttribute("data-cta", position);
      a.setAttribute("data-tool", slug);
      a.setAttribute("data-cta-position", position);
      a.textContent = "Book a 15-min teardown of these results";
    }
    el.hidden = false;
  }

  var ICONS = {
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    warn: '<path d="M12 4.5l8.5 15h-17z"/><path d="M12 10.5v4"/><path d="M12 17.6v.1"/>',
    x: '<path d="M7 7l10 10M17 7L7 17"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 8v.1"/>',
    chev: '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    down: '<path d="M12 4.5v11"/><path d="M7.5 11l4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>',
    again: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    cmp: '<path d="M7 7.5h11.5l-3-3"/><path d="M17 16.5H5.5l3 3"/>',
    at: '<circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.4a2.6 2.6 0 0 0 5.2 0V12a8.8 8.8 0 1 0-3.4 6.9"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>'
  };
  function icon(name, cls) { return '<svg class="t-ico' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || "") + "</svg>"; }

  /* Info tips: any [data-tip] element explains itself on hover, keyboard focus or tap. */
  var tipEl, tipFor = null;
  function tipShow(el) {
    if (!tipEl) {
      tipEl = d.createElement("div"); tipEl.className = "t-tipbox"; tipEl.id = "t-tipbox"; tipEl.setAttribute("role", "tooltip");
      d.body.appendChild(tipEl);
    }
    if (tipFor && tipFor !== el) tipFor.removeAttribute("aria-describedby");
    tipFor = el;
    tipEl.textContent = el.getAttribute("data-tip");
    el.setAttribute("aria-describedby", "t-tipbox");
    tipEl.style.left = "0px"; tipEl.style.top = "0px";
    var r = el.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight, vw = d.documentElement.clientWidth;
    var left = Math.max(8, Math.min(vw - tw - 8, r.left + r.width / 2 - tw / 2)), top = r.top - th - 8;
    if (top < 8) top = r.bottom + 8;
    tipEl.style.left = (left + w.pageXOffset) + "px"; tipEl.style.top = (top + w.pageYOffset) + "px";
    tipEl.setAttribute("data-on", "");
  }
  function tipHide() {
    if (tipEl) tipEl.removeAttribute("data-on");
    if (tipFor) tipFor.removeAttribute("aria-describedby");
    tipFor = null;
  }
  function tipOf(t) { return t && t.closest ? t.closest("[data-tip]") : null; }
  d.addEventListener("pointerover", function (ev) { var t = tipOf(ev.target); if (t && ev.pointerType === "mouse") tipShow(t); });
  d.addEventListener("pointerout", function (ev) { var t = tipOf(ev.target); if (t && ev.pointerType === "mouse" && !t.contains(ev.relatedTarget)) tipHide(); });
  var downAt = 0;
  d.addEventListener("pointerdown", function () { downAt = Date.now(); }, true);
  d.addEventListener("focusin", function (ev) { var t = tipOf(ev.target); if (t) { if (Date.now() - downAt > 400) tipShow(t); } else if (tipFor) tipHide(); });
  var lastPointer = "mouse";
  d.addEventListener("pointerdown", function (ev) { lastPointer = ev.pointerType || "mouse"; }, true);
  d.addEventListener("click", function (ev) {
    var t = tipOf(ev.target);
    if (t) {
      ev.preventDefault();
      var showing = tipFor === t && tipEl && tipEl.hasAttribute("data-on");
      if (showing && (lastPointer !== "mouse" || !ev.detail)) tipHide(); else tipShow(t);
    } else if (tipFor) tipHide();
  });
  d.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") tipHide();
    var t = tipOf(ev.target);
    if (t && t === ev.target && t.tagName !== "BUTTON" && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); tipShow(t); }
  });
  w.addEventListener("scroll", function () { if (tipFor && !tipFor.matches(":focus")) tipHide(); }, { passive: true });
  w.addEventListener("resize", tipHide);
  function tip(text, about) { return '<button type="button" class="t-i" data-tip="' + esc(text) + '" aria-label="About ' + esc(about) + '">i</button>'; }
  function badge(s, text) {
    var ic = s === "wait" ? '<span class="t-spin" aria-hidden="true"></span>' : icon(s === "pass" ? "check" : s === "fail" ? "x" : s === "warn" ? "warn" : "info");
    return '<span class="t-badge" data-s="' + s + '">' + ic + esc(text) + "</span>";
  }

  w.BLT = {
    dns: dns, txt: txt, txtJoin: txtJoin, pool: pool, hist: hist, params: params, setParams: setParams,
    copy: copy, toast: toast, download: download, load: load, reduced: reduced, esc: esc, ago: ago, when: when,
    cta: cta, track: track, ran: ran, resultCta: resultCta, paintCta: paintCta, icon: icon, tip: tip, badge: badge, tipHide: tipHide
  };
})(window, document);
