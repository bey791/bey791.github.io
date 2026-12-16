/* DMARC, SPF and DKIM record generator: live record preview, compare with the published record,
   live check over DNS-over-HTTPS, DKIM keys from Web Crypto. Everything runs in the visitor's browser. */
(function (w, d) {
  "use strict";
  var B = w.BLT, $ = function (id) { return d.getElementById(id); };
  var root = $("gn-app"), form = $("gn-form");
  if (!B || !root || !form) return;

  var SLUG = "dmarc-spf-dkim-generator", PAGE = "https://www.beleaded.com/tools/" + SLUG + "/";
  var H = B.hist("generator"), e = B.esc;
  var domIn = $("gn-domain"), err = $("gn-err"), live = $("gn-live"), go = $("gn-go");
  var TABS = ["dmarc", "spf", "dkim"], NAME = { dmarc: "DMARC", spf: "SPF", dkim: "DKIM" };
  var SERVICES = {
    google: ["_spf.google.com", "Google Workspace"], microsoft: ["spf.protection.outlook.com", "Microsoft 365"], zoho: ["zohomail.com", "Zoho Mail"],
    proton: ["_spf.protonmail.ch", "Proton Mail"], fastmail: ["spf.messagingengine.com", "Fastmail"], godaddy: ["secureserver.net", "GoDaddy email"],
    ses: ["amazonses.com", "Amazon SES"], sendgrid: ["sendgrid.net", "SendGrid"], mailgun: ["mailgun.org", "Mailgun"], postmark: ["spf.mtasv.net", "Postmark"],
    brevo: ["spf.brevo.com", "Brevo"], mailjet: ["spf.mailjet.com", "Mailjet"], sparkpost: ["sparkpostmail.com", "SparkPost"], mandrill: ["spf.mandrillapp.com", "Mandrill"],
    mailchimp: ["servers.mcsv.net", "Mailchimp"], mailerlite: ["_spf.mlsend.com", "MailerLite"], salesforce: ["_spf.salesforce.com", "Salesforce"],
    zendesk: ["mail.zendesk.com", "Zendesk"], freshdesk: ["email.freshdesk.com", "Freshdesk"]
  };
  var HOST2KEY = {};
  Object.keys(SERVICES).forEach(function (k) { HOST2KEY[SERVICES[k][0]] = k; });
  var PHELP = {
    none: "Start here. Mail is delivered as usual and receivers send you reports, so you can see every service that sends as your domain.",
    quarantine: "Mail that fails DMARC goes to spam. Move here once your reports show all your real senders passing.",
    reject: "Mail that fails DMARC is refused. The strongest protection against people faking your domain."
  };
  var ST = { pass: "Valid", warn: "Check notes", fail: "Fix first", info: "Not ready" }, RANK = { info: 0, pass: 0, warn: 1, fail: 2 };
  var tab = "dmarc", dom = "", PUB = {}, KEY = null, last = {}, lk = { key: "", res: null }, verified = null, urlT, dkT;

  /* ---------- helpers ---------- */
  function normalize(raw) {
    var s = String(raw || "").trim().toLowerCase().replace(/^mailto:/, "");
    if (s.indexOf("@") >= 0 && !/^[a-z]+:\/\//.test(s)) s = s.slice(s.lastIndexOf("@") + 1);
    s = s.replace(/^[a-z]+:\/\//, "").split(/[/?#\s]/)[0].replace(/:\d+$/, "").replace(/\.+$/, "").replace(/^www\./, "");
    try { s = new URL("http://" + s).hostname; } catch (x) {}
    return s;
  }
  function validHost(s) { return /^(?=.{1,253}$)([a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(s); }
  function validEmail(s) { return /^[^\s@,;<>"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s); }
  function ip4(s) {
    var m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
    return !!m && +m[1] < 256 && +m[2] < 256 && +m[3] < 256 && +m[4] < 256 && (!m[5] || +m[5] <= 32);
  }
  function ip6(s) { var m = s.match(/^([0-9a-f:]+)(?:\/(\d{1,3}))?$/i), n = m ? m[1].split(":").length : 0; return n > 2 && n < 10 && (!m[2] || +m[2] <= 128); }
  function orgOf(h) { var p = h.split("."), n = /^(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/.test(p.slice(-2).join(".")) ? 3 : 2; return p.slice(-n).join("."); }
  function tags(s) { var o = {}; String(s).split(";").forEach(function (p) { var i = p.indexOf("="); if (i > 0) o[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).trim(); }); return o; }
  function val(id) { var el = $(id); return el ? el.value.trim() : ""; }
  function radio(n) { var r = root.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ""; }
  function setRadio(n, v) { var r = root.querySelector('input[name="' + n + '"][value="' + v + '"]'); if (r) r.checked = true; }
  function list(s) { return String(s || "").split(/[\s,;]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function enc(o) { try { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); } catch (x) { return ""; } }
  function dec(s) { try { var o = JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, "+").replace(/_/g, "/"))))); return o && typeof o === "object" ? o : null; } catch (x) { return null; } }
  function str(v, n) { return typeof v === "string" ? v.slice(0, n || 600) : ""; }
  function isSpf(x) { return /^v=spf1(\s|$)/i.test(String(x).trim()); }
  function isDmarc(x) { return /^v\s*=\s*dmarc1\s*(;|$)/i.test(String(x).trim()); }
  function isDkim(x) { return /(^|;)\s*p\s*=/i.test(String(x)); }
  function stIco(s) { return B.icon(s === "pass" ? "check" : s === "fail" ? "x" : s === "warn" ? "warn" : "info"); }
  function note(s, h) { return { s: s, h: h }; }
  function alertHtml(a) { return '<p class="t-note" data-s="' + a.s + '">' + stIco(a.s) + "<span>" + a.h + "</span></p>"; }
  function plain(h) { var t = d.createElement("textarea"); t.innerHTML = String(h).replace(/<[^>]+>/g, ""); return t.value; }
  function selName() { var s = (val("dk-sel") || "s1").toLowerCase(); return /^[a-z0-9]([a-z0-9._-]{0,61}[a-z0-9])?$/.test(s) ? s : ""; }
  function fullName(host) { return !dom ? "" : host === "@" ? dom : host + "." + dom; }
  function split255(v) { var out = []; for (var i = 0; i < v.length; i += 255) out.push('"' + v.slice(i, i + 255) + '"'); return out.join(" "); }
  function short(x) { return x.length > 46 ? x.slice(0, 28) + "…" + x.slice(-10) : x; }

  /* ---------- form state ---------- */
  function readState(t) {
    if (t === "dmarc") return { p: radio("dm-p") || "none", sp: val("dm-sp"), pct: Math.max(0, Math.min(100, Math.round(+$("dm-pct").value) || 0)), rua: val("dm-rua"), ruf: val("dm-ruf"), adkim: radio("dm-adkim") || "r", aspf: radio("dm-aspf") || "r", fo: val("dm-fo") };
    if (t === "spf") return { inc: [].map.call(root.querySelectorAll('input[name="sp-inc"]:checked'), function (x) { return x.value; }), hub: val("sp-hub"), other: val("sp-other"), ip: val("sp-ip"), a: $("sp-a").checked, mx: $("sp-mx").checked, all: radio("sp-all") || "~" };
    return { sel: val("dk-sel"), bits: +(radio("dk-bits") || 2048) };
  }
  function applyState(t, s) {
    if (!s || typeof s !== "object") return;
    var POL = /^(none|quarantine|reject)$/;
    if (t === "dmarc") {
      setRadio("dm-p", POL.test(s.p) ? s.p : "none");
      $("dm-sp").value = POL.test(s.sp) ? s.sp : "";
      $("dm-pct").value = isFinite(+s.pct) && s.pct !== "" && s.pct != null ? Math.max(0, Math.min(100, +s.pct)) : 100;
      $("dm-rua").value = str(s.rua); $("dm-ruf").value = str(s.ruf);
      setRadio("dm-adkim", s.adkim === "s" ? "s" : "r"); setRadio("dm-aspf", s.aspf === "s" ? "s" : "r");
      $("dm-fo").value = /^(1|d|s)$/.test(s.fo) ? s.fo : "";
      if ($("dm-sp").value || +$("dm-pct").value < 100 || $("dm-ruf").value || $("dm-fo").value || s.adkim === "s" || s.aspf === "s") $("dm-opt").open = true;
    } else if (t === "spf") {
      var inc = Array.isArray(s.inc) ? s.inc : [];
      [].forEach.call(root.querySelectorAll('input[name="sp-inc"]'), function (x) { x.checked = inc.indexOf(x.value) >= 0; });
      $("sp-hub").value = str(s.hub, 120); $("sp-other").value = str(s.other, 1200); $("sp-ip").value = str(s.ip, 1200);
      $("sp-a").checked = s.a === true; $("sp-mx").checked = s.mx === true; setRadio("sp-all", s.all === "-" ? "-" : "~");
      if ($("sp-more").querySelector("input:checked")) $("sp-more").open = true;
      if (s.ip || s.other || s.a === true || s.mx === true || s.all === "-") $("sp-opt").open = true;
    } else {
      $("dk-sel").value = str(s.sel, 63) || "s1"; setRadio("dk-bits", +s.bits === 1024 ? "1024" : "2048");
    }
  }
  function sync() {
    var p = radio("dm-p"), r = $("dm-pct");
    $("dm-pct-o").textContent = r.value + "%";
    r.disabled = p === "none";
    $("dm-pct-h").textContent = p === "none" ? "Only applies to quarantine and reject." : "Share of failing mail the policy covers. The rest gets the next softer policy.";
    $("dm-p-h").textContent = PHELP[p] || "";
    var hub = root.querySelector('input[name="sp-inc"][value="hubspot"]');
    $("sp-hub-f").hidden = !(hub && hub.checked);
  }

  /* ---------- record builders ---------- */
  function addrs(raw, tag, notes) {
    var out = [];
    list(raw).forEach(function (m) {
      m = m.replace(/^mailto:/i, "");
      if (!validEmail(m)) { notes.push(note("warn", "Left out “" + e(m.slice(0, 60)) + "” from " + tag + " because it is not an email address.")); return; }
      if (out.map(function (x) { return x.toLowerCase(); }).indexOf(m.toLowerCase()) < 0) out.push(m);
    });
    return out;
  }
  function buildDmarc(s) {
    var t = [["v", "DMARC1"], ["p", s.p]], notes = [];
    if (s.sp && s.sp !== s.p) t.push(["sp", s.sp]);
    if (s.p !== "none" && s.pct < 100) t.push(["pct", String(s.pct)]);
    var rua = addrs(s.rua, "rua", notes), ruf = addrs(s.ruf, "ruf", notes);
    if (rua.length) t.push(["rua", rua.map(function (a) { return "mailto:" + a; }).join(",")]);
    if (ruf.length) t.push(["ruf", ruf.map(function (a) { return "mailto:" + a; }).join(",")]);
    if (s.adkim === "s") t.push(["adkim", "s"]);
    if (s.aspf === "s") t.push(["aspf", "s"]);
    if (ruf.length && s.fo) t.push(["fo", s.fo]);
    if (dom) {
      var seen = {};
      rua.concat(ruf).forEach(function (a) {
        var md = a.split("@")[1].toLowerCase();
        if (seen[md] || orgOf(md) === orgOf(dom)) return;
        seen[md] = 1;
        notes.push(note("info", "Reports go to another domain, <b>" + e(md) + "</b>. It must publish a TXT record <b>v=DMARC1</b> at <b>" + e(dom + "._report._dmarc." + md) + "</b> to accept them. Report services usually do this for you."));
      });
    }
    if (PUB.dmarc && PUB.dmarc.recs && PUB.dmarc.recs.length > 1) notes.unshift(note("fail", e(dom) + " publishes " + PUB.dmarc.recs.length + " DMARC records now. Receivers ignore DMARC when there is more than one, so keep only this one."));
    if (!rua.length) notes.push(note("info", "Add an address in <b>rua</b> to get daily reports. Without them you can’t see who sends mail as your domain."));
    else if (s.p === "none") notes.push(note("info", "<b>p=none</b> only watches. Once reports show all your real senders passing, move to quarantine, then reject."));
    var act = { none: "deliver mail that fails DMARC as usual", quarantine: "send mail that fails DMARC to spam", reject: "refuse mail that fails DMARC" }[s.p];
    var say = "Receivers will <b>" + act + "</b>" + (s.p !== "none" && s.pct < 100 ? " for <b>" + s.pct + "%</b> of it" : "") + ".";
    if (s.sp && s.sp !== s.p) say += " Subdomains get <b>" + e(s.sp) + "</b>.";
    say += rua.length ? " Daily reports go to <b>" + e(rua.join(", ")) + "</b>." : " No reports will be sent.";
    return { title: "DMARC record", host: "_dmarc", value: t.map(function (x) { return x[0] + "=" + x[1]; }).join("; "), toks: t, say: say, notes: notes, s: worst(notes, "pass") };
  }
  function buildSpf(s) {
    var ips = [], am = [], incs = [], raw = [], notes = [], extra = 0;
    list(s.ip).forEach(function (x) {
      if (ip4(x)) ips.push(["ip4", x]);
      else if (ip6(x)) ips.push(["ip6", x.toLowerCase()]);
      else notes.push(note("warn", "Left out “" + e(x.slice(0, 60)) + "” because it is not an IPv4 or IPv6 address."));
    });
    if (s.a) { am.push(["a", ""]); extra++; }
    if (s.mx) { am.push(["mx", ""]); extra++; }
    s.inc.forEach(function (k) { if (SERVICES[k]) incs.push(SERVICES[k][0]); });
    if (s.inc.indexOf("hubspot") >= 0) {
      var hh = normalize(String(s.hub).replace(/^include:/i, ""));
      if (validHost(hh)) incs.push(hh);
      else notes.push(note("warn", "Add your HubSpot include. HubSpot gives each account its own, such as 1234567.spf03.hubspotemail.net, on its email sending domain settings page."));
    }
    list(s.other).forEach(function (x0) {
      var x = x0.replace(/\.$/, ""), lx = x.toLowerCase();
      var m = lx.match(/^(include:|redirect=)?([a-z0-9_.-]+\.[a-z0-9-]{2,})$/);
      if (m && validHost(m[2])) {
        if (m[1] === "redirect=") notes.push(note("info", "<b>redirect=" + e(m[2]) + "</b> is added as include:" + e(m[2]) + ", so this record keeps its own ending."));
        incs.push(m[2]); return;
      }
      var r = lx.match(/^([+\-~?]?)(a|mx|exists|ptr)([:\/].*)?$/);
      if (r) {
        var rest = r[3] || "";
        raw.push(rest.charAt(0) === ":" ? [r[1] + r[2], rest.slice(1)] : [r[1] + r[2] + rest, ""]);
        extra++;
        if (r[2] === "ptr") notes.push(note("warn", "<b>ptr</b> is slow and discouraged by the SPF standard. Use ip4, ip6 or include instead."));
        return;
      }
      notes.push(note("warn", "Left out “" + e(x0.slice(0, 60)) + "” because it is not a domain or an SPF mechanism."));
    });
    incs = incs.filter(function (h, i) { return incs.indexOf(h) === i; });
    var t = [["v", "spf1"]].concat(ips, am, incs.map(function (h) { return ["include", h]; }), raw, [[s.all + "all", ""]]);
    var value = t.map(function (x) { return x[0] === "v" ? "v=spf1" : x[1] ? x[0] + ":" + x[1] : x[0]; }).join(" ");
    var n = t.length - 2;
    if (!n) notes.push(note("warn", "Pick at least one sender. A record with only " + s.all + "all says this domain sends no email at all."));
    if (value.length > 255) notes.push(note("info", "This record is " + value.length + " characters. One TXT string holds 255, so some DNS hosts need the split value. Most split it for you."));
    if (PUB.spf && PUB.spf.recs && PUB.spf.recs.length > 1) notes.unshift(note("fail", e(dom) + " publishes " + PUB.spf.recs.length + " SPF records now. Two or more make SPF fail, so replace them all with this one."));
    var say = n ? "Receivers will accept mail from <b>" + n + " listed source" + (n === 1 ? "" : "s") + "</b> and treat everything else as <b>" + (s.all === "-" ? "a fail (-all)" : "a soft fail (~all)") + "</b>." : "This record says the domain sends <b>no email at all</b>.";
    return { title: "SPF record", host: "@", value: value, toks: t, say: say, notes: notes, incs: incs, extra: extra, s: worst(notes, "pass") };
  }
  function buildDkim(s) {
    var sel = selName(), notes = [];
    if (!sel) notes.push(note("warn", "A selector uses letters, digits, dots and hyphens only. We use s1 until it is valid."));
    sel = sel || "s1";
    if (!KEY) return { title: "DKIM record", host: sel + "._domainkey", value: "", toks: [["v", "DKIM1"], ["k", "rsa"], ["p", null]], say: "Generate a key pair. The public key goes in this DNS record. The private key goes to the server or tool that signs your mail.", notes: notes, s: "info", empty: true };
    if (KEY.bits !== s.bits) notes.push(note("info", "This key is " + KEY.bits + "-bit. Generate a new pair to switch to " + s.bits + "-bit."));
    if (KEY.bits === 1024) notes.push(note("info", "1024-bit keys still work, but 2048 is the current standard. Use 1024 only if your DNS host can’t store long TXT values."));
    return { title: "DKIM record", host: sel + "._domainkey", value: "v=DKIM1; k=rsa; p=" + KEY.p, toks: [["v", "DKIM1"], ["k", "rsa"], ["p", KEY.p]], say: "Receivers will use this <b>" + KEY.bits + "-bit</b> public key to check mail signed with selector <b>" + e(sel) + "</b>. The private key stays with the server that signs your mail.", notes: notes, s: worst(notes, "pass") };
  }
  function worst(notes, base) { return notes.reduce(function (a, n) { return RANK[n.s] > RANK[a] ? n.s : a; }, base); }
  function build() {
    var s = readState(tab), r = tab === "dmarc" ? buildDmarc(s) : tab === "spf" ? buildSpf(s) : buildDkim(s);
    r.split = r.value.length > 255;
    return r;
  }

  /* ---------- plain-English parts ---------- */
  function tokText(x, full) {
    var k = x[0], v = x[1];
    if (tab === "spf") return k === "v" ? "v=spf1" : v ? k + ":" + v : k;
    return k + "=" + (v == null ? "" : k === "p" && tab === "dkim" && !full ? short(v) : v);
  }
  function partHtml(x, isNew) {
    var tip = partFor(x[0], x[1]);
    return '<span class="t-part' + (isNew ? " is-new" : "") + '"' + (tip ? ' tabindex="0" data-tip="' + e(tip) + '"' : "") + ">" + e(tokText(x, true)) + "</span>";
  }
  function partFor(k, v) {
    if (tab === "dmarc") return {
      v: "Marks this TXT record as DMARC. It must come first.",
      p: { none: "Monitor only. Failing mail is delivered as usual.", quarantine: "Failing mail goes to spam.", reject: "Failing mail is refused." }[v],
      sp: "Policy for subdomains, such as news." + (dom || "yourcompany.com") + ".",
      pct: "Share of failing mail the policy covers.",
      rua: "Where receivers send daily aggregate reports.",
      ruf: "Where receivers send failure reports for single messages. Few receivers send them.",
      adkim: "DKIM alignment. s means the signing domain must match exactly.",
      aspf: "SPF alignment. s means the sending domain must match exactly.",
      fo: "When to send failure reports."
    }[k] || "";
    if (tab === "spf") {
      if (k === "v") return "Marks this TXT record as SPF. It must come first.";
      if (k === "ip4" || k === "ip6") return "Allows this address or range. Uses no DNS lookups.";
      if (k === "include") { var key = HOST2KEY[v]; return (key ? SERVICES[key][1] + ". " : "") + "Allows every server that " + v + " lists in its own SPF record. Uses 1 lookup, plus any inside it."; }
      if (/^[+\-~?]?a(\/|$)/.test(k)) return "Allows the IP addresses in " + (v || "this domain") + "’s A record. Uses 1 lookup.";
      if (/^[+\-~?]?mx(\/|$)/.test(k)) return "Allows " + (v || "this domain") + "’s mail servers. Uses 1 lookup.";
      if (/exists$/.test(k)) return "Passes when this name has an A record. Uses 1 lookup.";
      if (/ptr$/.test(k)) return "Checks the sender’s reverse DNS. Slow and discouraged. Uses 1 lookup.";
      if (k === "~all") return "Everything not listed soft-fails. Receivers accept it but treat it as suspicious.";
      if (k === "-all") return "Everything not listed fails. Receivers may reject it.";
      return "";
    }
    return { v: "Marks this TXT record as DKIM.", k: "Key type. rsa is the standard.", p: v == null ? "Your public key goes here once you generate a pair." : "Your public key. Receivers use it to check your signatures." }[k] || "";
  }

  /* ---------- SPF lookup count, following includes inside includes ---------- */
  function walk(host, path) {
    if (path.indexOf(host) >= 0 || path.length > 9) return Promise.resolve({ n: 0, broken: [] });
    return B.txt(host).then(function (r) {
      var rec = r.list.filter(isSpf)[0];
      if (!rec) return { n: 0, broken: [host] };
      var n = 0, jobs = [], p2 = path.concat(host);
      rec.trim().split(/\s+/).slice(1).forEach(function (term) {
        var t = term.replace(/^[+\-~?]/, "").toLowerCase(), m = t.match(/^(?:include:|redirect=)(.+)$/);
        if (m) { n++; jobs.push(walk(m[1].replace(/\.$/, ""), p2)); }
        else if (/^(a|mx|ptr|exists)([:\/]|$)/.test(t)) n++;
      });
      return Promise.all(jobs).then(function (a) {
        var b = [];
        a.forEach(function (x) { n += x.n; b = b.concat(x.broken); });
        return { n: n, broken: b };
      });
    }, function () { return { n: 0, broken: [] }; });
  }
  function countSpf(r) {
    var key = r.incs.join(",") + "|" + r.extra;
    if (lk.key === key && lk.res) return Promise.resolve(lk.res);
    lk = { key: key, res: null };
    return Promise.all(r.incs.map(function (h) { return walk(h, []); })).then(function (a) {
      var res = { key: key, n: r.incs.length + r.extra, broken: [] };
      a.forEach(function (x) { res.n += x.n; res.broken = res.broken.concat(x.broken); });
      if (lk.key === key) lk.res = res;
      return res;
    });
  }
  function paintLookups(r, res) {
    if (tab !== "spf" || res.key !== lk.key) return;
    var n = res.n, s = n > 10 ? "fail" : n >= 9 ? "warn" : "pass", m = $("gn-meter");
    m.setAttribute("data-s", s);
    m.querySelector("span").style.width = Math.min(100, n * 10) + "%";
    $("gn-lk-t").innerHTML = "DNS lookups: <b>" + n + " of 10</b>, counting the includes inside your includes." + (n > 10 ? " That is over the limit, so SPF fails at receivers. Remove a sender or move one to a subdomain." : n >= 9 ? " One more include could break SPF." : "");
    var extra = res.broken.map(function (h) { return note("fail", "<b>include:" + e(h) + "</b> has no SPF record. Receivers treat that as an error, so check the spelling."); });
    $("gn-notes").innerHTML = r.notes.concat(extra).map(alertHtml).join("");
    paintStatus(extra.length ? "fail" : RANK[s] > RANK[r.s] ? s : r.s);
    cta(n);
  }

  /* ---------- render ---------- */
  function row(k, v, copy, cv, sub) {
    return '<div><span class="t-k">' + e(k) + '</span><span class="t-v">' + e(v) + (sub ? "<small>" + e(sub) + "</small>" : "") + "</span>" +
      (copy ? '<button type="button" class="t-copy" data-t-copy="' + e(cv == null ? v : cv) + '" data-t-done="' + e(k) + ' copied" aria-label="Copy ' + e(k.toLowerCase()) + '">' + B.icon("copy") + "Copy</button>" : "<span></span>") + "</div>";
  }
  function paintStatus(s) { $("gn-prev-s").innerHTML = B.badge(s, ST[s]); }
  var DEF = { pct: "100", adkim: "r", aspf: "r", fo: "0", ri: "86400", rf: "afrf" };
  function pairs(v) {
    v = String(v || "").trim();
    if (isSpf(v)) return v.split(/\s+/).map(function (x) { return { n: x.toLowerCase().replace(/^\+/, ""), t: x }; });
    var dm = isDmarc(v), out = v.split(";").map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) {
      var y = x.replace(/\s*=\s*/, "="), i = y.indexOf("=");
      return { n: i < 0 ? y.toLowerCase() : y.slice(0, i).toLowerCase() + "=" + (dm ? y.slice(i + 1).toLowerCase().replace(/\s*,\s*/g, ",") : y.slice(i + 1)), t: y };
    });
    if (!dm) return out;
    var pol = (out.filter(function (x) { return x.n.indexOf("p=") === 0; })[0] || { n: "p=" }).n.slice(2);
    return out.filter(function (x) { var i = x.n.indexOf("="), k = x.n.slice(0, i), val = x.n.slice(i + 1); return !(DEF[k] === val || (k === "sp" && val === pol)); });
  }
  function norm(v) { return pairs(v).map(function (x) { return x.n; }); }
  function same(a, b) { return norm(a).slice().sort().join("|") === norm(b).slice().sort().join("|"); }
  function exact(a, b) { var f = function (x) { return String(x).toLowerCase().replace(/\s+/g, "").replace(/;$/, ""); }; return f(a) === f(b); }
  function pubHtml(r, full) {
    var pub = PUB[tab];
    if (!dom || !pub) return "";
    var at = "<b>" + e(full) + "</b>";
    if (pub.loading) return alertHtml(note("info", "Reading what is published at " + at + " now\u2026"));
    if (pub.failed) return alertHtml(note("info", "Couldn\u2019t read the record at " + at + ". Use Check if it\u2019s live to try again."));
    if (!pub.value) return alertHtml(note("info", "Nothing is published at " + at + " yet. This record would be new."));
    if (r.empty) return alertHtml(note("info", "A key is already published at " + at + ". A new key replaces it, and mail signed with the old key fails DKIM until your server signs with the new one."));
    if (same(pub.value, r.value)) return alertHtml(note("pass", "Matches what is published at " + at + " now." + (exact(pub.value, r.value) ? "" : tab === "spf" ? " The published one lists the same parts in another order, which changes nothing." : " The published one also spells out some default values, which changes nothing.")));
    var A = pairs(pub.value), Bp = pairs(r.value), a = A.map(function (x) { return x.n; }), b = Bp.map(function (x) { return x.n; });
    var add = Bp.filter(function (x) { return a.indexOf(x.n) < 0; }).map(function (x) { return short(x.t); }), del = A.filter(function (x) { return b.indexOf(x.n) < 0; }).map(function (x) { return short(x.t); });
    return '<details class="t-cmp"><summary>Differs from what is published at ' + e(full) + '</summary><div class="t-v">' + e(pub.value) + '</div><p class="t-help">' +
      (add.length ? "Adds " + e(add.join(", ")) + ". " : "") + (del.length ? "Removes " + e(del.join(", ")) + "." : "") + "</p></details>";
  }
  function cta(n) {
    var s = readState(tab), t;
    if (tab === "dmarc") t = s.p === "none" ? "Moving past p=none? We run cold email on separate, warmed domains, so your main domain can go to reject safely." : "Sending cold email too? We run it on separate, warmed domains, so this policy keeps your main domain protected.";
    else if (tab === "spf") t = n > 10 ? "Over the 10-lookup limit? We move cold email to separate domains, so each SPF record stays short." : "Adding a cold email tool to this list? We set up separate outreach domains with SPF, DKIM and DMARC done right.";
    else t = "Need DKIM on dozens of inboxes? We set up signing and warmup for every outreach inbox before it sends a single email.";
    $("gn-cta-t").textContent = t;
  }
  function render(anim) {
    sync();
    var r = build(), ids = r.toks.map(function (x) { return x[0] + "=" + x[1]; }), prev = last[tab], full = fullName(r.host);
    last[tab] = ids;
    $("gn-prev-t").textContent = "Your " + NAME[tab] + " record" + (dom ? " for " + dom : "");
    paintStatus(r.s);
    var parts = r.toks.map(function (x, i) { return partHtml(x, anim && prev && prev.indexOf(ids[i]) < 0); }).join(tab === "spf" ? " " : "; ");
    var val = '<div><span class="t-k">Value</span><span class="t-v" id="gn-val">' + (r.empty ? '<span class="t-help">Generate a key pair to fill this in.</span>' : parts) + "</span>" +
      (r.empty ? "<span></span>" : '<button type="button" class="t-copy" data-t-copy="' + e(r.value) + '" data-t-done="Value copied" aria-label="Copy value">' + B.icon("copy") + "Copy</button>") + "</div>";
    $("gn-kv").innerHTML = row("Type", "TXT", false) + row("Host", r.host, true, null, full ? "Full name: " + full : "") + val +
      (r.split ? row("Split", Math.ceil(r.value.length / 255) + " quoted parts of up to 255 characters, for DNS hosts that need them", true, split255(r.value)) : "");
    $("gn-say").innerHTML = r.say;
    $("gn-notes").innerHTML = r.notes.map(alertHtml).join("");
    $("gn-pub").innerHTML = pubHtml(r, full);
    $("gn-copy").disabled = !!r.empty;
    $("gn-verify-l").textContent = verified && verified.tab === tab && verified.value === r.value ? verified.label : "Check if it\u2019s live";
    $("gn-lk").hidden = tab !== "spf";
    cta(null);
    if (tab === "spf") countSpf(r).then(function (res) { paintLookups(r, res); });
    clearTimeout(urlT);
    urlT = setTimeout(function () { B.setParams($("gn-custom").open ? { t: tab, d: dom || null, c: enc(readState(tab)) } : { d: dom || null }); }, 400);
  }
  function setTab(t, focus) {
    tab = TABS.indexOf(t) >= 0 ? t : "dmarc";
    TABS.forEach(function (k) {
      var b = $("gn-tab-" + k), on = k === tab;
      b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1;
      $("gn-p-" + k).hidden = !on;
    });
    if (focus) $("gn-tab-" + tab).focus();
  }

  /* ---------- published records ---------- */
  function ttlOf(r) { var a = r.answers.filter(function (x) { return x.type === 16; })[0]; return a ? a.TTL : null; }
  function loadPublished(fresh) {
    var o = { fresh: !!fresh }, sel = selName(), me = dom;
    PUB = { dmarc: { loading: true }, spf: { loading: true }, dkim: sel ? { loading: true } : null };
    render(false);
    function got(k, test) {
      return function (r) {
        if (me !== dom) return;
        var v = r.list.filter(test);
        PUB[k] = { value: v[0] || "", recs: v, ttl: ttlOf(r) };
        if (k === "spf" && r.status === 3) PUB.nx = true;
      };
    }
    function bad(k) { return function () { if (me === dom) PUB[k] = { failed: true }; }; }
    return Promise.all([
      B.txt("_dmarc." + dom, o).then(got("dmarc", isDmarc), bad("dmarc")),
      B.txt(dom, o).then(got("spf", isSpf), bad("spf")),
      sel ? B.txt(sel + "._domainkey." + dom, o).then(got("dkim", isDkim), bad("dkim")) : null
    ]);
  }
  function prefill() {
    if (PUB.dmarc && PUB.dmarc.value) {
      var t = tags(PUB.dmarc.value), un = function (x) { return String(x || "").replace(/mailto:/gi, "").replace(/!\d+[kmgt]?/gi, "").replace(/,/g, ", "); };
      applyState("dmarc", { p: t.p, sp: t.sp, pct: t.pct ? +t.pct : 100, rua: un(t.rua), ruf: un(t.ruf), adkim: t.adkim, aspf: t.aspf, fo: t.fo });
    }
    $("dm-rua").placeholder = "dmarc@" + (dom || "yourcompany.com");
    if (PUB.spf && PUB.spf.value) {
      var inc = [], other = [], ip = [], a = false, mx = false, all = "~", hub = "";
      PUB.spf.value.trim().split(/\s+/).slice(1).forEach(function (term) {
        var x = term.toLowerCase(), q = /^[+\-~?]/.test(x) ? x.charAt(0) : "", y = q ? x.slice(1) : x;
        if (y === "all") { all = q === "-" ? "-" : "~"; return; }
        if (y.indexOf("include:") === 0) {
          var h = y.slice(8).replace(/\.$/, "");
          if (HOST2KEY[h]) inc.push(HOST2KEY[h]); else if (/\.hubspotemail\.net$/.test(h)) { inc.push("hubspot"); hub = h; } else other.push(h);
          return;
        }
        if (/^ip[46]:/.test(y)) { ip.push(y.slice(4)); return; }
        if (y === "a" && !q) { a = true; return; }
        if (y === "mx" && !q) { mx = true; return; }
        if (y.indexOf("redirect=") === 0) { other.push(y.slice(9)); return; }
        other.push(term);
      });
      applyState("spf", { inc: inc, hub: hub, other: other.join("\n"), ip: ip.join("\n"), a: a, mx: mx, all: all });
    }
  }
  function verify() {
    if (!dom) { B.toast("Add your domain at the top first"); domIn.focus(); return; }
    var r = build();
    if (r.empty) { B.toast("Generate a key first"); return; }
    var full = fullName(r.host), lbl = $("gn-verify-l"), test = tab === "dmarc" ? isDmarc : tab === "spf" ? isSpf : isDkim;
    lbl.textContent = "Checking…";
    B.txt(full, { fresh: true }).then(function (res) {
      var found = res.list.filter(test), ok = found.length === 1 && same(found[0], r.value), ttl = ttlOf(res);
      PUB[tab] = { value: found[0] || "", recs: found, ttl: ttl };
      var label = ok ? "Live and matching" : found.length ? "Live, but different" : "Not live yet";
      verified = { tab: tab, value: r.value, label: label };
      var msg = ok ? NAME[tab] + " record is live at " + full + " and matches." :
        found.length ? "A different record is live at " + full + "." + (ttl ? " Resolvers can keep the old answer for up to " + Math.max(1, Math.round(ttl / 60)) + " min." : "") :
        "No " + NAME[tab] + " record at " + full + " yet. If you just added it, check again in a few minutes.";
      B.toast(label); live.textContent = msg;
      render(false);
      H.add({ k: tab + "|" + dom, tab: tab, d: dom, t: Date.now(), c: enc(readState(tab)), live: ok });
      paintRecent();
      B.track("tool_check", { tool_name: SLUG, action: "verify_" + tab, result: ok ? "match" : found.length ? "different" : "missing" });
    }, function () { lbl.textContent = "Check if it’s live"; B.toast("DNS lookup failed. Try again."); });
  }
  function dkimLookup() {
    clearTimeout(dkT);
    if (!dom) return;
    var sel = selName();
    PUB.dkim = sel ? { loading: true } : null;
    if (!sel) return;
    dkT = setTimeout(function () {
      B.txt(sel + "._domainkey." + dom).then(function (r) {
        if (selName() !== sel) return;
        var v = r.list.filter(isDkim); PUB.dkim = { value: v[0] || "", recs: v, ttl: ttlOf(r) };
        if (tab === "dkim") render(false);
      }, function () { if (selName() === sel) { PUB.dkim = { failed: true }; if (tab === "dkim") render(false); } });
    }, 600);
  }

  /* ---------- DKIM keys ---------- */
  function b64(buf) { var s = "", a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function genKey() {
    var subtle = w.crypto && w.crypto.subtle, bits = +(radio("dk-bits") || 2048), btn = $("dk-gen"), l = btn.querySelector(".t-go-l");
    if (!subtle) { B.toast("This browser can’t make keys. Try a current Chrome, Safari, Edge or Firefox."); return; }
    btn.setAttribute("aria-busy", "true"); l.textContent = "Generating…";
    subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])
      .then(function (pair) { return Promise.all([subtle.exportKey("spki", pair.publicKey), subtle.exportKey("pkcs8", pair.privateKey)]); })
      .then(function (parts) {
        var pem = "-----BEGIN PRIVATE KEY-----\n" + b64(parts[1]).match(/.{1,64}/g).join("\n") + "\n-----END PRIVATE KEY-----\n";
        KEY = { p: b64(parts[0]), pem: pem, bits: bits };
        btn.removeAttribute("aria-busy"); l.textContent = "Generate a new key pair";
        $("dk-priv").hidden = false; $("dk-pem").value = pem; $("dk-pem-copy").setAttribute("data-t-copy", pem);
        render(true); scramble();
        live.textContent = bits + "-bit key pair generated. The public key is in the record. The private key is below the button.";
        B.track("tool_use", { tool_name: SLUG, action: "dkim_key", bits: bits });
      }, function () { btn.removeAttribute("aria-busy"); l.textContent = "Generate key pair"; B.toast("Key generation failed. Try again."); });
  }
  function scramble() {
    var v = $("gn-val"), tok = v && v.lastElementChild;
    if (!tok || B.reduced()) return;
    var fin = tok.textContent, abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", n = 0;
    (function step() {
      if (++n > 12) { tok.textContent = fin; return; }
      var s = "p="; for (var i = 2; i < fin.length; i++) s += abc.charAt(Math.random() * 64 | 0);
      tok.textContent = s; setTimeout(step, 40);
    })();
  }

  /* ---------- history, report ---------- */
  function paintRecent() {
    var el = $("gn-recent"), rec = H.recent(5);
    if (!rec.length) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    el.innerHTML = "<span>Recent:</span>" + rec.map(function (x) {
      return '<button type="button" class="t-lnk" data-restore="' + e(x.k) + '" title="Saved ' + e(B.ago(x.t)) + '">' + e(NAME[x.tab] || "") + (x.d ? " for " + e(x.d) : "") + "</button>";
    }).join("") + '<button type="button" class="t-lnk" data-act="clear">Clear</button>';
  }
  function remember() { H.add({ k: tab + "|" + dom, tab: tab, d: dom, t: Date.now(), c: enc(readState(tab)) }); paintRecent(); }
  function restore(k) {
    var x = H.all().filter(function (y) { return y.k === k; })[0];
    if (!x) return;
    $("gn-more").hidden = false; $("gn-custom").open = true; setTab(x.tab); applyState(x.tab, dec(x.c));
    var nd = x.d && validHost(x.d) ? x.d : "";
    if (nd !== dom) { dom = nd; domIn.value = nd; PUB = {}; verified = null; err.hidden = true; }
    render(false);
    if (dom) loadPublished(false).then(function () { render(false); });
    reveal();
  }
  function report() {
    var r = build(), full = fullName(r.host);
    var out = [r.title + (dom ? " for " + dom : ""), "", "Type: TXT", "Host: " + r.host + (full ? " (full name: " + full + ")" : ""), "Value: " + r.value];
    if (r.split) out.push("Split value for DNS hosts that need 255-character strings: " + split255(r.value));
    out.push("", "What it tells receivers: " + plain(r.say));
    r.notes.forEach(function (n) { out.push("Note: " + plain(n.h)); });
    out.push("", "Built with the free Be Leaded record generator: " + PAGE);
    return out.join("\n");
  }
  function reveal() {
    var top = root.getBoundingClientRect().top;
    if (top > w.innerHeight * 0.55 || top < 0) root.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" });
  }
  function load(raw) {
    var v = normalize(raw);
    err.hidden = true;
    if (!v) { dom = ""; PUB = {}; verified = null; render(false); return; }
    if (!validHost(v)) { err.textContent = "“" + String(raw).trim().slice(0, 80) + "” isn’t a valid domain. Try something like yourcompany.com."; err.hidden = false; domIn.focus(); return; }
    dom = v; domIn.value = v; verified = null;
    go.setAttribute("aria-busy", "true");
    loadPublished(true).then(function () {
      go.removeAttribute("aria-busy");
      if (PUB.nx) { err.textContent = v + " doesn’t exist in DNS. Check the spelling."; err.hidden = false; }
      prefill(); render(false);
      var got = ["dmarc", "spf"].filter(function (k) { return PUB[k] && PUB[k].value; }).map(function (k) { return NAME[k]; });
      live.textContent = got.length ? "Loaded the " + got.join(" and ") + " records published on " + v + "." : "No DMARC or SPF record is published on " + v + " yet.";
      B.track("tool_check", { tool_name: SLUG, action: "load" });
      reveal();
    });
  }

  /* ---------- one-click mode: type a domain, get every record ---------- */
  var JPATH = "/tools/assets/tools-journey.js?v=20261217a", autoRun = 0;
  var MXP = [[/(^|\.)(google|googlemail)\.com$/, "google", "Google Workspace"], [/(\.mail\.protection\.outlook\.com|\.mx\.microsoft)$/, "microsoft", "Microsoft 365"], [/(^|\.)zoho(mail)?\.[a-z.]+$/, "zoho", "Zoho Mail"], [/(^|\.)protonmail\.ch$/, "proton", "Proton Mail"], [/(^|\.)messagingengine\.com$/, "fastmail", "Fastmail"], [/(^|\.)secureserver\.net$/, "godaddy", "GoDaddy email"]];
  var DKSEL = ["google", "selector1", "selector2", "default", "s1", "s2", "k1", "dkim", "mail", "zmail", "fm1", "protonmail", "smtp", "mandrill", "litesrv", "brevo1", "mailjet", "pm"];
  var DKHOW = {
    google: "In the Google Admin console, open Apps, Google Workspace, Gmail, Authenticate email. Generate a record, publish it at the host it shows, then press Start authentication.",
    microsoft: "In the Microsoft Defender portal, open Email and collaboration, Policies, Email authentication settings, DKIM. Pick the domain, create the keys, publish the two CNAME records it shows, then turn signing on.",
    zoho: "In the Zoho Mail admin console, open Domains, pick the domain, then Email configuration, DKIM. Add a selector, publish the TXT record it shows, then verify.",
    other: "Your email provider makes the DKIM key. Find DKIM in its admin settings, publish the record it gives you, then turn signing on. Or generate your own key under Customize."
  };
  function mxProvider(o) {
    return B.dns(dom, "MX", o).then(function (r) {
      var hosts = r.answers.filter(function (a) { return a.type === 15; }).map(function (a) { return String(a.data).split(/\s+/).pop().replace(/\.$/, "").toLowerCase(); });
      for (var i = 0; i < MXP.length; i++) if (hosts.some(function (h) { return MXP[i][0].test(h); })) return { key: MXP[i][1], name: MXP[i][2], n: hosts.length };
      return { key: "", name: hosts.length ? "Custom mail servers" : "", n: hosts.length };
    }, function () { return { key: "", name: "", n: 0 }; });
  }
  function dkimFind(o) {
    function key(s) { return B.txt(s + "._domainkey." + dom, o).then(function (r) { var k = r.list.filter(function (x) { return /(^|;)\s*p\s*=\s*[A-Za-z0-9+/]{20,}/.test(x); })[0]; return k ? k.replace(/\s+/g, "") : ""; }, function () { return ""; }); }
    var canary = "bl" + Math.random().toString(36).slice(2, 9);
    return Promise.all([key(canary)].concat(DKSEL.map(key))).then(function (a) {
      var wild = a[0];
      return DKSEL.filter(function (s, i) { return a[i + 1] && a[i + 1] !== wild; });
    });
  }
  function recCard(name, st, tag, say, host, value, note) {
    var full = host === "@" ? dom : host + "." + dom;
    return '<div class="t-rc t-in"><div class="t-rc-h"><h3>' + e(name) + " " + B.tip(TIPS[name], name) + "</h3>" + B.badge(st, tag) + "</div>" +
      '<p class="t-say">' + say + "</p>" +
      (value ? '<div class="t-kv">' + row("Type", "TXT", false) + row("Host", host, true, null, "Full name: " + full) + row("Value", value, true) + "</div>" : "") +
      (note ? alertHtml(note) : "") + "</div>";
  }
  var TIPS = {
    SPF: "SPF lists the servers allowed to send email for your domain. A domain can have only one SPF record.",
    DMARC: "DMARC tells receivers what to do with mail that fails SPF and DKIM, and where to send daily reports.",
    DKIM: "DKIM signs every email with a key. The public half lives in your DNS so receivers can check the signature."
  };
  function auto(raw) {
    var v = normalize(raw);
    err.hidden = true;
    if (!validHost(v)) { err.textContent = v ? "\u201C" + String(raw).trim().slice(0, 80) + "\u201D isn\u2019t a valid domain. Try something like yourcompany.com." : "Enter your domain, such as yourcompany.com."; err.hidden = false; domIn.focus(); return; }
    var me = ++autoRun, o = { fresh: true };
    dom = v; domIn.value = v; verified = null;
    go.setAttribute("aria-busy", "true");
    var box = $("gn-auto"); box.hidden = false; $("gn-more").hidden = false;
    $("gn-auto-h").textContent = "Records for " + dom;
    $("gn-auto-sub").textContent = "Reading what " + dom + " publishes now\u2026";
    $("gn-recs").innerHTML = "";
    var top = box.getBoundingClientRect().top;
    if (top > w.innerHeight * 0.55 || top < 0) box.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" });
    var stageP = B.load(JPATH).then(function () {
      if (!w.BLTJourney) return null;
      var st = w.BLTJourney.mount($("gn-stage"), { cap: "Your email from " + dom + " today, before any changes", from: dom.length > 18 ? "Your email" : dom, gates: [{ k: "spf", label: "SPF" }, { k: "dkim", label: "DKIM" }, { k: "dmarc", label: "DMARC" }], bins: [{ k: "inbox", label: "Inbox", tone: "pass", icon: "check" }, { k: "risk", label: "Inbox, at risk", tone: "warn", icon: "warn" }, { k: "spam", label: "Spam", tone: "warn", icon: "warn" }, { k: "rejected", label: "Rejected", tone: "fail", icon: "x" }] });
      st.wait(); return st;
    }, function () { return null; });
    Promise.all([loadPublished(true), mxProvider(o), dkimFind(o)]).then(function (res) {
      if (me !== autoRun) return;
      go.removeAttribute("aria-busy");
      var prov = res[1], keys = res[2], pubS = PUB.spf || {}, pubD = PUB.dmarc || {};
      prefill();
      var cards = [], states = {}, spfOk, dmOk, dkOk = keys.length > 0;
      // SPF
      if (pubS.recs && pubS.recs.length > 1) {
        var r1 = buildSpf(readState("spf"));
        cards.push(recCard("SPF", "fail", "Replace", "You publish " + pubS.recs.length + " SPF records, and two or more make SPF fail. Replace them all with this one.", "@", r1.value));
        states.spf = { s: "fail", note: "Broken" }; spfOk = false;
      } else if (pubS.value && /^v=spf1\s+[-~?]?all\s*$/i.test(pubS.value.trim())) {
        if (prov.key) applyState("spf", { inc: [prov.key], all: "~" });
        cards.push(recCard("SPF", "warn", "Update", "Your SPF record allows no senders, so it says this domain sends no email." + (prov.key ? " Your mail is hosted by <b>" + e(prov.name) + "</b>, so this record allows it." : " If the domain does send email, tick its senders under Customize."), "@", prov.key ? buildSpf(readState("spf")).value : pubS.value));
        states.spf = { s: "warn", note: "No senders" }; spfOk = !prov.key;
      } else if (pubS.value) {
        cards.push(recCard("SPF", "pass", "Keep", "Your SPF record works. Keep it, and add any new sending tool to this same record.", "@", pubS.value));
        states.spf = { s: "pass" }; spfOk = true;
      } else if (prov.key) {
        applyState("spf", { inc: [prov.key], all: "~" });
        var r3 = buildSpf(readState("spf"));
        cards.push(recCard("SPF", "fail", "Add this", "No SPF record yet. Your mail is hosted by <b>" + e(prov.name) + "</b>, so this record allows it. Add other sending tools under Customize.", "@", r3.value));
        states.spf = { s: "fail", note: "Missing" }; spfOk = false;
      } else {
        cards.push(recCard("SPF", "warn", "Pick senders", "No SPF record, and we couldn\u2019t tell which service sends your email. Open Customize and tick it.", "@", "", null));
        states.spf = { s: "fail", note: "Missing" }; spfOk = false;
      }
      // DMARC
      var dmT = tags(pubD.value || "");
      if (pubD.recs && pubD.recs.length > 1) {
        cards.push(recCard("DMARC", "fail", "Replace", "You publish " + pubD.recs.length + " DMARC records. Receivers ignore DMARC when there is more than one. Keep only this one.", "_dmarc", buildDmarc(readState("dmarc")).value));
        states.dmarc = { s: "fail", note: "Broken" }; dmOk = false;
      } else if (!pubD.value) {
        applyState("dmarc", { p: "none", rua: "dmarc@" + dom });
        cards.push(recCard("DMARC", "fail", "Add this", "No DMARC record yet. This one starts in monitor mode, so nothing gets blocked while daily reports show who sends as you.", "_dmarc", buildDmarc(readState("dmarc")).value, note("info", "Create the mailbox <b>dmarc@" + e(dom) + "</b> for the reports, or change the address under Customize.")));
        states.dmarc = { s: "fail", note: "Missing" }; dmOk = false;
      } else if (/^none$/i.test(dmT.p || "")) {
        cards.push(recCard("DMARC", "warn", "Next step", "Your DMARC record only monitors (p=none). Once reports show all your real senders passing, change it to quarantine.", "_dmarc", pubD.value));
        states.dmarc = { s: "warn", note: "Monitor only" }; dmOk = true;
      } else {
        cards.push(recCard("DMARC", "pass", "Keep", "Your DMARC policy is <b>p=" + e(dmT.p || "") + "</b>. Keep it.", "_dmarc", pubD.value));
        states.dmarc = { s: "pass" }; dmOk = true;
      }
      // DKIM
      if (dkOk) {
        cards.push(recCard("DKIM", "pass", "On", "DKIM is on. We found a key at selector <b>" + e(keys.join(", ")) + "</b>. Nothing to add.", "", "", null));
        states.dkim = { s: "pass" };
      } else {
        cards.push(recCard("DKIM", "fail", "Turn on", e(DKHOW[prov.key] || DKHOW.other), "", "", null));
        states.dkim = { s: "warn", note: "Not found" };
      }
      $("gn-recs").innerHTML = cards.join("");
      var lane = !spfOk && !dkOk ? "rejected" : !dmOk ? "spam" : (!spfOk || !dkOk) ? "risk" : "inbox";
      var todo = cards.filter(function (c) { return !/data-s="pass"/.test(c); }).length;
      $("gn-auto-sub").textContent = todo ? todo + (todo === 1 ? " record needs" : " records need") + " work. Copy each value into your DNS host, then check again." : "All three records are in place.";
      render(false);
      stageP.then(function (st) { if (st && me === autoRun) st.play(states, lane); });
      remember();
      live.textContent = $("gn-auto-sub").textContent;
      B.track("tool_check", { tool_name: SLUG, action: "auto", outcome: lane });
    });
  }

  /* ---------- events ---------- */
  root.addEventListener("input", function (ev) {
    if (!ev.target.closest(".t-panel")) return;
    if (ev.target.id === "dk-sel") dkimLookup();
    render(true);
  });
  form.addEventListener("submit", function (ev) { ev.preventDefault(); auto(domIn.value); });
  form.addEventListener("focusin", function () { B.load(JPATH); }, { once: true });
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-act],[data-restore],[data-try],.t-tab,#dk-gen,#dk-pem-dl");
    if (!t || !(root.contains(t) || form.contains(t))) return;
    if (t.classList.contains("t-tab")) { setTab(t.id.replace("gn-tab-", "")); render(false); return; }
    if (t.id === "dk-gen") { genKey(); return; }
    if (t.id === "dk-pem-dl") { if (KEY) B.download("dkim-" + (selName() || "s1") + "-private.pem", KEY.pem, "application/x-pem-file"); return; }
    if (t.hasAttribute("data-try")) { domIn.value = t.getAttribute("data-try"); auto(domIn.value); return; }
    if (t.hasAttribute("data-restore")) { restore(t.getAttribute("data-restore")); return; }
    var a = t.getAttribute("data-act"), r;
    if (a === "clear") { H.clear(); paintRecent(); B.toast("History cleared"); return; }
    if (a === "verify") { verify(); return; }
    if (a === "hand") {
      $("gn-more").hidden = false; $("gn-custom").open = true; render(false);
      $("gn-custom").scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" });
      return;
    }
    r = build();
    if (a === "copy" && !r.empty) {
      B.copy(r.value).then(function (ok) { B.toast(ok ? NAME[tab] + " record copied" : "Copy failed. Select the value and copy it."); });
      remember(); B.track("tool_use", { tool_name: SLUG, action: "copy_" + tab });
    } else if (a === "share") {
      B.copy(PAGE + "?t=" + tab + (dom ? "&d=" + encodeURIComponent(dom) : "") + "&c=" + enc(readState(tab))).then(function (ok) { B.toast(ok ? "Share link copied" : "Copy failed"); });
    } else if (a === "download" && !r.empty) {
      B.download(tab + "-record" + (dom ? "-" + dom : "") + ".txt", report()); remember();
    }
  });
  $("gn-tabs").addEventListener("keydown", function (ev) {
    var i = TABS.indexOf(tab), k = ev.key, n = k === "ArrowRight" ? (i + 1) % 3 : k === "ArrowLeft" ? (i + 2) % 3 : k === "Home" ? 0 : k === "End" ? 2 : -1;
    if (n < 0) return;
    ev.preventDefault(); setTab(TABS[n], true); render(false);
  });

  /* ---------- start ---------- */
  var q = B.params(), qd = normalize(q.get("d") || q.get("domain") || ""), qc = dec(q.get("c") || "");
  paintRecent();
  setTab(q.get("t"));
  if (qc) applyState(tab, qc);
  if (qd && validHost(qd)) { dom = qd; domIn.value = qd; }
  $("dm-rua").placeholder = "dmarc@" + (dom || "yourcompany.com");
  render(false);
  if (qc) { $("gn-more").hidden = false; $("gn-custom").open = true; if (dom) loadPublished(false).then(function () { render(false); }); }
  else if (dom) auto(dom);
})(window, document);
