/* Spam word checker: phrases light up as you type, measured facts, drafts kept in this browser.
   Uses the phrase list in phrases.js. No score and no inbox prediction. */
(function (w, d) {
  "use strict";
  var B = w.BLT, L = w.SpamPhrases, $ = function (id) { return d.getElementById(id); };
  var app = $("sw-app");
  if (!B || !L || !app) return;

  var SLUG = "spam-word-checker", PAGE = "https://www.beleaded.com/tools/" + SLUG + "/";
  var H = B.hist("spam"), e = B.esc;
  var sub = $("sw-subject"), body = $("sw-body"), subB = $("sw-subject-b"), bodyB = $("sw-body-b"), live = $("sw-live");
  var CATS = L.CATEGORIES;
  var SHORT = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rb.gy", "tiny.cc", "shorturl.at", "rebrand.ly", "t.ly", "bl.ink", "s.id"];
  var ACRO = ("CEO CFO CTO COO CMO CRO CIO CISO CPO VP SVP EVP HR IT AI ML API APIs CRM ERP SAAS B2B B2C USA US UK EU UAE LLC INC LTD ROI KPI KPIs OKR OKRs SEO SEM PPC SMS PDF FAQ OK PS PPS FYI NYC SF LA GTM SDR SDRs BDR BDRs AE AEs CSV URL HTML CSS JS SQL AWS GCP IPO QA UX UI GDPR CCPA HIPAA SOC ISO NDA RFP POC MVP ARR MRR CAC LTV NPS EBITDA SMB SMBs MSP ESG DTC CPG FMCG OEM PST EST CST MST GMT UTC AM PM TV DM PR ID").split(" ");
  var TAG_RE = /\{\{\s*[^}]+\}\}|\{[A-Za-z][A-Za-z0-9_.]*\}|\[[A-Z][A-Za-z]+(?:\s+[A-Za-z]+)+\]|%[A-Za-z][A-Za-z0-9_]*%/g;
  var URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, CAPS_RE = /\b[A-Za-z]{2,}\b/g;
  var OPT_RE = /unsubscribe|opt[\s-]?out|not interested|stop (?:hearing|getting|receiving)|don.?t want to hear|remove (?:you|me) from|no longer (?:want|wish) to (?:hear|receive)|reply (?:with )?["“']?(?:stop|no|remove)\b/i;
  var EXAMPLE = {
    s: "URGENT: Free trial ends today!!",
    b: "Hi {{first_name}},\n\nThis is not spam. Our platform can DOUBLE your income and increase sales in 30 days, guaranteed.\n\nIt's a once in a lifetime deal with no obligation. Click here to claim your free gift before this limited time offer expires: https://bit.ly/3vXmQ2k\n\nAct now!!\n\nBest,\nSam"
  };
  var checked = false, scanning = false, draft = newId(), prevKeys = null, base = null, cur = null, saveT, liveT, lastLive = "", lastSaved = "", rafId = 0, tracked = false, cycle = {};

  /* ---------- measuring ---------- */
  function newId() { return "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function scan(text, re, fn) { re.lastIndex = 0; var m; while ((m = re.exec(text))) { fn(m); if (m.index === re.lastIndex) re.lastIndex++; } }
  function hostOf(u) { var r = String(u || ""); if (/^www\./i.test(r)) r = "http://" + r; try { return new URL(r).hostname.replace(/^www\./, "").toLowerCase(); } catch (x) { return ""; } }
  function isShort(u) { return SHORT.indexOf(hostOf(u)) >= 0; }
  function shout(wd) { return wd.length >= 2 && wd === wd.toUpperCase() && ACRO.indexOf(wd) < 0 && ACRO.indexOf(wd.toUpperCase()) < 0 && !/^[IVXLC]+$/.test(wd); }
  function uniq(a) { var s = {}, o = []; a.forEach(function (x) { var k = x.toLowerCase(); if (!s[k]) { s[k] = 1; o.push(x); } }); return o; }
  function wordsOf(t) { return String(t || "").trim().split(/\s+/).filter(function (x) { return /[A-Za-z0-9]/.test(x); }); }
  function sentences(t) { return String(t || "").split(/[.!?]+/).filter(function (x) { return /[A-Za-z0-9]/.test(x); }).length; }
  function syl(wd) { var x = wd.toLowerCase().replace(/[^a-z]/g, ""); if (!x) return 0; if (x.length <= 3) return 1; x = x.replace(/e$/, ""); var g = x.match(/[aeiouy]+/g); return Math.max(1, g ? g.length : 1); }
  function grade(t) {
    var ws = wordsOf(t), s = sentences(t);
    if (!ws.length || !s) return null;
    var n = 0; ws.forEach(function (x) { n += syl(x); });
    return { g: Math.max(0, Math.round((0.39 * (ws.length / s) + 11.8 * (n / ws.length) - 15.59) * 10) / 10), short: ws.length < 30 };
  }
  function ranges(text) {
    var out = [];
    L.find(text).forEach(function (h) { out.push({ a: h.start, z: h.end, k: "p", c: h.category, t: h.text }); });
    scan(text, TAG_RE, function (m) { out.push({ a: m.index, z: m.index + m[0].length, k: "tag", t: m[0] }); });
    scan(text, URL_RE, function (m) { var u = m[0].replace(/[.,);:\]!?]+$/, ""); out.push({ a: m.index, z: m.index + u.length, k: isShort(u) ? "short" : "url", t: u }); });
    scan(text, CAPS_RE, function (m) { if (shout(m[0])) out.push({ a: m.index, z: m.index + m[0].length, k: "caps", t: m[0] }); });
    var pr = { tag: 0, short: 1, url: 1, p: 2, caps: 3 }, taken = [], res = [];
    out.sort(function (x, y) { return pr[x.k] - pr[y.k] || x.a - y.a; }).forEach(function (r) {
      for (var i = 0; i < taken.length; i++) if (r.a < taken[i][1] && r.z > taken[i][0]) return;
      taken.push([r.a, r.z]); res.push(r);
    });
    return res.sort(function (x, y) { return x.a - y.a; });
  }
  function analyze(s, b) {
    var rs = ranges(s), rb = ranges(b), all = s + "\n" + b;
    var hitsS = rs.filter(function (r) { return r.k === "p"; }), hitsB = rb.filter(function (r) { return r.k === "p"; });
    var urls = [], caps = [], tags = [];
    scan(all, URL_RE, function (m) { urls.push(m[0].replace(/[.,);:\]!?]+$/, "")); });
    scan(all, TAG_RE, function (m) { tags.push(m[0]); });
    scan(all.replace(URL_RE, " ").replace(TAG_RE, " "), CAPS_RE, function (m) { if (shout(m[0])) caps.push(m[0]); });
    var cats = CATS.map(function (c) {
      var hs = hitsS.concat(hitsB).filter(function (h) { return h.c === c.id; });
      return { id: c.id, label: c.label, sug: c.suggestion, n: hs.length, phr: uniq(hs.map(function (h) { return h.t; })) };
    });
    return {
      s: s, b: b, rs: rs, rb: rb, n: hitsS.length + hitsB.length, nS: hitsS.length, cats: cats,
      urls: urls, shorts: uniq(urls.filter(isShort)), tags: uniq(tags), caps: uniq(caps),
      ex: (all.match(/!/g) || []).length, words: wordsOf(b).length, grade: grade(b), sl: Array.from(s.trim()).length,
      fwd: /^\s*(re|fw|fwd)\s*:/i.test(s), opt: OPT_RE.test(b), empty: !s.trim() && !b.trim()
    };
  }
  function facts(A) {
    var F = [];
    F.push({ id: "subject", s: A.s.trim() ? "info" : "warn", l: "Subject length", v: A.s.trim() ? A.sl + " characters" : "No subject",
      n: A.s.trim() ? 'See how it shows in Gmail, Outlook and on an iPhone with the <a href="/tools/subject-line-tester/?s=' + encodeURIComponent(A.s.trim()) + '">subject line tester</a>.' : "An email with no subject looks like bulk mail to readers and to some filters." });
    if (A.fwd) F.push({ s: "warn", l: "Reply or forward prefix", v: A.s.trim().split(":")[0] + ":", n: "RE: or FW: on a first email pretends there was an earlier thread. Readers notice." });
    F.push({ s: A.caps.length ? "warn" : "pass", l: "ALL-CAPS words", v: A.caps.length ? A.caps.slice(0, 10).join(", ") : "None", n: A.caps.length ? "Capitals read as shouting. Acronyms such as CEO are left out." : "" });
    F.push({ s: A.ex > 1 ? "warn" : "pass", l: "Exclamation marks", v: String(A.ex), n: A.ex > 1 ? "Cold emails rarely need more than one." : "" });
    F.push({ s: A.urls.length > 1 ? "info" : "pass", l: "Links", v: String(A.urls.length), n: A.urls.length > 1 ? "Most cold emails need one link or none." : "" });
    if (A.shorts.length) F.push({ s: "warn", l: "Link shorteners", v: A.shorts.join(", "), n: "Shorteners hide where a link goes, and spam uses them often. Use the full link." });
    F.push({ s: A.tags.length ? "fail" : "pass", l: "Unfilled merge tags", v: A.tags.length ? A.tags.join(", ") : "None", n: A.tags.length ? "Fill these before you send, or the reader sees them as typed." : "" });
    if (A.words >= 20) F.push({ s: A.opt ? "pass" : "info", l: "Opt-out line", v: A.opt ? "Found" : "Not found", n: A.opt ? "" : "Commercial email to US recipients needs a way to opt out and a postal address under CAN-SPAM." });
    F.push({ s: "info", l: "Body length", v: A.words + (A.words === 1 ? " word" : " words"), n: "" });
    F.push({ s: "info", l: "Reading grade", v: A.grade ? String(A.grade.g) : "Not enough text", n: A.grade ? "Flesch-Kincaid grade, computed from this text. It is not a spam score." + (A.grade.short ? " Short text makes it unstable." : "") : "Needs at least one full sentence." });
    return F;
  }

  /* ---------- painting ---------- */
  function paint(el, text, rs, next) {
    var html = "", at = 0, seen = {}, idx = 0;
    if (!checked) rs = [];
    rs.forEach(function (r) {
      html += e(text.slice(at, r.a));
      var seg = text.slice(r.a, r.z);
      if (r.k === "url") { html += e(seg); at = r.z; return; }
      var key = r.k + ":" + seg.toLowerCase();
      seen[key] = (seen[key] || 0) + 1; key += "#" + seen[key]; next[key] = 1;
      var cls = r.k === "caps" ? "is-caps" : r.k === "p" ? "" : "is-bad";
      if (((prevKeys && !prevKeys[key]) || scanning) && !B.reduced()) cls += " is-new";
      html += "<mark" + (r.k === "p" ? ' data-c="' + r.c + '"' : "") + (cls.trim() ? ' class="' + cls.trim() + '"' : "") + (scanning ? ' style="animation-delay:' + Math.min(900, 120 + idx++ * 70) + 'ms"' : "") + ">" + e(seg) + "</mark>";
      at = r.z;
    });
    html += e(text.slice(at));
    if (!text || /\n$/.test(text)) html += "​";
    el.innerHTML = html;
  }
  function grow(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }
  var ST = { pass: "Clean", warn: "Review", fail: "Fix first", info: "Waiting" }, FL = { pass: "Pass", warn: "Warning", fail: "Fix", info: "Info" };
  function overall(A, F) {
    if (A.empty) return "info";
    if (F.some(function (f) { return f.s === "fail"; })) return "fail";
    return A.n || F.some(function (f) { return f.s === "warn"; }) ? "warn" : "pass";
  }
  function render() {
    rafId = 0;
    var s = sub.value, b = body.value, A = analyze(s, b), F = facts(A), next = {};
    cur = A;
    paint(subB, s, A.rs, next); paint(bodyB, b, A.rb, next);
    prevKeys = next;
    $("sw-res").hidden = !checked;
    var st = overall(A, F);
    $("sw-st").innerHTML = B.badge(st, ST[st]);
    $("sw-big-h").textContent = A.empty ? "Paste an email to check it" : A.n ? A.n + (A.n === 1 ? " spam trigger word" : " spam trigger words") : "No spam trigger words";
    var p = [];
    if (A.empty) p.push("Words and phrases from public spam-word lists light up as you type.");
    else {
      if (A.nS) p.push(A.nS + " in the subject.");
      if (base && base.n !== A.n) p.push((base.n > A.n ? "Down from " : "Up from ") + base.n + " " + base.why + ".");
      if (A.n) p.push("Click a word to find it in your email.");
      else p.push("Wording is only one part of inbox placement.");
    }
    $("sw-big-p").textContent = p.join(" ");
    var hit = A.cats.filter(function (c) { return c.n; }), cats = $("sw-cats");
    cats.hidden = !hit.length;
    cats.innerHTML = hit.map(function (c) {
      return '<div class="t-cat"><h3>' + e(c.label) + " (" + c.n + ") " + B.tip(c.sug, c.label) + '</h3><div class="t-words">' +
        c.phr.map(function (w) { return '<button type="button" class="t-word" data-phr="' + e(w.toLowerCase()) + '" aria-label="Find ' + e(w) + ' in your email">' + e(w) + "</button>"; }).join("") + "</div></div>";
    }).join("");
    $("sw-facts").innerHTML = A.empty ? "" : F.map(function (f) {
      return '<div class="t-trow"><div class="t-tsum">' + B.badge(f.s, FL[f.s]) + '<span><span class="t-tname">' + e(f.l) + '</span><span class="t-tline">' + e(f.v) + (f.n ? ". " + f.n : "") + "</span></span><span></span></div></div>";
    }).join("");
    $("sw-facts").hidden = A.empty;
    $("sw-foot").innerHTML = "<span><span><b>" + A.words + "</b> " + (A.words === 1 ? "word" : "words") + "</span><span><b>" + A.urls.length + "</b> " + (A.urls.length === 1 ? "link" : "links") + "</span>" + (A.grade ? "<span>Reading grade <b>" + A.grade.g + "</b></span>" : "") + "</span><span>Subject <b>" + A.sl + "</b> characters</span>";
    cta(A);
    ["copy", "share", "download"].forEach(function (k) { var x = d.querySelector('#sw-res [data-act="' + k + '"]'); if (x) x.disabled = A.empty; });
    $("sw-test").href = "/tools/subject-line-tester/" + (A.s.trim() ? "?s=" + encodeURIComponent(A.s.trim()) : "");
    clearTimeout(liveT);
    liveT = setTimeout(function () {
      var msg = A.empty ? "" : A.n + (A.n === 1 ? " spam trigger word" : " spam trigger words") + (A.tags.length ? ". " + A.tags.length + " unfilled merge tag" + (A.tags.length === 1 ? "" : "s") : "") + ".";
      if (msg && msg !== lastLive) { live.textContent = msg; lastLive = msg; }
    }, 1200);
  }
  function cta(A) {
    var t;
    if (A.empty) t = "We write and send cold email for B2B teams, from the first draft to warmed inboxes.";
    else if (A.tags.length) t = "Sending sequences with merge fields? We set up, test and send outbound for B2B teams, so nothing goes out half-filled.";
    else if (A.n >= 4) t = "Rewriting a lot of these? We write and send cold email for B2B teams, from copy to warmed inboxes.";
    else if (A.n) t = "Want a second pair of eyes on your cold email? We write and send outbound for B2B teams.";
    else t = "No trigger words. The other half is sending: we set up domains, inboxes and warmup for B2B outreach.";
    $("sw-cta-t").textContent = t;
  }
  function schedule() { if (!rafId) rafId = (w.requestAnimationFrame || setTimeout)(render); }

  /* ---------- drafts ---------- */
  function snapshot(force) {
    clearTimeout(saveT);
    var s = sub.value, b = body.value, sig = s + "\u0000" + b;
    if (!s.trim() && !b.trim()) return;
    if (!force && sig === lastSaved) return;
    lastSaved = sig;
    H.add({ k: draft, t: Date.now(), s: s.slice(0, 200), b: b.slice(0, 8000), n: cur ? cur.n : 0 });
    paintRecent();
  }
  function paintRecent() {
    var el = $("sw-recent"), rec = H.recent(5);
    if (!rec.length) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    el.innerHTML = "<span>Recent drafts:</span>" + rec.map(function (x) {
      var name = (x.s || "").trim() || (x.b || "").trim().split(/\n/)[0] || "Untitled draft";
      if (name.length > 32) name = name.slice(0, 30) + "…";
      return '<button type="button" class="t-lnk" data-restore="' + e(x.k) + '" title="' + (x.n || 0) + " trigger words, saved " + e(B.ago(x.t)) + '">' + e(name) + "</button>";
    }).join("") + '<button type="button" class="t-lnk" data-act="clear">Clear</button>';
  }
  function load(s, b, why, id) {
    sub.value = String(s || "").replace(/\s*\n\s*/g, " "); body.value = String(b || "");
    draft = id || newId(); prevKeys = null; cycle = {};
    grow(sub); grow(body); render();
    base = why && cur && !cur.empty ? { n: cur.n, why: why } : null;
    render();
    lastSaved = id ? sub.value + "\u0000" + body.value : "";
  }
  function report() {
    var A = cur || analyze(sub.value, body.value), F = facts(A), out = ["Spam word check", ""];
    if (A.s.trim()) out.push("Subject: " + A.s.trim());
    out.push("Spam trigger words: " + A.n + (A.nS ? " (" + A.nS + " in the subject)" : ""));
    A.cats.filter(function (c) { return c.n; }).forEach(function (c) { out.push("- " + c.label + ": " + c.phr.join(", "), "  " + c.sug); });
    out.push("", "Measured from the text:");
    F.forEach(function (f) { out.push("- " + f.l + ": " + f.v + (f.n ? ". " + f.n.replace(/<[^>]+>/g, "") : "")); });
    out.push("", "This check lists phrases and counts. It does not produce a spam score or predict inbox placement.", "Checked with the free Be Leaded spam word checker: " + PAGE);
    return out.join("\n");
  }
  function enc(o) { try { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); } catch (x) { return ""; } }
  function dec(s) { try { var o = JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, "+").replace(/_/g, "/"))))); return o && typeof o === "object" ? o : null; } catch (x) { return null; } }

  /* ---------- finding words in the editor ---------- */
  function occurrences(test) {
    var out = [];
    [[sub, cur.rs, subB], [body, cur.rb, bodyB]].forEach(function (f) {
      var marks = f[2].querySelectorAll("mark"), mi = 0;
      f[1].forEach(function (r) {
        if (r.k === "url") return;
        var m = marks[mi++];
        if (test(r)) out.push({ ta: f[0], a: r.a, z: r.z, mark: m });
      });
    });
    return out;
  }
  function jump(o) {
    if (!o) return;
    o.ta.focus({ preventScroll: true });
    try { o.ta.setSelectionRange(o.a, o.z); } catch (x) {}
    if (o.mark && o.mark.scrollIntoView) o.mark.scrollIntoView({ block: "center", behavior: B.reduced() ? "auto" : "smooth" });
  }

  /* ---------- events ---------- */
  function onInput(ev) {
    if (ev.target === sub && /\n/.test(sub.value)) { var p = sub.selectionStart; sub.value = sub.value.replace(/\s*\n\s*/g, " "); try { sub.setSelectionRange(p, p); } catch (x) {} }
    grow(ev.target); schedule();
    clearTimeout(saveT); saveT = setTimeout(function () { snapshot(false); }, 2500);
  }
  sub.addEventListener("input", onInput);
  body.addEventListener("input", onInput);
  sub.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); body.focus(); } });
  body.addEventListener("paste", function () { setTimeout(function () { if (body.value.length > 40) { render(); base = { n: cur.n, why: "since you pasted it" }; render(); } }, 0); });
  w.addEventListener("resize", function () { grow(sub); grow(body); });
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-act],[data-restore],[data-phr]");
    if (!t || !($("sw").contains(t) || $("sw-res").contains(t))) return;
    if (t.hasAttribute("data-restore")) {
      var x = H.all().filter(function (y) { return y.k === t.getAttribute("data-restore"); })[0];
      if (x) { load(x.s, x.b, "since you opened this draft", x.k); runCheck(); }
      return;
    }
    if (t.hasAttribute("data-phr")) {
      var ph = t.getAttribute("data-phr"), list = occurrences(function (r) { return r.k === "p" && r.t.toLowerCase() === ph; });
      cycle[ph] = ((cycle[ph] == null ? -1 : cycle[ph]) + 1) % Math.max(1, list.length);
      jump(list[cycle[ph]]);
      return;
    }
    var a = t.getAttribute("data-act");
    if (a === "check") { runCheck(); return; }
    if (a === "example") { load(EXAMPLE.s, EXAMPLE.b, "since the example loaded"); runCheck(); B.track("tool_use", { tool_name: SLUG, action: "example" }); }
    else if (a === "new") { snapshot(false); checked = false; load("", ""); sub.focus(); }
    else if (a === "clear") { H.clear(); paintRecent(); B.toast("Drafts cleared from this browser"); }
    else if (a === "copy" && cur && !cur.empty) { B.copy(report()).then(function (ok) { B.toast(ok ? "Report copied" : "Copy failed"); }); snapshot(true); }
    else if (a === "download" && cur && !cur.empty) { B.download("spam-word-check.txt", report()); snapshot(true); }
    else if (a === "share" && cur && !cur.empty) {
      B.copy(PAGE + "#d=" + enc({ s: sub.value, b: body.value })).then(function (ok) { B.toast(ok ? "Share link copied. It contains your text." : "Copy failed"); });
      snapshot(true); B.track("tool_use", { tool_name: SLUG, action: "share" });
    }
  });

  function countUp(el, n) {
    if (B.reduced() || !n) return;
    var t0 = performance.now(), txt = el.textContent;
    (function f(t) { var k = Math.min(1, (t - t0) / 650); el.textContent = txt.replace(/^\d+/, String(Math.round(n * k))); if (k < 1) requestAnimationFrame(f); })(t0);
  }
  function runCheck() {
    if (!sub.value.trim() && !body.value.trim()) { B.toast("Paste an email first"); body.focus(); return; }
    var box = $("sw-app"), first = !checked;
    checked = true; scanning = true; prevKeys = null;
    box.style.setProperty("--h", box.offsetHeight + "px");
    box.classList.remove("is-scan"); void box.offsetWidth; if (!B.reduced()) box.classList.add("is-scan");
    render();
    scanning = false;
    var res = $("sw-res");
    res.hidden = true;
    setTimeout(function () {
      res.hidden = false; res.classList.remove("t-in"); void res.offsetWidth; res.classList.add("t-in");
      if (cur) countUp($("sw-big-h"), cur.n);
      var top = res.getBoundingClientRect().top;
      if (first || top > w.innerHeight * 0.8) res.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" });
      box.classList.remove("is-scan");
    }, B.reduced() ? 0 : 1100);
    snapshot(true);
    B.track("tool_check", { tool_name: SLUG, action: "check" });
  }

  /* ---------- start ---------- */
  paintRecent();
  var hash = String(w.location.hash || ""), shared = hash.indexOf("#d=") === 0 ? dec(hash.slice(3)) : null;
  if (shared) { load(typeof shared.s === "string" ? shared.s.slice(0, 300) : "", typeof shared.b === "string" ? shared.b.slice(0, 20000) : "", "since you opened the link"); runCheck(); }
  else { grow(sub); grow(body); render(); }
})(window, document);
