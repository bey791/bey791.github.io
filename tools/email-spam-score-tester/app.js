/* Be Leaded email deliverability grader.
   Needs tools-core.js (BLT). Uses tools-journey.js (BLTJourney) for the envelope animation when it is on the page.

   API it talks to (tools-api.beleaded.com):
     POST /api/spam-test/session           -> { token, address, expiresAt, pollUrl }
     GET  /api/spam-test/result/<token>    -> { status: "waiting" } or the completed result
     GET  /api/spam-test/report/<id>       -> the completed result, for share links

   normalize() is the only place that reads the API's field names. Every block renders only when its data
   is present, so this page works with today's result (score, threshold, auth, rules) and fills in as the
   API adds blacklist, size and links. Options: window.BL_GRADER = { api, slug, autoStart, pollMs, transport }. */
(function (w, d) {
  "use strict";
  var B = w.BLT;
  if (!B) return;
  var CFG = { api: "https://tools-api.beleaded.com", slug: "email-spam-score-tester", autoStart: true, pollMs: 4000, transport: null };
  var k, user = w.BL_GRADER || {};
  for (k in user) if (Object.prototype.hasOwnProperty.call(user, k)) CFG[k] = user[k];

  var e = B.esc, ico = B.icon;
  function $(id) { return d.getElementById(id); }
  var startEl = $("gr-start"), out = $("gr-out"), live = $("gr-live");
  if (!startEl || !out) return;

  var KEY = "blt:grader:session", GMAIL_CLIP = 102 * 1024;
  var session = null, pollT = 0, tickT = 0, expT = 0, busy = false, journey = null, model = null, blFilter = "all";
  var WORD = { pass: "Pass", warn: "Check", fail: "Fail", info: "Optional" };

  /* ---------------- transport ---------------- */
  function call(path, opt) {
    opt = opt || {};
    if (typeof CFG.transport === "function") return CFG.transport(path, opt);
    var ctl = w.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, opt.timeout || 20000);
    return fetch(CFG.api + path, { method: opt.method || "GET", headers: { Accept: "application/json" }, mode: "cors", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (x) {}
          if (!r.ok) { var er = new Error((j && (j.message || j.error)) || ("HTTP " + r.status)); er.status = r.status; throw er; }
          if (!j || typeof j !== "object") throw new Error("Empty reply from the test server.");
          return j;
        });
      })
      .then(function (j) { clearTimeout(timer); return j; }, function (x) {
        clearTimeout(timer);
        if (x && x.name === "AbortError") throw new Error("The test server took too long to answer.");
        if (x instanceof TypeError) throw new Error("Could not reach the test server. Check your connection.");
        throw x;
      });
  }
  function resolvePollUrl(pollUrl, token) {
    if (typeof pollUrl === "string" && /^\/(?!\/)/.test(pollUrl)) return pollUrl;
    return "/api/spam-test/result/" + encodeURIComponent(token);
  }
  function say(t) { if (live) live.textContent = t; }
  function stopTimers() { clearInterval(pollT); clearInterval(tickT); clearTimeout(expT); pollT = tickT = expT = 0; }
  function saved() {
    try {
      var s = JSON.parse(w.localStorage.getItem(KEY) || "null");
      if (s && s.token && s.address && new Date(s.expiresAt).getTime() - Date.now() > 60000) return s;
    } catch (x) {}
    return null;
  }
  function keep(s) { try { if (s) w.localStorage.setItem(KEY, JSON.stringify(s)); else w.localStorage.removeItem(KEY); } catch (x) {} }

  /* ---------------- normalize: API result -> view model ---------------- */
  function tone(v, soft) {
    var s = String(v == null ? "" : v).toLowerCase();
    if (!s) return "";
    if (/\b(pass|ok|valid|clean|aligned|present|found)\b/.test(s)) return "pass";
    if (/\b(softfail|neutral|temperror|warn|partial|monitor)\b/.test(s)) return "warn";
    if (/\b(fail|invalid|none|missing|error|permerror|reject|listed|absent)\b/.test(s)) return soft ? "info" : "fail";
    return "info";
  }
  function authItem(v, detail, fix, soft) {
    if (v == null || v === "") {
      if (!detail || typeof detail !== "object") return null;
      v = detail;
    }
    var o = typeof v === "object" ? Object.assign({}, v) : { status: v };
    if (detail && typeof detail === "object") {
      if (o.record == null && detail.record) o.record = detail.record;
      if (o.policy == null && detail.policy) o.policy = detail.policy;
      if (o.aligned == null && detail.aligned != null) o.aligned = detail.aligned;
      if (o.selector == null && detail.selector) o.selector = detail.selector;
      if (o.domain == null && detail.domain) o.domain = detail.domain;
      if (o.status == null && detail.status != null) o.status = detail.status;
    }
    var raw = o.status != null ? o.status : (o.result != null ? o.result : (typeof o.present === "boolean" ? (o.present ? "pass" : "none") : ""));
    return {
      s: tone(raw, soft) || "info", raw: String(raw == null ? "" : raw), detail: o.detail || o.message || "", record: o.record || "",
      policy: String(o.policy || "").toLowerCase(), aligned: o.aligned, selector: o.selector || "", domain: o.domain || "", mode: o.mode || "", fix: o.fix || fix || null
    };
  }
  function domainOf(from) { var m = /@([a-z0-9.-]+\.[a-z]{2,})/i.exec(String(from || "")); return m ? m[1].toLowerCase() : ""; }
  function num(v) { var n = Number(v); return isFinite(n) ? n : null; }
  function normalize(raw) {
    raw = raw || {};
    var a = raw.auth || {}, m = { id: raw.reportId || raw.id || raw.token || "", raw: raw };
    m.from = raw.from || ""; m.subject = raw.subject || "";
    m.domain = raw.fromDomain || (a && a.fromDomain) || raw.domain || domainOf(raw.from);
    m.ip = raw.sendingIp || raw.ip || (a && a.sendingIp) || (raw.dnsbl && raw.dnsbl.checkedIp) || (raw.blacklist && raw.blacklist.ip) || "";
    m.at = raw.receivedAt || raw.createdAt || raw.completedAt || raw.checkedAt || "";
    var fixMap = {};
    if (Array.isArray(raw.dnsFixes)) {
      raw.dnsFixes.forEach(function (f) {
        if (!f || !f.check) return;
        var ck = String(f.check).toLowerCase().replace(/^mta_sts$/, "mtaSts");
        if (!fixMap[ck]) fixMap[ck] = { title: "Add this " + (f.type || "TXT") + " record", type: f.type || "TXT", host: f.host || "@", value: f.value || "", note: f.reason || "" };
      });
    }
    m.auth = {
      spf: authItem(a.spf, a.spfDetail, fixMap.spf),
      dkim: authItem(a.dkim, a.dkimDetail, fixMap.dkim),
      dmarc: authItem(a.dmarc, a.dmarcDetail, fixMap.dmarc),
      bimi: authItem(a.bimi, null, fixMap.bimi, true),
      mtaSts: authItem(a.mtaSts != null ? a.mtaSts : a.mta_sts, null, fixMap.mtaSts, true)
    };
    if (m.auth.dmarc && m.auth.dmarc.s === "pass" && m.auth.dmarc.policy === "none") m.auth.dmarc.s = "warn";
    var sp = raw.spam || {};
    var hasReadiness = raw.readiness != null || raw.inboxScore != null || (raw.grade && typeof raw.grade === "object");
    var isComposite = !!(raw.spam || raw.spamScore != null || raw.subScores || typeof raw.grade === "string");
    var sc = num(sp.score != null ? sp.score : (raw.spamScore != null ? raw.spamScore : (hasReadiness || !isComposite ? raw.score : null)));
    var th = num(sp.threshold != null ? sp.threshold : raw.threshold);
    var rules = sp.rules || raw.rules;
    m.spam = sc == null ? null : { score: sc, threshold: th == null ? 5 : th, busy: !!sp.busy, rules: Array.isArray(rules) ? rules.slice() : [] };
    if (m.spam) {
      m.spam.rules.sort(function (x, y) { return Number(y.points) - Number(x.points); });
      m.spam.s = m.spam.score >= m.spam.threshold ? "fail" : m.spam.score >= m.spam.threshold * 0.6 ? "warn" : "pass";
    }
    var bl = raw.blacklist;
    if (bl && Array.isArray(bl.lists)) {
      m.bl = {
        ip: bl.ip || m.ip, domain: (bl.checkedDomains && bl.checkedDomains[0]) || bl.target || m.domain, lists: bl.lists,
        total: bl.totalChecked != null ? bl.totalChecked : bl.lists.length,
        listed: bl.listedCount != null ? bl.listedCount : bl.lists.filter(function (r) { return String(r.status).toLowerCase() === "listed"; }).length,
        timeout: bl.timeoutCount || 0, listedOnly: false
      };
    } else if (raw.dnsbl && typeof raw.dnsbl === "object") {
      var db = raw.dnsbl;
      var dbLists = Array.isArray(db.listed) ? db.listed.map(function (r) {
        return { name: r.name || r.zone || "", zone: r.zone || "", status: "listed", reason: [r.category, r.returnCode].filter(Boolean).join(" · ") };
      }) : [];
      m.bl = {
        ip: db.checkedIp || m.ip, domain: (db.checkedDomains && db.checkedDomains[0]) || m.domain, lists: dbLists,
        total: db.totalChecked != null ? db.totalChecked : dbLists.length,
        listed: db.listedCount != null ? db.listedCount : dbLists.length,
        timeout: db.timeoutCount || 0, listedOnly: true
      };
    } else m.bl = null;
    if (m.bl) m.bl.s = m.bl.listed > 0 ? "fail" : "pass";
    var sz = raw.size || raw.htmlCheck || raw.html || {}, bytes = num(sz.htmlBytes != null ? sz.htmlBytes : raw.htmlBytes);
    m.size = bytes == null ? null : { bytes: bytes, limit: num(sz.limitBytes != null ? sz.limitBytes : sz.gmailLimitBytes) || GMAIL_CLIP };
    if (m.size) m.size.s = m.size.bytes > m.size.limit ? "fail" : m.size.bytes > m.size.limit * 0.8 ? "warn" : "pass";
    var lk = raw.links;
    if (lk && Array.isArray(lk.items)) {
      var items = lk.items.map(function (x) {
        var u = x.utm || {}, code = num(x.status), okay = x.ok != null ? !!x.ok : (code != null && code >= 200 && code < 400);
        var miss = Array.isArray(u.missing) ? u.missing : [], bad = Array.isArray(u.malformed) ? u.malformed : [];
        return { url: x.url || "", code: code, ok: okay, to: x.redirectTo || "", noUtm: u.present === false, miss: miss, bad: bad, note: x.note || "",
          s: !okay ? "fail" : (u.present === false || miss.length || bad.length) ? "warn" : "pass" };
      });
      m.links = { items: items, total: lk.total != null ? lk.total : items.length,
        broken: lk.broken != null ? lk.broken : items.filter(function (x) { return !x.ok; }).length,
        noUtm: lk.missingUtm != null ? lk.missingUtm : items.filter(function (x) { return x.ok && x.s === "warn"; }).length,
        ratio: lk.linkTextRatio != null ? lk.linkTextRatio : null };
      m.links.s = m.links.broken > 0 ? "fail" : m.links.noUtm > 0 ? "warn" : "pass";
    } else if (lk && Array.isArray(lk.checked) && lk.checked.length) {
      var utmByUrl = {};
      if (Array.isArray(lk.utmIssues)) {
        lk.utmIssues.forEach(function (u) {
          if (!u || !u.url) return;
          if (!utmByUrl[u.url]) utmByUrl[u.url] = { noUtm: false, miss: [], bad: [], notes: [] };
          var b = utmByUrl[u.url];
          if (u.issue === "utm_missing") b.noUtm = true;
          else if (u.issue === "utm_incomplete" && u.param) b.miss = b.miss.concat(String(u.param).split(",").map(function (p) { return p.trim(); }).filter(Boolean));
          else if (u.param) b.bad.push(String(u.param));
          if (u.detail) b.notes.push(String(u.detail));
        });
      }
      var cItems = lk.checked.map(function (x) {
        var code = num(x.status), okay = x.ok != null ? !!x.ok : (code != null && code >= 200 && code < 400);
        var ui = utmByUrl[x.url] || { noUtm: false, miss: [], bad: [], notes: [] };
        var notes = (x.error ? [String(x.error)] : []).concat(ui.notes);
        return { url: x.url || "", code: code, ok: okay, to: "", noUtm: ui.noUtm, miss: ui.miss, bad: ui.bad, note: notes.join(" "),
          s: !okay ? "fail" : (ui.noUtm || ui.miss.length || ui.bad.length) ? "warn" : "pass" };
      });
      m.links = { items: cItems, total: lk.checkedCount != null ? lk.checkedCount : cItems.length,
        broken: lk.brokenCount != null ? lk.brokenCount : cItems.filter(function (x) { return !x.ok; }).length,
        noUtm: cItems.filter(function (x) { return x.ok && x.s === "warn"; }).length,
        ratio: null };
      m.links.s = m.links.broken > 0 ? "fail" : m.links.noUtm > 0 ? "warn" : "pass";
    } else m.links = null;
    var core = ["spf", "dkim", "dmarc"].map(function (n) { return m.auth[n]; }).filter(Boolean);
    m.authS = !core.length ? "" : core.some(function (x) { return x.s === "fail"; }) ? "fail" : core.some(function (x) { return x.s === "warn"; }) ? "warn" : "pass";
    m.issues = issues(m);
    var ready = num(raw.readiness != null ? raw.readiness : (raw.inboxScore != null ? raw.inboxScore : (raw.grade && typeof raw.grade === "object" && raw.grade.score != null ? raw.grade.score : (isComposite ? raw.score : null))));
    m.ready = ready == null ? fallbackScore(m) : Math.max(0, Math.min(100, Math.round(ready)));
    var g = typeof raw.grade === "string" ? raw.grade : (raw.grade && raw.grade.letter);
    m.grade = /^(A\+|[A-F])$/i.test(g || "") ? g.toUpperCase() : letter(m.ready);
    m.gradeBase = m.grade.charAt(0);
    return m;
  }
  /* Used only until the API sends its own readiness (0 to 100) and grade. Keep the server as the single source. */
  function fallbackScore(m) {
    var s = 100, A = m.auth;
    if (m.spam) s -= Math.min(40, Math.max(0, m.spam.score) / (m.spam.threshold || 5) * 40);
    if (A.spf && A.spf.s === "fail") s -= 12; else if (A.spf && A.spf.s === "warn") s -= 5;
    if (A.dkim && A.dkim.s === "fail") s -= 12; else if (A.dkim && A.dkim.s === "warn") s -= 5;
    if (A.dmarc && A.dmarc.s === "fail") s -= 10; else if (A.dmarc && A.dmarc.s === "warn") s -= 3;
    if (m.bl) s -= Math.min(24, m.bl.listed * 8);
    if (m.size && m.size.s === "fail") s -= 6;
    if (m.links) s -= Math.min(12, m.links.broken * 4);
    return Math.max(0, Math.min(100, Math.round(s)));
  }
  function letter(n) { return n >= 90 ? "A" : n >= 80 ? "B" : n >= 70 ? "C" : n >= 60 ? "D" : "F"; }
  /* Let long URLs wrap after / ? & = instead of in the middle of a word. */
  function soft(u) { return String(u || "").split(/([\/?&=])/).map(function (p, i) { return i % 2 ? e(p) + "<wbr>" : e(p); }).join(""); }
  function softRec(v) { return String(v || "").split(/([=:@;,.])/).map(function (p, i) { return i % 2 ? e(p) + "<wbr>" : e(p); }).join(""); }
  function listOf(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function kb(bytes) { var v = bytes / 1024; return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + " KB"; }

  function issues(m) {
    var L = [], A = m.auth;
    function add(wt, sec, row, s, title, why) { L.push({ w: wt, sec: sec, row: row, s: s, title: title, why: why }); }
    if (A.dkim && A.dkim.s === "fail") add(95, "auth", "dkim", "fail", "Fix your DKIM signature", "Inboxes can't confirm this email really came from you.");
    if (A.spf && A.spf.s === "fail") add(90, "auth", "spf", "fail", "Fix your SPF record", "The server that sent this isn't on your domain's allowed list.");
    if (A.dmarc && A.dmarc.s === "fail") add(85, "auth", "dmarc", "fail", "Add a DMARC record", "Gmail and Yahoo expect one from anyone sending in bulk.");
    if (m.bl && m.bl.listed) add(80, "bl", "", "fail", "Get off " + plural(m.bl.listed, "blacklist"), "Some mail servers reject or junk mail from a listed sender.");
    if (m.spam && m.spam.s === "fail") add(75, "spam", "", "fail", "Bring your spam score down", "It is over the limit where filters start flagging mail.");
    if (m.size && m.size.s === "fail") add(60, "size", "", "fail", "Shrink the email under 102 KB", "Gmail hides everything past that point behind a link.");
    if (m.links && m.links.broken) add(55, "links", "", "fail", "Repair " + plural(m.links.broken, "broken link"), "Broken links cost clicks and make filters suspicious.");
    if (A.spf && A.spf.s === "warn") add(45, "auth", "spf", "warn", "Tighten your SPF result", "A soft fail still counts against you with strict inboxes.");
    if (m.spam && m.spam.s === "warn") add(40, "spam", "", "warn", "Trim your spam score", "It is close to the limit. A few edits give you room.");
    if (A.dmarc && A.dmarc.s === "warn") add(35, "auth", "dmarc", "warn", "Move DMARC past monitor only", "p=none reports problems but does not stop anyone spoofing you.");
    if (m.size && m.size.s === "warn") add(30, "size", "", "warn", "Watch the email size", "You are close to the point where Gmail clips the message.");
    if (m.links && !m.links.broken && m.links.noUtm) add(20, "links", "", "warn", "Tag " + plural(m.links.noUtm, "link") + " with UTMs", "Clicks from untagged links won't show up by campaign.");
    return L.sort(function (x, y) { return y.w - x.w; });
  }
  function verdict(m) {
    var f = m.issues.filter(function (x) { return x.s === "fail"; }).length, n = m.issues.length;
    var gb = m.gradeBase || m.grade.charAt(0);
    if (gb === "A") return n ? "Ready to send. One thing to tidy." : "Ready to send. Nothing to fix.";
    if (gb === "B") return n === 0 ? "Good to send." : "Good to send. " + (n === 1 ? "One fix makes it stronger." : n + " fixes make it stronger.");
    if (gb === "C") return "Fix " + (n === 1 ? "one thing" : n + " things") + " before you send.";
    if (gb === "D") return "This will struggle to reach the inbox.";
    return f > 1 ? "Don't send this yet. " + f + " checks failed." : "Don't send this yet.";
  }

  /* ---------------- start box ---------------- */
  var STEPS = '<ol class="gr-steps"><li>Copy this address</li><li>Send your email to it</li><li>Get your grade here</li></ol>';
  function drawStart(state, msg) {
    var h = STEPS;
    if (state === "loading") {
      h += '<div class="gr-addr"><span class="gr-addr-v"><span class="gr-skel"></span></span><button type="button" class="t-btn" disabled>' + ico("copy") + "Copy address</button></div>" +
        '<p class="gr-wait"><span class="gr-pulse"></span><span>Creating your private test address.</span></p>';
    } else if (state === "error" || state === "expired") {
      h += '<div class="gr-addr"><span class="gr-addr-v">' + e(state === "expired" ? "This test address expired." : "We could not create a test address.") + '</span><button type="button" class="t-btn" data-gr="new">' + ico("again") + "Get a new address</button></div>" +
        '<p class="gr-wait" data-s="fail"><span class="gr-pulse"></span><span>' + e(msg || "Nothing was lost. Get a new address and send again.") + "</span></p>";
    } else {
      h += '<div class="gr-addr"><output class="gr-addr-v" id="gr-addr" tabindex="0" aria-label="Your test address">' + e(session.address).replace("@", "@<wbr>") + "</output>" +
        '<button type="button" class="t-btn" data-gr="copy">' + ico("copy") + "<span>Copy address</span></button></div>" +
        '<p class="gr-wait" id="gr-wait"><span class="gr-pulse"></span><span><b>Waiting for your email.</b> This page updates on its own.</span></p>' +
        '<p class="gr-meta"><a class="t-lnk" href="mailto:' + e(session.address) + '">Open my mail app</a>' +
        '<button type="button" class="t-lnk" data-gr="new">Get a new address</button><span id="gr-exp"></span>' +
        B.tip("Send the real email from the mailbox and tool you actually use, such as Gmail, Outlook, Instantly or MailerLite. A blank test tells you very little.", "what to send") + "</p>";
    }
    h += '<div class="gr-journey" id="gr-journey"></div>';
    startEl.innerHTML = h;
    mountJourney();
    if (state === "ready") tick();
  }
  function mountJourney() {
    var el = $("gr-journey");
    if (!el || !w.BLTJourney) { journey = null; return; }
    journey = w.BLTJourney.mount(el, {
      cap: "What happens to your email once you send it", from: "You", fromSub: "Sender", fromIcon: "at",
      gates: [{ k: "auth", label: "Auth", title: "Authentication: SPF, DKIM and DMARC" }, { k: "spam", label: "Filter", title: "Spam filter score" }, { k: "bl", label: "Lists", title: "Blacklists" }, { k: "size", label: "Size", title: "Gmail clipping" }, { k: "links", label: "Links", title: "Links and UTM tags" }],
      bins: [{ k: "inbox", label: "Inbox ready", tone: "pass", icon: "check" }, { k: "fix", label: "Needs fixes", tone: "warn", icon: "warn" }, { k: "spam", label: "Likely spam", tone: "fail", icon: "x" }]
    });
    requestAnimationFrame(function () { if (journey && !model) journey.wait(); });
  }
  function left(ms) {
    var min = Math.floor(ms / 60000), h = Math.floor(min / 60);
    return h ? h + "h " + (min % 60) + "m" : min + " min";
  }
  function tick() {
    var el = $("gr-exp");
    if (!session) return;
    var rem = new Date(session.expiresAt).getTime() - Date.now();
    if (rem <= 0) { stopTimers(); keep(null); session = null; drawStart("expired"); say("The test address expired."); return; }
    if (el) el.textContent = "Expires in " + left(rem);
  }
  function begin(fresh) {
    stopTimers(); model = null;
    var s = fresh ? null : saved();
    if (s) { session = s; ready(); return; }
    session = null; drawStart("loading");
    call("/api/spam-test/session", { method: "POST" }).then(function (r) {
      if (!r.token || !r.address) throw new Error("The test server sent an incomplete address.");
      session = { token: r.token, address: r.address, expiresAt: r.expiresAt, pollUrl: r.pollUrl || "" };
      keep(session); ready();
    }, function (x) { drawStart("error", x.message); say("Could not create a test address."); });
  }
  function ready() {
    drawStart("ready");
    say("Your test address is ready: " + session.address);
    pollT = setInterval(poll, CFG.pollMs);
    tickT = setInterval(tick, 30000);
    clearTimeout(expT); expT = setTimeout(tick, Math.max(1000, new Date(session.expiresAt).getTime() - Date.now() + 400));
    poll();
  }
  function poll() {
    if (!session || busy || d.hidden) return;
    busy = true;
    call(resolvePollUrl(session.pollUrl, session.token)).then(function (r) {
      busy = false;
      if (r && r.status === "completed") finish(r);
    }, function (x) {
      busy = false;
      if (x && (x.status === 429 || x.status === 503)) {
        var wEl = $("gr-wait");
        if (wEl) wEl.lastChild.textContent = "Test server is busy. Retrying automatically.";
      }
    });
  }
  function finish(raw) {
    stopTimers();
    if (!raw.token && session) raw.token = session.token;
    model = normalize(raw);
    keep(null);
    if (model.id) B.setParams({ report: model.id });
    var wEl = $("gr-wait");
    if (wEl) { wEl.setAttribute("data-s", "done"); wEl.lastChild.innerHTML = "<b>Got it.</b> Checking your email now."; }
    say("Email received. Grading it now.");
    B.ran(CFG.slug, { grade: model.grade, readiness: model.ready });
    var done = function () { show(model, false); };
    if (journey) journey.play(gateStates(model), (model.gradeBase || model.grade) <= "B" ? "inbox" : (model.gradeBase || model.grade) === "C" ? "fix" : "spam", done); else done();
  }
  function gateStates(m) {
    function g(s, okNote) { return s ? { s: s, note: s === "pass" ? (okNote || "Pass") : s === "warn" ? "Check" : "Fail" } : { s: "info", note: "Skipped" }; }
    return { auth: g(m.authS), spam: g(m.spam && m.spam.s), bl: g(m.bl && m.bl.s, "Clean"), size: g(m.size && m.size.s), links: g(m.links && m.links.s) };
  }

  /* ---------------- report ---------------- */
  function dot(s) { return '<span class="gr-dot" data-s="' + e(s) + '">' + ico(s === "pass" ? "check" : s === "fail" ? "x" : s === "warn" ? "warn" : "info") + '<span class="t-sr">' + e(WORD[s] || "") + ": </span></span>"; }
  function tag(s, text) { return '<span class="gr-tag" data-s="' + e(s) + '">' + e(text || WORD[s] || "") + "</span>"; }
  function copyBtn(val, label) { return '<button type="button" class="t-copy" data-t-copy="' + e(val) + '" data-t-done="Copied">' + ico("copy") + e(label || "Copy") + "</button>"; }
  function shareUrl(m) { return "https://www.beleaded.com/tools/" + CFG.slug + "/?report=" + encodeURIComponent(m.id); }
  function whenText(t) { if (!t) return ""; try { return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch (x) { return ""; } }

  function gradeCard(m, shared) {
    var bits = [];
    if (m.domain) bits.push("<span>From " + e(m.domain) + "</span>");
    if (whenText(m.at)) bits.push("<span>Tested " + e(whenText(m.at)) + "</span>");
    if (m.ip) bits.push("<span>Sending IP " + e(m.ip) + "</span>");
    var chips = [["auth", "Authentication", m.authS], ["spam", "Spam score", m.spam && m.spam.s], ["bl", "Blacklists", m.bl && m.bl.s], ["size", "Size", m.size && m.size.s], ["links", "Links", m.links && m.links.s]]
      .filter(function (c) { return c[2]; })
      .map(function (c) { return '<button type="button" class="gr-chip" data-gr-go="' + c[0] + '">' + dot(c[2]) + e(c[1]) + "</button>"; }).join("");
    return '<section class="gr-grade" data-g="' + e(m.gradeBase || m.grade.charAt(0)) + '" aria-labelledby="gr-verdict">' +
      '<div class="gr-tile" aria-hidden="true">' + e(m.grade) + "</div>" +
      '<div><p class="gr-gk">Inbox readiness grade ' + e(m.grade) + '</p><h2 class="gr-verdict" id="gr-verdict" tabindex="-1">' + e(verdict(m)) + "</h2>" +
      (bits.length ? '<p class="gr-sub">' + bits.join("") + "</p>" : "") + "</div>" +
      '<div class="gr-meter"><div class="gr-num">' + m.ready + '<small>/ 100</small></div><div><div class="gr-track" role="img" aria-label="Score ' + m.ready + ' out of 100"><i style="width:' + m.ready + '%"></i><u style="left:60%"></u><u style="left:70%"></u><u style="left:80%"></u><u style="left:90%"></u></div>' +
      '<div class="gr-scale" aria-hidden="true">' + [["F", 30], ["D", 65], ["C", 75], ["B", 85], ["A", 95]].map(function (g) { return '<span style="left:' + g[1] + '%"' + (g[0] === (m.gradeBase || m.grade.charAt(0)) ? " data-on" : "") + ">" + g[0] + "</span>"; }).join("") + "</div></div></div>" +
      (chips ? '<div class="gr-chips">' + chips + "</div>" : "") +
      '<div class="gr-acts">' +
        (m.id ? '<button type="button" class="gr-act gr-act-dark" data-t-copy="' + e(shareUrl(m)) + '" data-t-done="Share link copied">' + ico("link") + "Copy share link</button>" : "") +
        '<button type="button" class="gr-act" data-gr="summary">' + ico("copy") + "Copy summary</button>" +
        '<button type="button" class="gr-act" data-gr="again">' + ico("again") + (shared ? "Test my email" : "Test again") + "</button>" +
        '<span class="gr-by"><svg viewBox="0 0 37 24" aria-hidden="true" style="color:#111204"><use href="#bl-mark"/></svg><span>Graded by Be Leaded · beleaded.com/tools</span></span>' +
      "</div></section>";
  }
  function fixList(m) {
    var top = m.issues.slice(0, 4);
    if (!top.length) return '<section class="gr-box"><h2>Nothing to fix</h2><p class="gr-allgood">Every check passed. Send it, then test again whenever you change your copy, your domain or your sending tool.</p></section>';
    return '<section class="gr-box" aria-labelledby="gr-fx-h"><h2 id="gr-fx-h">Fix these first</h2><ol class="gr-fixes">' + top.map(function (x) {
      return '<li><button type="button" data-gr-go="' + e(x.sec) + '" data-gr-row="' + e(x.row) + '"><span><b>' + e(x.title) + "</b><span>" + e(x.why) + "</span></span>" + ico("chev") + "</button></li>";
    }).join("") + "</ol></section>";
  }
  function bookCard(m, cls) {
    if (!m.issues.length) return cls ? "" : '<p class="gr-quiet">Want outbound that lands like this every day? <a href="' + e(B.cta(CFG.slug, "results")) + '" target="_blank" rel="noopener noreferrer" data-cta="results" data-tool="' + e(CFG.slug) + '">Book a 30-minute call</a>.</p>';
    return '<aside class="gr-book' + (cls ? " " + cls : "") + '" aria-label="Get help with these fixes"><svg class="gr-book-mark" viewBox="0 0 37 24" aria-hidden="true"><use href="#bl-mark"/></svg>' +
      "<h2>Want this fixed for you?</h2><p>Thirty minutes with the founder. Bring this report and leave with a fix plan.</p>" +
      '<a class="gr-book-btn" href="' + e(B.cta(CFG.slug, "results")) + '" target="_blank" rel="noopener noreferrer" data-cta="results" data-tool="' + e(CFG.slug) + '" data-cta-position="results"><i>' + ico("cal") + "</i>Book a 30-minute call</a></aside>";
  }
  function sec(id, s, title, sub, body, open) {
    return '<details class="gr-sec" id="gr-s-' + id + '"' + (open ? " open" : "") + "><summary>" + dot(s) + "<div><h2>" + e(title) + "</h2><p>" + sub + "</p></div>" + tag(s) + ico("chev", "gr-chev") + '</summary><div class="gr-body">' + body + "</div></details>";
  }
  function fixBox(f) {
    if (!f || (!f.value && !f.note)) return "";
    if (!f.value) return '<div class="gr-fix"><div class="gr-fix-h"><b>' + e(f.title || "How to fix it") + '</b></div><p class="gr-fix-n">' + e(f.note) + "</p></div>";
    var all = (f.type || "TXT") + " " + (f.host || "@") + " " + f.value;
    return '<div class="gr-fix"><div class="gr-fix-h"><b>' + e(f.title || "Add this DNS record") + "</b>" + copyBtn(all, "Copy all") + "</div><dl>" +
      "<div><dt>Type</dt><dd>" + e(f.type || "TXT") + "</dd>" + copyBtn(f.type || "TXT") + "</div>" +
      "<div><dt>Host</dt><dd>" + e(f.host || "@") + "</dd>" + copyBtn(f.host || "@") + "</div>" +
      "<div><dt>Value</dt><dd>" + softRec(f.value) + "</dd>" + copyBtn(f.value) + "</div></dl>" +
      '<p class="gr-fix-n">' + e(f.note || "Paste it where your domain's DNS is managed, such as GoDaddy, Cloudflare or Namecheap. Then send a new test.") +
      ' <a href="/tools/dmarc-spf-dkim-generator/">Build a custom record</a></p></div>';
  }
  var AUTH = {
    spf: ["SPF", "SPF is the list of servers allowed to send mail for your domain.", { pass: "The server that sent this email is on your allowed list.", warn: "The server is not clearly allowed. Strict inboxes count this against you.", fail: "The server that sent this email is not on your allowed list.", info: "No SPF result was returned for this email." }],
    dkim: ["DKIM", "DKIM is a signature that proves the email was not changed on the way and really came from your domain.", { pass: "The email is signed and the signature checks out.", warn: "The email is signed, but the signature does not line up with your From domain.", fail: "The signature is missing or does not check out.", info: "No DKIM result was returned for this email." }],
    dmarc: ["DMARC", "DMARC tells inboxes what to do when SPF or DKIM fail, and sends you reports.", { pass: "Your domain has a DMARC policy and this email meets it.", warn: "DMARC is set to monitor only (p=none). It reports problems but does not block spoofed mail.", fail: "No working DMARC record was found for your domain.", info: "No DMARC result was returned for this email." }],
    bimi: ["BIMI", "BIMI shows your logo next to your emails in inboxes that support it. It is optional.", { pass: "Your logo record is published.", warn: "A BIMI record exists but has a problem.", fail: "Your BIMI record is broken.", info: "Not set up. Optional, and it needs DMARC at quarantine or reject first." }],
    mtaSts: ["MTA-STS", "MTA-STS makes other servers use an encrypted connection when they send mail to you. It is optional.", { pass: "Your policy is published.", warn: "A policy exists but is in testing mode.", fail: "Your MTA-STS policy is broken.", info: "Not set up. Optional. It protects mail coming in to you." }]
  };
  function authSec(m) {
    var rows = ["spf", "dkim", "dmarc", "bimi", "mtaSts"].map(function (n) {
      var a = m.auth[n], meta = AUTH[n];
      if (!a) return "";
      return '<div class="gr-row" id="gr-r-' + n + '">' + dot(a.s) + "<div><h3>" + e(meta[0]) + B.tip(meta[1], meta[0]) + "</h3><p>" + e(a.detail || meta[2][a.s] || "") + "</p>" +
        (a.record ? '<p class="gr-rec"><b>Found:</b> ' + softRec(a.record) + "</p>" : "") + "</div>" + tag(a.s) + (a.s !== "pass" ? fixBox(a.fix) : "") + "</div>";
    }).join("");
    if (!rows) return "";
    var bad = ["spf", "dkim", "dmarc"].filter(function (n) { return m.auth[n] && m.auth[n].s !== "pass"; }).map(function (n) { return AUTH[n][0]; });
    return sec("auth", m.authS || "info", "Authentication", bad.length ? e(listOf(bad)) + (bad.length === 1 ? " needs" : " need") + " a fix. The records to copy are below." : "SPF, DKIM and DMARC all line up with your From domain.", rows, m.authS !== "pass");
  }
  function spamSec(m) {
    var sp = m.spam; if (!sp) return "";
    var max = Math.max(sp.threshold * 2, sp.score * 1.15, 1), pct = Math.max(0, Math.min(100, sp.score / max * 100)), lim = sp.threshold / max * 100;
    var sub = sp.s === "pass" ? "Well under the limit where filters start flagging mail." : sp.s === "warn" ? "Close to the limit. A few edits give you room." : "Over the limit. Most filters will flag this email.";
    var body = '<div class="gr-sa"><div class="gr-sa-top"><b>' + e(sp.score.toFixed(1)) + "</b><span>points. Mail gets flagged at " + e(sp.threshold.toFixed(1)) + ". Lower is better.</span></div>" +
      '<div class="gr-bar" data-s="' + sp.s + '" role="img" aria-label="Spam score ' + e(sp.score.toFixed(1)) + " of " + e(sp.threshold.toFixed(1)) + '"><i style="width:' + pct.toFixed(1) + '%"></i><u style="left:' + lim.toFixed(1) + '%"></u></div>' +
      '<div class="gr-bar-l" aria-hidden="true"><span>0</span><span data-at="limit" style="left:' + lim.toFixed(1) + '%">Flagged at ' + e(sp.threshold.toFixed(1)) + "</span></div></div>";
    if (sp.rules.length) body += '<ul class="gr-rules">' + sp.rules.map(function (r) {
      var p = Number(r.points) || 0, s = p > 0.05 ? "fail" : p < -0.05 ? "pass" : "";
      return '<li><span class="gr-pts" data-s="' + s + '">' + (p > 0 ? "+" : "") + e(p.toFixed(1)) + "</span><div><b>" + e(r.explain || r.description || r.rule || "") + "</b><small>" + e(r.rule || "") + "</small></div></li>";
    }).join("") + "</ul>";
    else body += '<p class="gr-note">No individual rules were triggered.</p>';
    return sec("spam", sp.s, "Spam filter score", sub, body, sp.s !== "pass");
  }
  function blRows(m) {
    var rows = m.bl.lists.filter(function (r) { var s = String(r.status || "").toLowerCase(); return blFilter === "all" || (blFilter === "listed" ? s === "listed" : s !== "listed" && s !== "clean"); });
    rows.sort(function (a, b) { function o(r) { var s = String(r.status || "").toLowerCase(); return s === "listed" ? 0 : s === "clean" ? 2 : 1; } return o(a) - o(b) || String(a.name).localeCompare(String(b.name)); });
    if (!rows.length) return '<p class="gr-empty">' + (blFilter === "listed" || (m.bl.listedOnly && blFilter === "all") ? "Clean on all " + m.bl.total + " blacklists checked." : "Every list answered.") + "</p>";
    var cleanRest = m.bl.listedOnly && blFilter === "all" ? Math.max(0, m.bl.total - m.bl.listed - m.bl.timeout) : 0;
    return "<ul>" + rows.map(function (r) {
      var s = String(r.status || "").toLowerCase(), t = s === "listed" ? "fail" : s === "clean" ? "pass" : "warn";
      return '<li data-s="' + e(s) + '"><b>' + e(r.name || r.zone) + "</b>" + tag(t, s === "listed" ? "Listed" : s === "clean" ? "Clean" : "No answer") + "<small>" + e(r.zone || "") + "</small>" + (s === "listed" && r.reason ? "<em>" + e(r.reason) + "</em>" : "") + "</li>";
    }).join("") + "</ul>" + (cleanRest ? '<p class="gr-empty">All other ' + cleanRest + " checked lists returned clean.</p>" : "");
  }
  function blSec(m) {
    var b = m.bl; if (!b) return "";
    var clean = b.total - b.listed - b.timeout;
    var body = '<div class="gr-stats"><div class="gr-stat" data-s="' + (b.listed ? "fail" : "pass") + '"><b>' + b.listed + "</b><span>Listed</span></div><div class=\"gr-stat\"><b>" + clean + '</b><span>Clean</span></div><div class="gr-stat"><b>' + b.timeout + "</b><span>No answer</span></div></div>" +
      '<div class="gr-tools"><div class="gr-seg" role="group" aria-label="Filter lists">' +
      [["all", "All " + b.total], ["listed", "Listed " + b.listed], ["other", "No answer " + b.timeout]].map(function (f) { return '<button type="button" data-gr-bl="' + f[0] + '" aria-pressed="' + (blFilter === f[0]) + '">' + e(f[1]) + "</button>"; }).join("") +
      "</div><p>" + e([b.ip && "IP " + b.ip, b.domain].filter(Boolean).join(" · ")) + '</p></div><div class="gr-lists" id="gr-lists" tabindex="0" aria-label="Blacklist results">' + blRows(m) + "</div>" +
      (b.listed ? '<p class="gr-note">Each list has its own removal form. Fix the cause first, then ask for removal, or you will be listed again.</p>' : "");
    return sec("bl", b.s, "Blacklist check", b.listed ? "Listed on " + b.listed + " of " + b.total + " lists." : "Clean on all " + b.total + " lists we checked.", body, b.listed > 0);
  }
  function sizeSec(m) {
    var z = m.size; if (!z) return "";
    var max = Math.max(z.limit * 1.3, z.bytes * 1.1), pct = Math.min(100, z.bytes / max * 100), lim = z.limit / max * 100;
    var sub = z.s === "pass" ? "Under the 102 KB point where Gmail clips emails." : z.s === "warn" ? "Close to the 102 KB point where Gmail clips emails." : "Over 102 KB. Gmail will clip this email.";
    var body = '<div class="gr-size"><div class="gr-size-top"><b>' + e(kb(z.bytes)) + "</b><span>of HTML. Gmail clips at " + e(kb(z.limit)) + ".</span></div>" +
      '<div class="gr-bar" data-s="' + z.s + '" role="img" aria-label="' + e(kb(z.bytes)) + " of " + e(kb(z.limit)) + '"><i style="width:' + pct.toFixed(1) + '%"></i><u style="left:' + lim.toFixed(1) + '%"></u></div>' +
      '<div class="gr-bar-l" aria-hidden="true"><span>0</span><span data-at="limit" style="left:' + lim.toFixed(1) + '%">Gmail clips here</span></div>' +
      '<p class="gr-note">' + (z.s === "fail" ? "When Gmail clips an email, the reader sees a \"View entire message\" link. Your unsubscribe link and tracking pixel sit below that cut, so opens go missing and people can't opt out. Remove unused styles, shorten the footer or split the email." : "Past the limit, Gmail hides the rest of the email behind a \"View entire message\" link, along with your unsubscribe link.") + "</p></div>";
    return sec("size", z.s, "Gmail clipping check", sub, body, z.s !== "pass");
  }
  function linkRow(x) {
    var chips = tag(x.ok ? "pass" : "fail", x.code ? (x.ok ? x.code + " OK" : "Error " + x.code) : (x.ok ? "Works" : "No reply"));
    chips += tag(x.noUtm || x.miss.length || x.bad.length ? "warn" : "pass", x.noUtm ? "No UTM tags" : x.bad.length ? "UTM typo" : x.miss.length ? "Missing " + x.miss.join(", ") : "UTM tags OK");
    return "<li>" + dot(x.s) + "<div><b>" + soft(x.url) + "</b><div>" + chips + "</div>" + (x.note ? "<p>" + e(x.note) + "</p>" : "") + "</div></li>";
  }
  function linkSec(m) {
    var l = m.links; if (!l) return "";
    var show = l.items.slice().sort(function (a, b) { function o(x) { return x.s === "fail" ? 0 : x.s === "warn" ? 1 : 2; } return o(a) - o(b); });
    var sub = l.broken ? plural(l.broken, "broken link") + " out of " + l.total + "." : l.noUtm ? plural(l.noUtm, "link") + " without UTM tags." : "All " + plural(l.total, "link") + " work and carry UTM tags.";
    var body = '<div class="gr-stats"><div class="gr-stat"><b>' + l.total + '</b><span>Links</span></div><div class="gr-stat" data-s="' + (l.broken ? "fail" : "") + '"><b>' + l.broken + '</b><span>Broken</span></div><div class="gr-stat"><b>' + l.noUtm + "</b><span>No UTM</span></div></div>" +
      '<ul class="gr-links">' + show.slice(0, 6).map(linkRow).join("") + "</ul>" +
      (show.length > 6 ? '<details class="gr-more"><summary>Show ' + plural(show.length - 6, "more link") + '</summary><ul class="gr-links">' + show.slice(6).map(linkRow).join("") + "</ul></details>" : "") +
      (l.ratio != null ? '<p class="gr-note">Link to text ratio: ' + e(String(l.ratio)) + ". Emails that are mostly links read as promotions to spam filters.</p>" : "");
    return sec("links", l.s, "Links and UTM check", sub, body, l.s !== "pass");
  }
  function summaryText(m) {
    var A = m.auth, L = ["Email deliverability grade: " + m.grade + " (" + m.ready + "/100)"];
    L.push([m.domain && "From: " + m.domain, whenText(m.at) && "Tested: " + whenText(m.at)].filter(Boolean).join(" | "));
    var au = ["spf", "dkim", "dmarc"].filter(function (n) { return A[n]; }).map(function (n) { return AUTH[n][0] + " " + (A[n].s === "pass" ? "pass" : A[n].s === "warn" ? "needs a check" : "fail"); });
    if (au.length) L.push("Authentication: " + au.join(", "));
    if (m.spam) L.push("Spam score: " + m.spam.score.toFixed(1) + " of " + m.spam.threshold.toFixed(1) + " (lower is better)");
    if (m.bl) L.push("Blacklists: listed on " + m.bl.listed + " of " + m.bl.total);
    if (m.size) L.push("HTML size: " + kb(m.size.bytes) + " (Gmail clips at " + kb(m.size.limit) + ")");
    if (m.links) L.push("Links: " + m.links.total + " checked, " + m.links.broken + " broken, " + m.links.noUtm + " without UTM tags");
    if (m.issues.length) L.push("Fix first: " + m.issues.slice(0, 3).map(function (x, i) { return (i + 1) + ") " + x.title; }).join("  "));
    if (m.id) L.push("Full report: " + shareUrl(m));
    L.push("Graded free at beleaded.com/tools");
    return L.filter(Boolean).join("\n");
  }
  function show(m, shared) {
    model = m; blFilter = m.bl && m.bl.listed ? "listed" : "all";
    var secs = [authSec(m), spamSec(m), blSec(m), sizeSec(m), linkSec(m)].filter(Boolean);
    var firstBad = -1;
    secs.forEach(function (h, i) { if (firstBad < 0 && / open>/.test(h.slice(0, 60))) firstBad = i; });
    var inline = bookCard(m, "gr-book-inline");
    if (inline) secs.splice(firstBad < 0 ? secs.length : firstBad + 1, 0, inline);
    out.innerHTML = '<div class="gr-report">' + gradeCard(m, shared) +
      '<div class="gr-cols"><div class="gr-main">' + secs.join("") + '</div><div class="gr-rail">' + fixList(m) + bookCard(m) + "</div></div>" +
      '<div class="gr-foot"><p>We read the headers and content of your test email only to grade it. Anyone with the share link can see this report.</p>' +
      '<button type="button" class="t-lnk" data-gr="again">' + (shared ? "Test my own email" : "Test another email") + "</button></div></div>";
    if (shared) {
      startEl.innerHTML = '<div class="gr-shared"><p>You are viewing a shared report.<small>Want a grade for your own email? It takes one send.</small></p><button type="button" class="t-btn" data-gr="again">' + ico("play") + "Test my own email</button></div>";
      startEl.className = "gr-start-shared";
    }
    say("Your grade is " + m.grade + ", " + m.ready + " out of 100. " + verdict(m));
    if (w.BeLeadedChat && w.BeLeadedChat.setContext) w.BeLeadedChat.setContext({ tool: CFG.slug, target: m.domain, result: "Grade " + m.grade + ", " + m.ready + "/100", needsHelp: m.issues.length > 0 });
    var v = $("gr-verdict");
    if (v && !shared) { out.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" }); try { v.focus({ preventScroll: true }); } catch (x) {} }
  }
  function go(secId, row) {
    var s = $("gr-s-" + secId); if (!s) return;
    s.open = true;
    var t = (row && $("gr-r-" + row)) || s;
    t.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: row ? "center" : "start" });
    var f = s.querySelector("summary"); if (f) try { f.focus({ preventScroll: true }); } catch (x) {}
  }
  function loadShared(id) {
    startEl.innerHTML = '<p class="gr-wait"><span class="gr-pulse"></span><span>Loading the shared report.</span></p>';
    call("/api/spam-test/report/" + encodeURIComponent(id)).then(function (r) {
      if (!r.token && !r.id && !r.reportId) r.reportId = id;
      show(normalize(r), true);
    }, function (x) {
      out.innerHTML = '<div class="gr-msg"><h2>' + (x.status === 404 ? "This report is no longer available" : "We could not load this report") + "</h2><p>" + (x.status === 404 ? "The link may be mistyped, or the report has been removed." : e(x.message)) + ' You can run a fresh test right here.</p><button type="button" class="t-btn" data-gr="again">Test my own email</button></div>';
      B.setParams({}); startEl.className = "gr-start"; begin(false);
    });
  }

  /* ---------------- events ---------------- */
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-gr],[data-gr-go],[data-gr-bl]") : null;
    if (!t) return;
    var a = t.getAttribute("data-gr");
    if (t.hasAttribute("data-gr-go")) { go(t.getAttribute("data-gr-go"), t.getAttribute("data-gr-row")); return; }
    if (t.hasAttribute("data-gr-bl")) {
      blFilter = t.getAttribute("data-gr-bl");
      [].forEach.call(t.parentNode.children, function (b) { b.setAttribute("aria-pressed", String(b === t)); });
      var box = $("gr-lists"); if (box && model) box.innerHTML = blRows(model);
      return;
    }
    if (a === "copy" && session) {
      B.copy(session.address).then(function (ok) {
        B.toast(ok ? "Address copied. Now send your email to it." : "Copy failed. Select the address and copy it.");
        if (ok) { t.setAttribute("data-done", ""); t.querySelector("span").textContent = "Copied"; setTimeout(function () { t.removeAttribute("data-done"); var s = t.querySelector("span"); if (s) s.textContent = "Copy address"; }, 1800); }
      });
      B.track("tool_copy_address", { tool_name: CFG.slug });
    } else if (a === "new") { keep(null); begin(true); }
    else if (a === "summary" && model) { B.copy(summaryText(model)).then(function (ok) { B.toast(ok ? "Summary copied" : "Copy failed"); }); }
    else if (a === "again") {
      out.innerHTML = ""; B.setParams({}); startEl.className = "gr-start"; begin(true);
      var app = $("gr-app"); if (app) app.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "center" });
    }
  });
  d.addEventListener("visibilitychange", function () { if (!d.hidden && session && !model) poll(); });
  w.addEventListener("beforeunload", stopTimers);

  w.BLGrader = { normalize: normalize, show: function (raw, shared) { stopTimers(); show(normalize(raw), !!shared); }, finish: finish, begin: begin, summary: function () { return model ? summaryText(model) : ""; } };

  var rid = B.params().get("report");
  if (rid && /^[a-z0-9_-]{6,64}$/i.test(rid)) loadShared(rid);
  else if (CFG.autoStart) begin(false);
  else { startEl.innerHTML = STEPS + '<button type="button" class="t-btn" data-gr="new">' + ico("play") + "Get my test address</button>"; }
})(window, document);
