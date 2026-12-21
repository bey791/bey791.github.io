/* Subject line tester: type a subject, press Test, watch it land in Gmail, Outlook and iPhone inboxes, then read the checks. */
(function (w, d) {
  "use strict";
  var B = w.BLT, L = w.SpamPhrases, $ = function (id) { return d.getElementById(id); };
  var form = $("sl-form"), subIn = $("sl-subject"), preIn = $("sl-pre"), fromIn = $("sl-from"), out = $("sl-out"), err = $("sl-err"), live = $("sl-live"), recentEl = $("sl-recent");
  if (!B || !L || !form) return;
  var SLUG = "subject-line-tester", PAGE = "https://www.beleaded.com/tools/" + SLUG + "/", H = B.hist("subject"), e = B.esc, cur = null;
  var ACRO = "CEO CFO CTO COO CMO VP HR IT AI API CRM ERP SAAS B2B B2C USA US UK EU ROI KPI SEO PPC SMS PDF FAQ OK PS FYI Q1 Q2 Q3 Q4 SDR BDR GTM".split(" ");
  function cps(s) { return Array.from(String(s || "")); }
  function caps(t) { return (String(t).match(/\b[A-Za-z]{2,}\b/g) || []).filter(function (x) { return x === x.toUpperCase() && ACRO.indexOf(x) < 0; }); }
  function tags(t) { return String(t).match(/\{\{\s*[^}]+\}\}|\{[A-Za-z][A-Za-z0-9_.]*\}|\[[A-Z][A-Za-z]+(?:\s+[A-Za-z]+)+\]|%[A-Za-z][A-Za-z0-9_]*%/g) || []; }
  function emoji(t) { try { return (String(t).match(/\p{Extended_Pictographic}/gu) || []).length; } catch (x) { return 0; } }
  function analyze(sub, pre) {
    var hits = L.find(sub), bangs = (sub.match(/!/g) || []).length, qs = (sub.match(/\?/g) || []).length, cw = caps(sub), tg = tags(sub + " " + pre), n = cps(sub).length;
    return [
      { l: "Length", s: n > 60 ? "warn" : n ? "pass" : "warn", v: n + " characters", n: n > 60 ? "About 60 characters fit a laptop inbox. The end gets cut off." : "Fits a laptop inbox. Phones show about 35 to 40." },
      { l: "Spam-list phrases", s: hits.length ? "warn" : "pass", v: hits.length ? hits.map(function (h) { return h.text; }).join(", ") : "None", n: hits.length ? "These sit on public spam-word lists. Say the same thing in plainer words." : "" },
      { l: "ALL-CAPS words", s: cw.length ? "warn" : "pass", v: cw.length ? cw.join(", ") : "None", n: cw.length ? "Capitals read as shouting." : "" },
      { l: "Punctuation", s: bangs > 1 || qs > 1 ? "warn" : "pass", v: bangs + " exclamation, " + qs + " question", n: bangs > 1 || qs > 1 ? "One mark at most." : "" },
      { l: "Emoji", s: emoji(sub) ? "warn" : "pass", v: String(emoji(sub)), n: emoji(sub) ? "Emoji in a cold email subject look like marketing." : "" },
      { l: "Unfilled merge tags", s: tg.length ? "fail" : "pass", v: tg.length ? tg.join(", ") : "None", n: tg.length ? "Fill these before you send, or the reader sees them as typed." : "" },
      { l: "Fake reply", s: /^\s*(re|fwd|fw)\s*:/i.test(sub) ? "warn" : "pass", v: /^\s*(re|fwd|fw)\s*:/i.test(sub) ? "Starts with RE: or FW:" : "No", n: /^\s*(re|fwd|fw)\s*:/i.test(sub) ? "That pretends there was an earlier thread. Readers notice." : "" },
      { l: "Number or detail", s: /\d/.test(sub) || tg.length ? "pass" : "info", v: /\d/.test(sub) ? "Has a number" : "No number", n: /\d/.test(sub) ? "" : "A number or a specific detail makes a subject concrete." }
    ];
  }
  var LBL = { pass: "Pass", warn: "Review", fail: "Fix", info: "Tip" };
  function row(from, sub, pre, cls) {
    return '<div class="t-mrow ' + cls + '"><b class="t-mf">' + e(from) + '</b><span class="t-ms"><b>' + e(sub || "(no subject)") + "</b>" + (pre ? '<span class="t-mp"> - ' + e(pre) + "</span>" : "") + "</span></div>";
  }
  function stack(from, sub, pre, cls) {
    return '<div class="t-mrow t-m3 ' + cls + '"><b class="t-mf">' + e(from) + '</b><b class="t-ms1">' + e(sub || "(no subject)") + '</b><span class="t-mp2">' + e(pre || "Preview text shows here.") + "</span></div>";
  }
  var PH = [["Ana from Notion", "Your weekly summary", "Here is what changed in your workspace this week"], ["Stripe", "Payout sent", "Your payout of the week is on its way to your bank"], ["Jordan Ellis", "Lunch Thursday?", "Are you free around noon? The new place on 5th"]];
  function devices(from, sub, pre) {
    var ph = function (fn) { return PH.map(function (p) { return fn(p[0], p[1], p[2], "is-ph"); }).join(""); };
    return '<div class="t-devs">' +
      '<div class="t-dev t-dev-wide"><p class="t-dev-h">Gmail on a laptop</p><div class="t-inbox">' + row(from, sub, pre, "is-new") + ph(row) + "</div></div>" +
      '<div class="t-dev"><p class="t-dev-h">Outlook on a laptop</p><div class="t-inbox">' + stack(from, sub, pre, "is-new") + ph(stack) + "</div></div>" +
      '<div class="t-dev t-dev-phone"><p class="t-dev-h">iPhone Mail</p><div class="t-inbox">' + stack(from, sub, pre, "is-new") + ph(stack) + "</div></div></div>";
  }
  function paintRecent() {
    var rec = H.recent(5);
    if (!rec.length) { recentEl.hidden = true; recentEl.innerHTML = ""; return; }
    recentEl.hidden = false;
    recentEl.innerHTML = "<span>Recent:</span>" + rec.map(function (x) { return '<button type="button" class="t-lnk" data-restore="' + e(x.k) + '">' + e(x.s.slice(0, 34)) + "</button>"; }).join("") + '<button type="button" class="t-lnk" data-act="clear">Clear</button>';
  }
  function report(c) {
    var R = ["Subject line test", "Subject: " + c.sub, c.pre ? "Preview text: " + c.pre : "", ""].filter(function (x, i) { return x || i === 3; });
    c.checks.forEach(function (k) { R.push(k.l + ": " + LBL[k.s] + ". " + k.v + (k.n ? ". " + k.n : "")); });
    R.push("", "Tested with the free Be Leaded subject line tester: " + PAGE);
    return R.join("\n");
  }
  function test(auto) {
    var sub = subIn.value.trim(), pre = preIn.value.trim(), from = fromIn.value.trim() || "Your name";
    if (!sub) { err.textContent = "Type a subject line first."; err.hidden = false; subIn.focus(); return; }
    err.hidden = true;
    var checks = analyze(sub, pre), bad = checks.filter(function (c) { return c.s === "warn" || c.s === "fail"; }).length;
    cur = { sub: sub, pre: pre, from: from, checks: checks };
    out.innerHTML = '<div class="t-res t-in">' + devices(from, sub, pre) +
      '<div class="t-res-h"><div><h2 tabindex="-1">' + e(sub) + '</h2><p class="t-res-sub">' + (bad ? bad + (bad === 1 ? " thing" : " things") + " to review." : "Every check passes.") + " " + cps(sub).length + " characters.</p></div>" +
      '<div class="t-tb-row"><button type="button" class="t-tb" data-act="share">' + B.icon("link") + 'Share</button><button type="button" class="t-tb" data-act="copy">' + B.icon("copy") + 'Copy report</button><button type="button" class="t-tb" data-act="download">' + B.icon("down") + "Download</button></div></div>" +
      '<div class="t-table">' + checks.map(function (c) { return '<div class="t-trow"><div class="t-tsum">' + B.badge(c.s, LBL[c.s]) + '<span><span class="t-tname">' + e(c.l) + '</span><span class="t-tline">' + e(c.v) + (c.n ? ". " + e(c.n) : "") + "</span></span><span></span></div></div>"; }).join("") + "</div>" +
      B.resultCta(SLUG, bad ? "This subject has " + bad + (bad === 1 ? " item" : " items") + " to review. Book a spam-trigger rewrite review of these results." : "Every check on this subject passes. Book a spam-trigger rewrite review of these results if you want the line and the body read together.") +
      '<p class="t-privacy">Inbox views are close approximations. Screen width, zoom and settings change where text gets cut. The test runs in this browser and nothing is sent to Be Leaded.</p></div>';
    if (!auto) { var res = out.firstChild, top = res.getBoundingClientRect().top; if (top > w.innerHeight * 0.55 || top < 0) res.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" }); }
    B.setParams({ s: sub, p: pre || null, f: fromIn.value.trim() || null });
    H.add({ k: sub.toLowerCase(), t: Date.now(), s: sub, p: pre, f: fromIn.value.trim() });
    paintRecent();
    live.textContent = (bad ? bad + " things to review." : "Every check passes.");
    B.ran(SLUG, { outcome: bad ? "review" : "pass" });
  }
  form.addEventListener("submit", function (ev) { ev.preventDefault(); test(); });
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-act],[data-restore],[data-try]");
    if (!t || !(form.contains(t) || out.contains(t))) return;
    if (t.hasAttribute("data-try")) { subIn.value = t.getAttribute("data-try"); preIn.value = t.getAttribute("data-pre") || ""; test(); return; }
    if (t.hasAttribute("data-restore")) { var x = H.all().filter(function (y) { return y.k === t.getAttribute("data-restore"); })[0]; if (x) { subIn.value = x.s; preIn.value = x.p || ""; fromIn.value = x.f || ""; test(); } return; }
    var a = t.getAttribute("data-act");
    if (a === "clear") { H.clear(); paintRecent(); B.toast("History cleared"); }
    else if (a === "share" && cur) B.copy(PAGE + "?s=" + encodeURIComponent(cur.sub) + (cur.pre ? "&p=" + encodeURIComponent(cur.pre) : "")).then(function (ok) { B.toast(ok ? "Share link copied" : "Copy failed"); });
    else if (a === "copy" && cur) B.copy(report(cur)).then(function (ok) { B.toast(ok ? "Report copied" : "Copy failed"); });
    else if (a === "download" && cur) B.download("subject-line-test.txt", report(cur));
  });
  paintRecent();
  var q = B.params();
  if (q.get("s")) { subIn.value = q.get("s").slice(0, 300); preIn.value = (q.get("p") || "").slice(0, 300); fromIn.value = (q.get("f") || "").slice(0, 80); if (preIn.value || fromIn.value) { var o = $("sl-more"); if (o) o.open = true; } test(true); }
})(window, document);
