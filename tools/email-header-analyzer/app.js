/* Email header analyzer: paste headers, press Analyze, watch the route, read SPF, DKIM and DMARC. Parsing is in headers.js. */
(function (w, d) {
  "use strict";
  var B = w.BLT, HA = w.HeaderAnalyzer, $ = function (id) { return d.getElementById(id); };
  var inp = $("hd-in"), go = $("hd-go"), out = $("hd-out"), err = $("hd-err"), live = $("hd-live"), recentEl = $("hd-recent");
  if (!B || !HA || !inp) return;
  var SLUG = "email-header-analyzer", JPATH = "/tools/assets/tools-journey.js?v=20261217a", H = B.hist("headers"), e = B.esc, cur = null, run = 0;
  var SAMPLE = [
    "Delivered-To: jane@yourcompany.com",
    "Received: by 2002:a05:6a10:7f04:b0:52e:1c33:9a1 with SMTP id k4csp1452911pxv;",
    "        Tue, 15 Dec 2026 09:14:07 -0800 (PST)",
    "Received: from mail-sor-f41.google.com (mail-sor-f41.google.com. [209.85.220.41])",
    "        by mx.google.com with SMTPS id a1sor2283551qkd.12.2026.12.15.09.14.06",
    "        for <jane@yourcompany.com>;",
    "        Tue, 15 Dec 2026 09:14:06 -0800 (PST)",
    "Authentication-Results: mx.google.com;",
    "       dkim=pass header.i=@example-sender.com header.s=google header.b=Abc12345;",
    "       spf=pass (google.com: domain of sam@example-sender.com designates 209.85.220.41 as permitted sender) smtp.mailfrom=sam@example-sender.com;",
    "       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=example-sender.com",
    "Received: from laptop.local ([203.0.113.25])",
    "        by smtp.gmail.com with ESMTPSA id h12sm881234qkd.5.2026.12.15.09.14.04",
    "        for <jane@yourcompany.com>;",
    "        Tue, 15 Dec 2026 09:14:04 -0800 (PST)",
    "DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=example-sender.com; s=google; h=from:to:subject:date:message-id; bh=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=; b=Abc12345",
    "From: Sam Lee <sam@example-sender.com>",
    "To: Jane <jane@yourcompany.com>",
    "Subject: Quick question about your outbound",
    "Date: Tue, 15 Dec 2026 09:14:03 -0800",
    "Message-ID: <CAF1example@mail.gmail.com>",
    "Return-Path: <sam@example-sender.com>",
    "X-Spam-Status: No, score=-0.1"
  ].join("\n");
  var TIPS = {
    spf: "SPF checks that the server that sent this email is allowed to send for the Return-Path domain.",
    dkim: "DKIM checks the signature on this email against a key in the sender's DNS. A pass means nothing changed in transit.",
    dmarc: "DMARC passes when SPF or DKIM passes for the same domain as the From address. Receivers act on its result."
  };
  function st(tone) { return tone === "pass" ? "pass" : tone === "fail" ? "fail" : "warn"; }
  function host(h) { h = String(h || "").replace(/[\[\]()]/g, "").replace(/\.$/, ""); if (!h) return "Unknown"; if (/:/.test(h) && /^[\d:a-f]+$/i.test(h)) return "Mail server"; if (/^[\d.]+$/.test(h)) return h; var p = h.split("."); return p.length > 2 ? p.slice(-2).join(".") : h; }
  function ms(a, b) { var x = Date.parse(a), y = Date.parse(b); return isNaN(x) || isNaN(y) ? null : x - y; }
  function kv(k, v) { return '<div><span class="t-k">' + e(k) + '</span><span class="t-v">' + e(v || "Not present") + "</span><span></span></div>"; }
  function authRow(id, name, a, lines) {
    var s = st(a.tone);
    return '<details class="t-trow"' + (s === "fail" ? " open" : "") + "><summary>" + B.badge(s, a.label || "Missing") + '<span><span class="t-tname">' + name + " " + B.tip(TIPS[id], name) + '</span><span class="t-tline">' + e(lines[0]) + "</span></span>" + B.icon("chev", "t-chev") + '</summary><div class="t-tbody">' + lines.slice(1).map(function (l) { return "<p>" + e(l) + "</p>"; }).join("") + "</div></details>";
  }
  function paintRecent() {
    var rec = H.recent(5);
    if (!rec.length) { recentEl.hidden = true; recentEl.innerHTML = ""; return; }
    recentEl.hidden = false;
    recentEl.innerHTML = "<span>Recent:</span>" + rec.map(function (x) { return '<button type="button" class="t-lnk" data-restore="' + e(x.k) + '">' + e((x.s || "No subject").slice(0, 34)) + "</button>"; }).join("") + '<button type="button" class="t-lnk" data-act="clear">Clear</button>';
  }
  function report(r) {
    var L = ["Email header analysis", "Subject: " + (r.subject || ""), "From: " + (r.from || ""), "Date: " + (r.date || ""), "",
      "SPF: " + (r.spf.label || "Missing") + (r.spf.mailfrom ? " (mail from " + r.spf.mailfrom + ")" : ""), "DKIM: " + (r.dkim.label || "Missing"), "DMARC: " + (r.dmarc.label || "Missing"), "", "Route, oldest first:"];
    r.hops.slice().reverse().forEach(function (h, i) { L.push("  " + (i + 1) + ". from " + (h.from || "?") + " by " + (h.by || "?") + (h.delay ? ", +" + h.delay : "") + (h.date ? ", " + h.date : "")); });
    r.explanations.forEach(function (x) { L.push("", x.text); });
    L.push("", "Analyzed with the free Be Leaded email header analyzer. The headers never left the browser.");
    return L.join("\n");
  }
  function analyze(raw, auto) {
    raw = String(raw || "");
    if (!raw.trim()) { err.textContent = "Paste the headers first. In Gmail, open the email, click the three dots, then Show original."; err.hidden = false; inp.focus(); return; }
    var r = HA.parse(raw);
    if (r.error) { err.textContent = r.error; err.hidden = false; return; }
    err.hidden = true;
    var me = ++run, hops = r.hops.slice().reverse(), show = hops.length > 5 ? hops.slice(0, 2).concat(hops.slice(-3)) : hops;
    var gates = show.map(function (h, i) { return { k: "h" + i, label: host(h.by || h.from), title: (h.from || "?") + " to " + (h.by || "?") }; });
    if (!gates.length) gates = [{ k: "h0", label: "Receiver" }];
    var dm = st(r.dmarc.tone), bin = dm === "pass" ? "ok" : dm === "fail" ? "bad" : "none";
    out.innerHTML = '<div class="t-res t-in"><div id="hd-stage"></div>' +
      '<div class="t-res-h"><div><h2 id="hd-h" tabindex="-1">' + e(r.subject || "Email headers") + '</h2><p class="t-res-sub">' + e((r.from ? "From " + r.from : "") + (r.date ? ". Sent " + r.date : "")) + "</p></div>" +
      '<div class="t-tb-row"><button type="button" class="t-tb" data-act="copy">' + B.icon("copy") + 'Copy report</button><button type="button" class="t-tb" data-act="download">' + B.icon("down") + "Download</button></div></div>" +
      '<div class="t-table">' +
      authRow("spf", "SPF", r.spf, [(r.spf.result ? "Result: " + r.spf.label + "." : "No SPF result in these headers.") + (r.spf.mailfrom ? " Checked for " + r.spf.mailfrom + "." : ""), "Alignment with the From domain: " + (r.spf.alignment || "unknown") + "."]) +
      authRow("dkim", "DKIM", r.dkim, [(r.dkim.result ? "Result: " + r.dkim.label + "." : "No DKIM result in these headers.") + (r.dkim.rows.length ? " Signed by " + r.dkim.rows.map(function (x) { return (x.d || "?") + (x.s ? " (selector " + x.s + ")" : ""); }).join(", ") + "." : ""), "Alignment with the From domain: " + (r.dkim.alignment || "unknown") + "."]) +
      authRow("dmarc", "DMARC", r.dmarc, [(r.dmarc.result ? "Result: " + r.dmarc.label + "." : "No DMARC result in these headers.") + (r.dmarc.headerFrom ? " For " + r.dmarc.headerFrom + "." : "")].concat(r.explanations.map(function (x) { return x.text; }))) +
      "</div>" +
      '<h3 class="t-h2">Route this email took (' + hops.length + (hops.length === 1 ? " hop" : " hops") + ")</h3>" +
      '<div class="t-table t-dns"><div class="t-dr is-h"><span>Hop</span><span>From</span><span>To server</span><span>Delay</span></div>' +
      (hops.length ? hops.map(function (h, i) { return '<div class="t-dr"><span class="t-dt">' + (i + 1) + '</span><span class="t-dn">' + e(h.from || "Unknown") + '</span><span class="t-dv">' + e(h.by || "Unknown") + '</span><span class="t-dl">' + e(h.delay ? "+" + h.delay : i ? "" : "Start") + "</span></div>"; }).join("") : '<div class="t-dr"><span class="t-dv">No Received lines found.</span></div>') + "</div>" +
      '<h3 class="t-h2">Sender details</h3><div class="t-kv">' + kv("From", r.from) + kv("Return-Path", r.returnPath) + kv("Reply-To", r.replyTo) + kv("Message-ID", r.messageId) + (r.markers.length ? r.markers.map(function (m) { return kv(m.name, m.value); }).join("") : "") + "</div>" +
      '<div class="t-cta"><p>' + e(dm === "pass" ? "Authentication passed. If this still lands in spam, volume and sending reputation are the usual cause. We run warmed, separate domains for B2B outreach." : "Authentication failed or is missing on this email. We set up SPF, DKIM and DMARC on outreach domains before anything sends.") + '</p><a class="t-btn t-btn-sm" href="' + B.cta(SLUG) + '" target="_blank" rel="noopener">Book a 30-minute call</a></div>' +
      '<p class="t-privacy">Headers are read in this browser and never uploaded. Recent analyses stay in this browser.</p></div>';
    cur = r;
    var res = out.firstChild;
    if (!auto) { var top = res.getBoundingClientRect().top; if (top > w.innerHeight * 0.55 || top < 0) res.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" }); }
    B.load(JPATH).then(function () {
      if (!w.BLTJourney || me !== run) return;
      var stg = w.BLTJourney.mount($("hd-stage"), { cap: hops.length > 5 ? "The route, showing 5 of " + hops.length + " hops" : "The route this email took", from: host(r.fromDomain || "sender"), fromSub: "Sender", gates: gates, bins: [{ k: "ok", label: "DMARC passed", tone: "pass", icon: "check" }, { k: "none", label: "No DMARC result", tone: "warn", icon: "warn" }, { k: "bad", label: "DMARC failed", tone: "fail", icon: "x" }] });
      var states = {};
      show.forEach(function (h, i) { var next = show[i + 1], gap = i ? ms(h.date, show[i - 1].date) : null; states["h" + i] = { s: gap != null && gap > 300000 ? "warn" : "pass", note: i ? (gap != null ? "+" + (gap < 1000 ? "0s" : gap < 60000 ? Math.round(gap / 1000) + "s" : Math.round(gap / 60000) + " min") : "Hop " + (i + 1)) : "First hop" }; });
      stg.play(states, bin);
    });
    H.add({ k: (r.messageId || r.subject || "x") + "|" + (r.date || ""), t: Date.now(), s: r.subject || "", raw: raw.slice(0, 30000) });
    paintRecent();
    live.textContent = "SPF " + (r.spf.label || "missing") + ". DKIM " + (r.dkim.label || "missing") + ". DMARC " + (r.dmarc.label || "missing") + ". " + hops.length + " hops.";
    B.track("tool_check", { tool_name: SLUG, outcome: r.dmarc.result || "none" });
  }
  go.addEventListener("click", function () { analyze(inp.value); });
  inp.addEventListener("focus", function () { B.load(JPATH); }, { once: true });
  inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); analyze(inp.value); } });
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-act],[data-restore]");
    if (!t || !($("hd").contains(t) || out.contains(t))) return;
    if (t.hasAttribute("data-restore")) { var x = H.all().filter(function (y) { return y.k === t.getAttribute("data-restore"); })[0]; if (x && x.raw) { inp.value = x.raw; analyze(x.raw); } return; }
    var a = t.getAttribute("data-act");
    if (a === "sample") { inp.value = SAMPLE; analyze(SAMPLE); B.track("tool_use", { tool_name: SLUG, action: "sample" }); }
    else if (a === "clear") { H.clear(); paintRecent(); B.toast("History cleared"); }
    else if (a === "copy" && cur) B.copy(report(cur)).then(function (ok) { B.toast(ok ? "Report copied" : "Copy failed"); });
    else if (a === "download" && cur) B.download("email-header-analysis.txt", report(cur));
  });
  paintRecent();
})(window, document);
