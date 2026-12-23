/* Be Leaded AI Search & Deliverability Index: client-side lookup from prefix-sharded static JSON.
   Zero backend calls. Builds DOM with textContent only (no innerHTML), so shard data can never inject markup.
   Scorecard reuses Claude's grader grade card (.gr-grade, .gr-tile) and check rows (.gr-row, .gr-dot). */
(function () {
  "use strict";
  var SHARD_BASE = "/deliverability-index/data/shards/";
  var HUB = "https://www.beleaded.com/deliverability-index/";
  var BADGE = "https://www.beleaded.com/assets/badges/ai-deliverability-grade-a.svg";
  var AI_TOOL = "/tools/ai-search-readiness-grader/?domain=";
  var EMAIL_TOOL = "/tools/email-spam-score-tester/?domain=";
  var SVGNS = "http://www.w3.org/2000/svg";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var ICONS = {
    check: ["M5 12.5l4.2 4.2L19 7"],
    x: ["M7 7l10 10M17 7L7 17"],
    warn: ["M12 4.5l8.5 15h-17z", "M12 10.5v4", "M12 17.6v.1"],
    info: []
  };
  var WORD = { pass: "Pass", warn: "Check", fail: "Fail", info: "Optional", na: "Not checked" };
  function fmtN(n) { return Number(n || 0).toLocaleString("en-US"); }
  function plural(n, one) { var v = Number(n) || 0; return fmtN(v) + " " + one + (v === 1 ? "" : "s"); }
  function domState(s) { return s === "na" ? "info" : s; }
  function slug(d) { return String(d).replace(/[^a-z0-9-]/g, "-"); }
  var VERDICT = {
    A: "Ready for AI search and well authenticated for email",
    B: "Strong overall, with a few gaps to close",
    C: "Partly ready, several checks need work",
    D: "Weak setup, important checks are missing or failing",
    F: "Not ready, core AI search or email checks fail"
  };
  var cache = {};
  var form = document.getElementById("di-search-form");
  var input = document.getElementById("di-search-input");
  var out = document.getElementById("di-search-result");
  if (!form || !input || !out) return;

  function normalize(raw) {
    var s = String(raw || "").trim().toLowerCase();
    if (s.indexOf("http://") === 0) s = s.slice(7);
    if (s.indexOf("https://") === 0) s = s.slice(8);
    var cut = s.search(/[\/?#:]/);
    if (cut >= 0) s = s.slice(0, cut);
    if (s.indexOf("www.") === 0) s = s.slice(4);
    if (s.charAt(s.length - 1) === ".") s = s.slice(0, -1);
    if (!s || s.length > 253) return "";
    if (!/^[a-z0-9.-]+$/.test(s) || s.indexOf(".") < 1) return "";
    if (s.indexOf("..") >= 0) return "";
    return s;
  }

  function shardKey(d) {
    var c = d.charAt(0);
    return /[a-z0-9]/.test(c) ? c : "other";
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function link(href, text, cls) {
    var a = el("a", cls, text);
    a.setAttribute("href", href);
    return a;
  }

  // Domain text that wraps after a dot.
  function domainNode(tag, cls, d) {
    var n = el(tag, cls);
    var parts = String(d).split(".");
    for (var i = 0; i < parts.length; i++) {
      if (i > 0) {
        n.appendChild(document.createTextNode("."));
        n.appendChild(document.createElement("wbr"));
      }
      n.appendChild(document.createTextNode(parts[i]));
    }
    return n;
  }

  function icon(name) {
    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("class", "t-ico");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (name === "info") {
      var c = document.createElementNS(SVGNS, "circle");
      c.setAttribute("cx", "12"); c.setAttribute("cy", "12"); c.setAttribute("r", "8.5");
      svg.appendChild(c);
      ["M12 11v5", "M12 8v.1"].forEach(function (d) { var p = document.createElementNS(SVGNS, "path"); p.setAttribute("d", d); svg.appendChild(p); });
      return svg;
    }
    (ICONS[name] || []).forEach(function (d) {
      var p = document.createElementNS(SVGNS, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    });
    return svg;
  }

  function dot(s, label) {
    var d = el("span", "gr-dot");
    d.setAttribute("data-s", domState(s));
    d.appendChild(icon(s === "pass" ? "check" : s === "fail" ? "x" : s === "warn" ? "warn" : "info"));
    d.appendChild(el("span", "t-sr", (label ? label + ": " : "") + WORD[s]));
    return d;
  }

  function row(s, title, detail) {
    var r = el("div", "gr-row");
    r.appendChild(dot(s, title));
    var body = el("div");
    body.appendChild(el("h3", "", title));
    body.appendChild(el("p", "", detail));
    r.appendChild(body);
    var t = el("span", "gr-tag", WORD[s]);
    t.setAttribute("data-s", domState(s));
    r.appendChild(t);
    return r;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function botText(v) {
    if (v === "disallowed") return "Blocked in robots.txt";
    if (v === "allowed") return "Explicitly allowed";
    return "Not specified (allowed by default)";
  }

  function longDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return String(iso || "");
    return Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] + " " + m[1];
  }

  function monthOf(iso) {
    var names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var m = /^(\d{4})-(\d{2})/.exec(String(iso || ""));
    return m ? names[Number(m[2]) - 1] + " " + m[1] : "";
  }

  function gradeCard(r) {
    var card = el("section", "gr-grade di-grade");
    card.setAttribute("data-g", r.g);
    card.appendChild(el("div", "gr-tile", r.g)).setAttribute("aria-hidden", "true");
    var mid = el("div");
    mid.appendChild(el("p", "gr-gk", "Index grade " + r.g));
    var v = domainNode("p", "gr-verdict", r.d);
    mid.appendChild(v);
    var sub = el("p", "gr-sub");
    sub.appendChild(el("span", "", "Vertical: " + (r.i || "General")));
    if (r.t) sub.appendChild(el("span", "", "Checked on " + longDate(r.t)));
    if (r.t) sub.appendChild(el("span", "", monthOf(r.t) + " snapshot"));
    mid.appendChild(sub);
    card.appendChild(mid);
    var score = Math.max(0, Math.min(100, Number(r.s) || 0));
    var meter = el("div", "gr-meter");
    var numEl = el("div", "gr-num", score);
    numEl.appendChild(el("small", "", "/ 100"));
    meter.appendChild(numEl);
    var right = el("div");
    var track = el("div", "gr-track");
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", "Index score " + score + " out of 100");
    var fill = el("i");
    fill.style.width = score + "%";
    track.appendChild(fill);
    [45, 60, 75, 90].forEach(function (t) { var u = el("u"); u.style.left = t + "%"; track.appendChild(u); });
    right.appendChild(track);
    var scale = el("div", "gr-scale");
    scale.setAttribute("aria-hidden", "true");
    [["F", 22.5], ["D", 52], ["C", 67], ["B", 82], ["A", 95]].forEach(function (g) {
      var sp = el("span", "", g[0]);
      sp.style.left = g[1] + "%";
      if (g[0] === r.g) sp.setAttribute("data-on", "");
      scale.appendChild(sp);
    });
    right.appendChild(scale);
    meter.appendChild(right);
    card.appendChild(meter);
    card.appendChild(el("p", "di-verdict-note", (VERDICT[r.g] || "") + ". Overall Grade " + r.g + " (" + score + "/100)."));
    var links = el("p", "di-report-links");
    if (r.t) links.appendChild(el("span", "", "Checked on " + longDate(r.t)));
    links.appendChild(link("/deliverability-index/methodology/", "Methodology"));
    links.appendChild(link("/contact/?utm_source=beleaded-index&utm_medium=lookup-recheck&utm_campaign=index-" + slug(r.d), "Request a re-check"));
    card.appendChild(links);
    return card;
  }

  function section(title, rows) {
    var s = el("div", "gr-sec");
    s.appendChild(el("h3", "di-sub-h", title));
    var body = el("div", "gr-body");
    rows.forEach(function (x) { body.appendChild(x); });
    s.appendChild(body);
    return s;
  }

  function renderRecord(r) {
    clear(out);
    var wrap = el("div", "di-scorecard");
    wrap.appendChild(gradeCard(r));

    var bots = Array.isArray(r.b) ? r.b : [];
    var aiRows = ["GPTBot", "OAI-SearchBot", "PerplexityBot", "ClaudeBot"].map(function (b, i) {
      return row(bots[i] === "disallowed" ? "fail" : "pass", b + " in robots.txt", botText(bots[i]) + ".");
    });
    aiRows.push(row(r.l ? "pass" : "fail", "llms.txt", r.l ? "llms.txt found." : "No llms.txt found."));
    // h === false: the homepage did not load, so homepage-dependent checks were not checked.
    var homeDown = r.h === false;
    aiRows.push(homeDown && !(r.j && r.j.length) ? row("na", "Structured data (JSON-LD)", "Not checked. The homepage did not load, so structured data could not be checked.") : row(r.j && r.j.length ? "pass" : "fail", "Structured data (JSON-LD)", r.j && r.j.length ? "Types found: " + r.j.join(", ") + "." : "No JSON-LD found on the homepage."));
    aiRows.push(homeDown && !r.n ? row("na", "Indexable", "Not checked. The homepage did not load, so indexability could not be checked.") : row(r.n ? "fail" : "pass", "Indexable", r.n ? "A noindex directive was found." : "No noindex directive was found."));

    var emRows = [];
    emRows.push(row(r.sp ? (r.sa === "-all" || r.sa === "~all" ? "pass" : "warn") : "fail", "SPF", r.sp ? "Policy " + r.sa + ", " + plural(r.sl, "DNS lookup") + "." : "No SPF record found."));
    emRows.push(row(r.dk && r.dk.length ? "pass" : "warn", "DKIM", r.dk && r.dk.length ? "DKIM key found on " + plural(r.dk.length, "selector") + ": " + r.dk.join(", ") + "." : "No DKIM key found on the common selectors probed. A custom selector may still exist."));
    var dp = r.dp && r.dp !== "missing" ? r.dp : null;
    emRows.push(row(!dp ? "fail" : dp === "reject" || dp === "quarantine" ? "pass" : "warn", "DMARC", dp ? "DMARC policy is p=" + dp + (r.dr ? ", with a rua reporting address." : ", with no rua reporting address.") : "No DMARC record found."));
    emRows.push(row(r.p && r.p !== "None" ? "pass" : "warn", "MX", "Email provider: " + (r.p || "None") + "." + (r.e && r.e.length ? " Detected sending stack: " + r.e.join(", ") + "." : "")));

    var grid = el("div", "di-lookup-rows");
    grid.appendChild(section("AI search readiness: " + r.ag + " (" + r.as + "/50)", aiRows));
    grid.appendChild(section("Email deliverability: " + r.eg + " (" + r.es + "/50)", emRows));
    wrap.appendChild(grid);

    if (r.g === "A") {
      var box = el("div", "di-panel");
      box.style.marginTop = "14px";
      box.appendChild(el("h3", "", "Embeddable Grade A badge"));
      var panel = el("div", "di-badge-panel");
      var img = el("img");
      img.setAttribute("src", "/assets/badges/ai-deliverability-grade-a.svg");
      img.setAttribute("alt", "Verified Grade A on the Be Leaded AI Search & Deliverability Index");
      img.setAttribute("width", "300");
      img.setAttribute("height", "80");
      panel.appendChild(img);
      box.appendChild(panel);
      var href = r.r ? "https://www.beleaded.com" + r.r : HUB + "?domain=" + encodeURIComponent(r.d);
      var snippet = '<a href="' + href + '" target="_blank" rel="nofollow noopener"><img src="' + BADGE + '" alt="Verified Grade A on the Be Leaded AI Search &amp; Deliverability Index" width="240" height="64" loading="lazy"></a>';
      var fix = el("div", "gr-fix di-snippet");
      var fh = el("div", "gr-fix-h");
      fh.appendChild(el("b", "", "Badge snippet"));
      var btn = el("button", "t-copy", "Copy");
      btn.setAttribute("type", "button");
      btn.setAttribute("data-di-copy", snippet);
      btn.setAttribute("data-t-done", "Copied");
      fh.appendChild(btn);
      fix.appendChild(fh);
      fix.appendChild(el("p", "di-code", snippet));
      box.appendChild(fix);
      wrap.appendChild(box);
    }

    var actions = el("p", "di-lookup-actions");
    if (r.r) actions.appendChild(link(r.r, "Open the full report for " + r.d));
    actions.appendChild(link(AI_TOOL + encodeURIComponent(r.d), "Re-test live with the AI search readiness grader"));
    actions.appendChild(link(EMAIL_TOOL + encodeURIComponent(r.d), "Run the email spam score tester"));
    wrap.appendChild(actions);
    out.appendChild(wrap);
  }

  function renderMissing(d) {
    clear(out);
    var card = el("div", "di-msg");
    card.appendChild(el("p", "", d + " is not in the current Index snapshot."));
    var p = el("p");
    p.style.marginBottom = "0";
    p.appendChild(link(AI_TOOL + encodeURIComponent(d), "Check AI search readiness live"));
    p.appendChild(document.createTextNode(" or "));
    p.appendChild(link(EMAIL_TOOL + encodeURIComponent(d), "run the email spam score tester"));
    p.appendChild(document.createTextNode("."));
    card.appendChild(p);
    out.appendChild(card);
  }

  function loadShard(key) {
    if (!cache[key]) {
      cache[key] = fetch(SHARD_BASE + encodeURIComponent(key) + ".json", { credentials: "omit" })
        .then(function (res) { return res.ok ? res.json() : { domains: {} }; })
        .catch(function () { return { domains: {} }; });
    }
    return cache[key];
  }

  function lookup(raw, pushUrl) {
    var d = normalize(raw);
    if (!d) {
      clear(out);
      out.appendChild(el("p", "di-msg", "Enter a valid domain, for example stripe.com."));
      return;
    }
    clear(out);
    out.appendChild(el("p", "di-msg", "Looking up " + d + "..."));
    loadShard(shardKey(d)).then(function (shard) {
      var rec = shard && shard.domains ? shard.domains[d] : null;
      if (rec) renderRecord(rec);
      else renderMissing(d);
      if (pushUrl && window.history && history.replaceState) {
        history.replaceState(null, "", "/deliverability-index/?domain=" + encodeURIComponent(d) + window.location.hash);
      }
    });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    lookup(input.value, true);
  });

  var params = new URLSearchParams(window.location.search);
  var q = params.get("domain");
  if (q) {
    input.value = q;
    lookup(q, false);
  }
})();
