/* Email deliverability checker: SPF, DKIM, DMARC, MX and BIMI, read from public DNS in the browser. */
(function (w, d) {
  "use strict";
  var B = w.BLT;
  var $ = function (id) { return d.getElementById(id); };
  var form = $("dc-form");
  if (!B || !form) return;

  var MODE = ($("dc") && $("dc").getAttribute("data-mode")) === "setup" ? "setup" : "deliver";
  var SLUG = MODE === "setup" ? "inbox-setup-checker" : "email-deliverability-checker";
  var JPATH = "/tools/assets/tools-journey.js?v=20261217a";
  var PAGE = "https://www.beleaded.com/tools/" + SLUG + "/";
  var input = $("dc-domain"), selIn = $("dc-sel"), err = $("dc-err"), out = $("dc-out"), recentEl = $("dc-recent"), live = $("dc-live"), go = $("dc-go");
  var H = B.hist(MODE === "setup" ? "setup" : "deliverability");
  var ORDER = ["spf", "dkim", "dmarc", "mx", "bimi"];
  var NAME = { spf: "SPF", dkim: "DKIM", dmarc: "DMARC", mx: "MX", bimi: "BIMI" };
  var SUB = { spf: "Who may send email for this domain", dkim: "A signature that proves mail was not altered", dmarc: "The policy that ties SPF and DKIM together", mx: "Where replies to this domain are delivered", bimi: "Optional brand logo in supporting inboxes" };
  var LABEL = { pass: "Pass", warn: "Warning", fail: "Fail", info: "Optional", wait: "Checking" };
  var SELECTORS = ["google", "selector1", "selector2", "default", "dkim", "mail", "k1", "k2", "k3", "s1", "s2", "smtp", "mandrill", "mxvault", "zmail", "zoho", "protonmail", "protonmail2", "protonmail3", "fm1", "fm2", "fm3", "litesrv", "ml", "kl", "kl2", "brevo1", "brevo2", "ctct1", "ctct2", "everlytickey1", "everlytickey2", "mailjet", "sig1", "pm"];
  var PROVIDERS = [
    { name: "Google Workspace", re: /(^|\.)(google|googlemail)\.com$/, sel: ["google"], spf: "include:_spf.google.com", dkim: "In the Google Admin console, open Apps, Google Workspace, Gmail, Authenticate email. Generate a 2048-bit key, publish the TXT record it shows, then click Start authentication." },
    { name: "Microsoft 365", re: /(\.mail\.protection\.outlook\.com|\.mx\.microsoft)$/, sel: ["selector1", "selector2"], spf: "include:spf.protection.outlook.com", dkim: "In the Microsoft Defender portal, open Email and collaboration, Policies and rules, Threat policies, Email authentication settings, DKIM. Publish the two CNAME records it lists, then turn signing on." },
    { name: "Zoho Mail", re: /(^|\.)zoho(mail)?\.(com|eu|in|jp|com\.au|com\.cn)$/, sel: ["zmail", "zoho"], spf: "include:zohomail.com", dkim: "In the Zoho Mail Admin Console, open Domains, choose this domain, then Email configuration, DKIM. Add a selector, publish the TXT record, then verify it." },
    { name: "Proton Mail", re: /(^|\.)protonmail\.ch$/, sel: ["protonmail", "protonmail2", "protonmail3"], spf: "include:_spf.protonmail.ch", dkim: "In Proton Mail settings, open Domain names, choose this domain and publish the three DKIM CNAME records it lists." },
    { name: "Fastmail", re: /(^|\.)messagingengine\.com$/, sel: ["fm1", "fm2", "fm3"], spf: "include:spf.messagingengine.com", dkim: "In Fastmail settings, open Domains and publish the three DKIM CNAME records it lists." }
  ];
  var SL2 = /\.(co|com|net|org|ac|gov|ltd|plc|me|edu)\.(uk|au|nz|za|br|mx|in|jp|sg|tr|pk|cn|hk|kr|il|ar|co|my|ph|vn|ng|ke|sa|eg|id|tw|th)$/;
  var cur = null, run = 0, stage = null, stageReady = null;

  /* ---------- input ---------- */
  function normalize(raw) {
    var s = String(raw || "").trim().toLowerCase().replace(/^mailto:/, "");
    if (s.indexOf("@") >= 0 && !/^[a-z]+:\/\//.test(s)) s = s.slice(s.lastIndexOf("@") + 1);
    s = s.replace(/^[a-z]+:\/\//, "").split(/[/?#\s]/)[0].replace(/:\d+$/, "").replace(/\.+$/, "").replace(/^www\./, "");
    try { s = new URL("http://" + s).hostname; } catch (e) {}
    return s;
  }
  function valid(s) { return /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(s); }
  function orgOf(dom) {
    var parts = dom.split(".");
    if (parts.length <= 2) return dom;
    return parts.slice(SL2.test(dom) ? -3 : -2).join(".");
  }
  function tags(s) {
    var o = {};
    String(s).split(";").forEach(function (p) { var i = p.indexOf("="); if (i > 0) o[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).trim(); });
    return o;
  }
  function isSpf(t) { return /^v=spf1(\s|$)/i.test(String(t).trim()); }
  function isDmarc(t) { return /^v\s*=\s*dmarc1\s*(;|$)/i.test(String(t).trim()); }

  /* ---------- checks ---------- */
  function checkMx(dom, o) {
    return B.dns(dom, "MX", o).then(function (r) {
      var mx = r.answers.filter(function (a) { return a.type === 15; }).map(function (a) {
        var p = String(a.data).trim().split(/\s+/); return { pref: +p[0], host: String(p[1] || "").replace(/\.$/, "").toLowerCase() };
      }).sort(function (a, b) { return a.pref - b.pref; });
      var res = { id: "mx", nx: r.status === 3, src: r.src, mx: mx, found: mx.map(function (m) { return m.pref + " " + (m.host || "."); }) };
      if (r.status === 3) return fill(res, "fail", "This domain does not exist in DNS.", "Missing", "A domain that does not resolve cannot send or receive email.", ["Check the spelling, or register the domain before you send from it."]);
      if (!mx.length) return fill(res, "fail", "No MX records. Replies to this domain have nowhere to go.", "Missing", "MX records tell other servers where to deliver mail for this domain. Without them, every reply to your outreach bounces.", ["Open your email provider's admin panel and copy the exact MX records it gives you.", "Add them at your DNS host for " + dom + ". Google Workspace uses one record: smtp.google.com, priority 1."]);
      if (mx.length === 1 && (!mx[0].host || mx[0].host === ".")) return fill(res, "fail", "Null MX: this domain says it accepts no email.", "Null MX", "A null MX record (priority 0, host \".\") declares that the domain receives no mail, so replies are refused.", ["Remove the null MX record if this domain should get replies, then add your provider's MX records."]);
      var prov = provider(mx);
      res.provider = prov;
      return fill(res, "pass", mx.length + (mx.length === 1 ? " mail server" : " mail servers") + (prov ? ", hosted by " + prov.name + "." : "."), prov ? prov.name.split(" ")[0] : mx.length + " servers", "Replies to this domain have somewhere to land.", []);
    });
  }
  function provider(mx) {
    for (var i = 0; i < PROVIDERS.length; i++) for (var j = 0; j < mx.length; j++) if (PROVIDERS[i].re.test(mx[j].host)) return PROVIDERS[i];
    return null;
  }

  function spfWalk(rec, o) {
    var seen = {}, fetches = 0;
    function walk(r, depth) {
      var total = 0, nodes = [], errs = [], ptr = false, jobs = [];
      String(r).trim().split(/\s+/).slice(1).forEach(function (raw) {
        var t = raw.replace(/^[+\-~?]/, "").toLowerCase(), m = t.match(/^(include:|redirect=)(.+)$/);
        if (m) {
          total += 1;
          var host = m[2].replace(/\.$/, ""), slot = nodes.length;
          nodes.push(null);
          jobs.push(follow(host, depth + 1).then(function (c) {
            nodes[slot] = { host: host, kind: m[1].charAt(0) === "i" ? "include" : "redirect", n: 1 + c.total, note: c.note };
            total += c.total; errs = errs.concat(c.errs); ptr = ptr || c.ptr;
          }));
        } else if (/^(a|mx|ptr|exists)(:|\/|$)/.test(t)) { total += 1; if (t.indexOf("ptr") === 0) ptr = true; }
      });
      return Promise.all(jobs).then(function () { return { total: total, nodes: nodes.filter(Boolean), errs: errs, ptr: ptr }; });
    }
    function follow(host, depth) {
      if (/%\{/.test(host)) return Promise.resolve({ total: 0, errs: [], note: "macro, not expanded" });
      if (seen[host]) return Promise.resolve({ total: 0, errs: [host + " is included more than once."], note: "repeat" });
      seen[host] = 1;
      if (depth > 8 || fetches >= 30) return Promise.resolve({ total: 0, errs: [], note: "not followed" });
      fetches++;
      return B.txt(host, o).then(function (r) {
        var recs = r.list.filter(isSpf);
        if (!recs.length) return { total: 0, errs: [host + " has no SPF record, which receivers treat as a permanent error."], note: "no SPF record" };
        if (recs.length > 1) return { total: 0, errs: [host + " publishes more than one SPF record."], note: "2+ records" };
        return walk(recs[0], depth);
      }, function () { return { total: 0, errs: [], note: "lookup failed" }; });
    }
    return walk(rec, 0);
  }

  function checkSpf(dom, o, prov) {
    return B.txt(dom, o).then(function (r) {
      var all = r.list.filter(isSpf);
      var res = { id: "spf", found: all, nx: r.status === 3 };
      var inc = prov ? prov.spf : "include:_spf.google.com";
      var rec = { type: "TXT", host: "@", value: "v=spf1 " + (prov ? prov.spf : "mx") + " ~all" };
      if (!all.length) return fill(res, "fail", "No SPF record. Receivers cannot tell which servers may send as " + dom + ".", "Missing", "SPF lists the servers allowed to send for your domain. Gmail requires every sender to pass SPF or DKIM, and bulk senders need both.", ["Add one TXT record at the root of " + dom + " (host @).", prov ? "This domain uses " + prov.name + ", so start from the record below." : "Start from the record below, then add an include for each service that sends as you (for example " + inc + " for Google Workspace).", "Keep it to one SPF record."], rec);
      if (all.length > 1) {
        var merged = [];
        all.forEach(function (x) { x.trim().split(/\s+/).slice(1).forEach(function (t) { if (!/^[+\-~?]?all$/i.test(t) && merged.indexOf(t) < 0) merged.push(t); }); });
        return fill(res, "fail", all.length + " SPF records. Receivers treat that as a permanent error, so SPF fails.", all.length + " records", "A domain may publish only one SPF record. With two or more, SPF fails for every message, even ones from your real provider.", ["Delete the extra SPF records.", "Publish one combined record. The merged version is below."], { type: "TXT", host: "@", value: "v=spf1 " + merged.join(" ") + " ~all" });
      }
      var one = all[0], terms = one.trim().split(/\s+/), last = terms[terms.length - 1].toLowerCase();
      var allQ = /^[+\-~?]?all$/.test(last) ? (last.length === 3 ? "+" : last.charAt(0)) : "";
      var redirect = /(^|\s)redirect=/i.test(one);
      var senders = terms.slice(1).some(function (t) { return /^[+~?]?(ip4|ip6|a|mx|include|exists|ptr)([:/]|$)/i.test(t) || /^redirect=/i.test(t); });
      if (!senders && (allQ === "-" || allQ === "~")) { res.noSenders = true; return fill(res, "warn", "The record lists no servers, so it says " + dom + " sends no email at all.", "No senders", "v=spf1 " + allQ + "all is the right record for a domain that never sends. If you send from this domain, every message fails SPF.", ["If you send from this domain, add the include for your email provider, for example " + inc + "."], rec); }
      return spfWalk(one, o).then(function (wk) {
        res.tree = wk.nodes; res.count = wk.total;
        var used = wk.total + " of 10 DNS lookups used";
        if (allQ === "+") return fill(res, "fail", "The record ends in +all, which lets any server on the internet send as " + dom + ".", "+all", "+all switches SPF protection off. Spoofed mail passes, and receivers learn to distrust the domain.", ["Change +all to ~all (or -all once every sender is listed)."], { type: "TXT", host: "@", value: one.replace(/\+?all\s*$/i, "~all") });
        if (wk.errs.length) return fill(res, "fail", wk.errs[0], "Broken include", "When an include points at a domain with no valid SPF record, receivers return a permanent error and SPF fails.", ["Remove or correct the include named above.", "Keep only services that really send email for you."]);
        if (wk.total > 10) return fill(res, "fail", "Too many DNS lookups: " + wk.total + " of 10. Receivers return a permanent error, so SPF fails.", wk.total + " lookups", "SPF allows at most 10 DNS lookups, counting every include inside your includes. Past that, the whole record fails.", ["Remove includes for services that no longer send for you.", "Replace a heavy include with the ip4 or ip6 ranges it covers (flattening), and keep the total at 10 or fewer."]);
        if (wk.total >= 9) return fill(res, "warn", "Valid, but " + used + ". One more include breaks SPF.", wk.total + "/10 lookups", "SPF fails at 11 lookups. Adding one more sending tool would push this record over.", ["Remove includes you no longer use before you add a new service."]);
        if (!allQ && !redirect) return fill(res, "warn", "Valid, but the record does not end with ~all or -all.", "No ~all", "Without an all term, receivers get no instruction for servers you did not list.", ["End the record with ~all (or -all once every sender is listed)."], { type: "TXT", host: "@", value: one + " ~all" });
        if (allQ === "?") return fill(res, "warn", "Valid, but ?all is neutral: it tells receivers nothing about unlisted servers.", "?all", "Neutral SPF gives receivers no signal, which weakens it against spoofing.", ["Change ?all to ~all."], { type: "TXT", host: "@", value: one.replace(/\?all\s*$/i, "~all") });
        if (wk.ptr) return fill(res, "warn", "Valid, but it uses the ptr mechanism, which is deprecated and slow.", "Uses ptr", "Some receivers ignore ptr or count it against you.", ["Replace ptr with the ip4, ip6 or include terms it stands for."]);
        return fill(res, "pass", "Valid record. " + used + ". Ends with " + (redirect && !allQ ? "a redirect" : allQ + "all") + ".", "Pass", "Receivers can check that mail claiming to be from " + dom + " comes from a server you listed.", []);
      });
    });
  }

  function keyBits(p) {
    var b = String(p || "").replace(/\s+/g, "");
    var n = Math.floor(b.length * 3 / 4) - (/==$/.test(b) ? 2 : /=$/.test(b) ? 1 : 0);
    if (n <= 0) return 0;
    return n < 100 ? 512 : n < 200 ? 1024 : n < 330 ? 2048 : n < 460 ? 3072 : 4096;
  }

  function checkDkim(dom, o, prov, userSel) {
    var list = [], canary = "bl" + Math.random().toString(36).slice(2, 9);
    [userSel].concat(prov ? prov.sel : [], SELECTORS).forEach(function (s) { if (s && list.indexOf(s) < 0) list.push(s); });
    function look(sel) {
      return B.txt(sel + "._domainkey." + dom, o).then(function (r) {
        var t = r.list.filter(function (x) { return /(^|;)\s*p\s*=/i.test(x) || /^v=dkim1/i.test(x.trim()); })[0];
        return t ? { sel: sel, txt: t } : null;
      }, function () { return { sel: sel, failed: true }; });
    }
    return Promise.all([look(canary), B.pool(list, 8, look)]).then(function (both) {
      var wild = both[0] && both[0].txt, rows = both[1];
      var keys = [];
      rows.forEach(function (x) {
        if (!x || x.error || x.failed) return;
        if (wild && x.txt === wild && x.sel !== userSel) return;
        var tg = tags(x.txt), ed = /ed25519/i.test(tg.k || "");
        keys.push({ sel: x.sel, txt: x.txt, revoked: !tg.p, ed: ed, bits: ed ? 256 : keyBits(tg.p), test: /(^|:)y(:|$)/.test(tg.t || "") });
      });
      var desc = function (k) { return (k.revoked ? "revoked key (empty p=)" : k.ed ? "Ed25519 key" : k.bits + "-bit RSA key") + (k.test ? ", test mode" : ""); };
      var res = { id: "dkim", keys: keys, checked: list.length, found: keys.map(function (k) { return k.sel + "._domainkey: " + desc(k); }) };
      var how = prov ? prov.dkim : "In your email provider's admin panel, find the DKIM or email authentication page, generate a 2048-bit key, publish the record it gives you, and turn signing on.";
      if (wild) {
        var wt = tags(wild);
        res.found.unshift("Every selector (wildcard): " + (wt.p ? "a key" : "revoked key (empty p=)"));
        if (!keys.length && !wt.p) return fill(res, "fail", "A wildcard record with an empty key answers for every selector, which says " + dom + " signs no mail.", "No signing", "That setup is right for a domain that never sends. If you send from it, nothing can be verified by DKIM.", [how, "Publish your key under its own selector. It takes priority over the wildcard."]);
      }
      var mine = userSel && keys.filter(function (k) { return k.sel === userSel; })[0];
      if (userSel && !mine) return fill(res, "fail", "No DKIM key at " + userSel + "._domainkey." + dom + (keys.length ? ". Keys exist at other selectors (see below)." : "."), "Not found", "The selector you entered has no key published, so mail signed with it fails DKIM.", ["Check the exact selector in your provider's DKIM settings.", how]);
      var active = keys.filter(function (k) { return !k.revoked; });
      if (!keys.length) { res.unknown = true; return fill(res, "warn", "No DKIM key at the " + list.length + " common selectors we checked.", "Not found", "DKIM signs each message so receivers can confirm it came from you and was not changed. Your provider may use a selector we did not try.", [how, "If you already sign mail, enter your selector under Add a DKIM selector and run the check again."]); }
      if (!active.length) return fill(res, "fail", "The DKIM key" + (keys.length > 1 ? "s are" : " is") + " revoked (empty p= tag), so signatures cannot be verified.", "Revoked", "A revoked key makes every signature that uses it fail.", ["Generate a new 2048-bit key with your provider and publish it.", how]);
      var strong = active.filter(function (k) { return k.ed || k.bits >= 2048; });
      var weak = active.filter(function (k) { return !k.ed && k.bits < 2048; });
      var sels = active.map(function (k) { return k.sel; });
      if (strong.length) return fill(res, "pass", "Key found at " + list3(strong.map(function (k) { return k.sel; })) + (weak.length ? ". " + list3(weak.map(function (k) { return k.sel; })) + " use" + (weak.length === 1 ? "s" : "") + " a shorter key." : "."), "Key found", "Receivers can verify signatures from " + dom + ".", weak.length ? ["Rotate the shorter keys to 2048-bit when convenient."] : []);
      if (active.some(function (k) { return k.bits < 1024; })) return fill(res, "fail", "Only weak keys under 1024 bits were found, which many receivers reject.", "Weak key", "Keys under 1024 bits are not trusted.", ["Generate a 2048-bit key and publish it.", how]);
      return fill(res, "warn", "Key found at " + list3(sels) + ", but it is 1024-bit.", "1024-bit", "1024-bit keys still verify, but 2048-bit is the current recommendation from Google and others.", ["Generate a 2048-bit key with your provider, publish it, then switch signing to it.", how]);
    });
  }
  function list3(a) { return a.length > 3 ? a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " more" : a.length === 2 ? a.join(" and ") : a.join(", "); }

  function gradeDmarc(res, recs, dom, inherited) {
    var rua = "mailto:dmarc@" + (inherited || dom);
    var rec = { type: "TXT", host: "_dmarc", value: "v=DMARC1; p=none; rua=" + rua + "; fo=1" };
    if (!recs.length) return fill(res, "fail", "No DMARC record at _dmarc." + dom + ".", "Missing", "Gmail and Yahoo require DMARC from anyone sending 5,000 or more messages a day to their users. Without it, receivers have no policy for mail that fails SPF and DKIM, and bulk mail can be rejected.", ["Add a TXT record at _dmarc." + dom + " with the value below.", "Start with p=none to collect reports. Move to p=quarantine once every service that sends for you passes."], rec);
    if (recs.length > 1) return fill(res, "fail", recs.length + " DMARC records. Receivers ignore DMARC when there is more than one.", recs.length + " records", "Only one DMARC record is allowed per domain.", ["Delete all but one DMARC record."]);
    var t = tags(recs[0]), p = (t.p || "").toLowerCase(), pct = t.pct ? +t.pct : 100;
    if (!/^(none|quarantine|reject)$/.test(p)) return fill(res, "fail", "The record has no valid p= policy, so receivers ignore it.", "No policy", "The p= tag is required: none, quarantine or reject.", ["Fix the record. A safe starting point is below."], rec);
    var extra = (inherited ? "Inherited from " + inherited + ". " : "") + (t.rua ? "" : "No rua address, so you get no reports. ") + (pct < 100 ? "Applies to " + pct + "% of mail. " : "");
    res.policy = p; res.inherited = inherited;
    if (p === "none") return fill(res, "warn", "Policy is p=none: monitoring only. " + extra, "p=none", "p=none meets Gmail and Yahoo's DMARC requirement, but it does not stop anyone spoofing " + (inherited || dom) + ". It is the right first step, not the last one.", ["Read your DMARC reports (rua) for two to four weeks.", "When every service that sends for you passes, change p=none to p=quarantine."], t.rua ? { type: "TXT", host: "_dmarc", value: recs[0].replace(/p\s*=\s*none/i, "p=quarantine") } : rec);
    return fill(res, t.rua ? "pass" : "warn", "Policy is p=" + p + ". " + (extra || "Reports go to " + t.rua.split(",")[0].replace(/^mailto:/i, "") + "."), "p=" + p, "Receivers know to " + (p === "reject" ? "refuse" : "quarantine") + " mail that fails SPF and DKIM alignment for " + (inherited || dom) + ".", t.rua ? [] : ["Add rua=mailto:you@" + (inherited || dom) + " so you receive reports."]);
  }

  function checkDmarc(dom, o) {
    return B.txt("_dmarc." + dom, o).then(function (r) {
      var recs = r.list.filter(isDmarc), res = { id: "dmarc", found: recs };
      if (recs.length) return gradeDmarc(res, recs, dom);
      var org = orgOf(dom);
      if (org === dom) return gradeDmarc(res, recs, dom);
      return B.txt("_dmarc." + org, o).then(function (r2) {
        var rs = r2.list.filter(isDmarc);
        res.found = rs;
        if (!rs.length) return gradeDmarc(res, rs, dom);
        var t = tags(rs[0]);
        if (t.sp) rs = [rs[0].replace(/(^|;)\s*p\s*=\s*[a-z]+/i, "$1 p=" + t.sp)];
        return gradeDmarc(res, rs, dom, org);
      });
    });
  }

  function checkBimi(dom, o) {
    return B.txt("default._bimi." + dom, o).then(function (r) {
      var recs = r.list.filter(function (x) { return /^v=bimi1/i.test(x.trim()); }), res = { id: "bimi", found: recs };
      if (recs.length) return fill(res, "info", "A BIMI record is published.", "Set", "BIMI can show your logo in Gmail, Yahoo and Apple Mail. It needs DMARC at quarantine or reject, and Gmail also needs a verified mark certificate.", []);
      return fill(res, "info", "No BIMI record. That is fine: BIMI is optional and does not affect inbox placement.", "Not set", "BIMI only adds a logo. Set it up after DMARC is at quarantine or reject.", []);
    });
  }

  function fill(res, s, line, gate, why, fix, rec) {
    res.s = s; res.line = line; res.gate = gate; res.why = why; res.fix = fix || []; res.rec = rec || null;
    return res;
  }
  function errRes(id) { return fill({ id: id, found: [] }, "warn", "The lookup did not answer. Try again in a moment.", "No answer", "Cloudflare and Google DNS both failed to answer for this record.", ["Run the check again."]); }

  /* ---------- verdict ---------- */
  function landing(R) {
    var spfOk = R.spf.s !== "fail" && !R.spf.noSenders, dk = R.dkim, dkimOk = dk.keys && dk.keys.some(function (k) { return !k.revoked; }) && dk.s !== "fail", dm = R.dmarc.s !== "fail";
    if (R.mx.nx) return { lane: "rejected", head: "Rejected", text: "This domain does not exist in DNS, so receivers cannot authenticate it." };
    if (!spfOk && !dkimOk) return { lane: "rejected", head: "Rejected or spam", text: "Gmail requires every sender to pass SPF or DKIM. Neither is in place" + (dk.unknown ? " at the selectors we checked" : "") + ", so expect rejections or the spam folder." };
    if (!dm) return { lane: "spam", head: "Spam folder risk", text: "No working DMARC record. Gmail and Yahoo require DMARC from bulk senders, and mail without it is easier to reject or file as spam." };
    if (!spfOk || !dkimOk) return { lane: "risk", head: "Inbox, with a risk", text: (!spfOk ? "SPF is broken, so DMARC depends on DKIM alone." : "No DKIM key found" + (dk.unknown ? " at the common selectors" : "") + ", so DMARC depends on SPF alone, which breaks when mail is forwarded.") + " Fix it before you add volume." };
    return { lane: "inbox", head: "Inbox or Promotions", text: "Authentication will not hold this domain back. Which tab you land in now depends on content, sending volume and how recipients engage." };
  }
  function counts(R) {
    var c = { pass: 0, warn: 0, fail: 0 };
    ["spf", "dkim", "dmarc", "mx"].forEach(function (k) { c[R[k].s] = (c[R[k].s] || 0) + 1; });
    return c;
  }
  function verdictText(c) {
    if (c.fail) return c.fail + (c.fail === 1 ? " issue" : " issues") + " to fix" + (c.warn ? ", " + c.warn + (c.warn === 1 ? " warning" : " warnings") : "");
    if (c.warn) return c.warn + (c.warn === 1 ? " warning" : " warnings") + ", no failures";
    return "All 4 core checks pass";
  }
  function ctaFor(R, dom) {
    var t;
    if (R.mx.nx) t = "Setting up a new sending domain? We build the full mail setup for outreach: MX, SPF, DKIM and DMARC.";
    else if (R.spf.s === "fail") t = "SPF is broken on " + dom + ". We fix authentication and set up warmed sending inboxes, so your main domain stays safe.";
    else if (R.dkim.s === "fail" || R.dkim.unknown) t = "No working DKIM key on " + dom + "? We set up signing on every inbox and warm them before anything sends.";
    else if (R.dmarc.s === "fail") t = "Missing DMARC? We set up SPF, DKIM and DMARC and warm your inboxes for you.";
    else if (R.mx.s === "fail") t = "No MX records means replies bounce. We set up the full mail stack for outreach domains.";
    else if (R.dmarc.policy === "none") t = "DMARC is still monitor-only on " + dom + ". We set up separate outreach domains so you can tighten this one safely.";
    else t = "Records look right. Planning cold email? We send from separate domains so " + dom + " stays clean.";
    return t;
  }

  /* ---------- rendering ---------- */
  var e = B.esc;
  var TIPS = {
    spf: "SPF lists the servers allowed to send email for your domain. Receivers compare the sending server against it.",
    dkim: "DKIM adds a signature to every email. Receivers check it with a public key in your DNS to confirm the mail was not changed.",
    dmarc: "DMARC tells receivers what to do when SPF and DKIM fail, and where to send reports about your mail.",
    mx: "MX records name the servers that receive email for your domain. Without them, replies bounce.",
    bimi: "BIMI shows your logo next to your emails in some inboxes. It is optional and needs DMARC at quarantine or reject."
  };
  var HOW = "How we decide: no SPF and no DKIM means rejected or spam, since Gmail requires one of them. No working DMARC means a spam risk, since Gmail and Yahoo require it from bulk senders. SPF or DKIM broken means inbox with a risk. All in place means inbox or Promotions, where content and engagement decide the tab.";
  var GATES = MODE === "setup" ? ["mx", "spf", "dkim", "dmarc"] : ["spf", "dkim", "dmarc", "mx"];
  var BINS = MODE === "setup"
    ? [{ k: "ready", label: "Ready to send", tone: "pass", icon: "check" }, { k: "almost", label: "Almost ready", tone: "warn", icon: "warn" }, { k: "fix", label: "Fix first", tone: "fail", icon: "x" }]
    : [{ k: "inbox", label: "Inbox", tone: "pass", icon: "check" }, { k: "risk", label: "Inbox, at risk", tone: "warn", icon: "warn" }, { k: "spam", label: "Spam", tone: "warn", icon: "warn" }, { k: "rejected", label: "Rejected", tone: "fail", icon: "x" }];
  var stageP = null;
  function tipSpan(text, about) { return '<span class="t-i" role="button" tabindex="0" data-tip="' + e(text) + '" aria-label="About ' + e(about) + '">i</span>'; }
  function kvRow(k, v, copy) {
    return '<div><span class="t-k">' + e(k) + '</span><span class="t-v">' + e(v) + "</span>" + (copy ? '<button type="button" class="t-copy" data-t-copy="' + e(v) + '" data-t-done="' + e(k) + ' copied" aria-label="Copy ' + e(k.toLowerCase()) + '">' + B.icon("copy") + "Copy</button>" : "<span></span>") + "</div>";
  }
  function rowSum(id, r) {
    return (r ? B.badge(r.s, LABEL[r.s]) : B.badge("wait", "Checking")) + '<span><span class="t-tname">' + NAME[id] + " " + tipSpan(TIPS[id], NAME[id]) + '</span><span class="t-tline">' + e(r ? r.line : SUB[id]) + "</span></span>" + B.icon("chev", "t-chev");
  }
  function rowBody(r) {
    var h = [], f = r.found || [], label = r.id === "mx" ? "MX" : r.id === "dkim" ? "Key" : "Record", copy = r.id !== "mx" && r.id !== "dkim";
    if (r.s !== "pass" && r.s !== "info" && (r.fix.length || r.rec)) {
      h.push('<div><h4>How to fix</h4><ol class="t-steps">' + r.fix.map(function (x) { return "<li>" + e(x) + "</li>"; }).join("") + "</ol></div>");
      if (r.rec) h.push('<div class="t-kv">' + kvRow("Type", r.rec.type) + kvRow("Host", r.rec.host, true) + kvRow("Value", r.rec.value, true) + "</div>");
    }
    if (r.id === "dkim" && r.s !== "pass") h.push('<div><h4>Use a custom selector?</h4><div class="t-mini-form"><label class="t-sr" for="dc-sel2">DKIM selector</label><input class="t-input" id="dc-sel2" type="text" autocapitalize="off" spellcheck="false" placeholder="your selector"><button type="button" class="t-btn t-btn-sm" data-act="sel">Check selector</button></div></div>');
    if (f.length) {
      h.push('<div><h4>What we found</h4><div class="t-kv">' + f.slice(0, 4).map(function (x) { return kvRow(label, x, copy); }).join("") + "</div>" +
        (f.length > 4 ? '<details class="t-cmp"><summary>Show ' + (f.length - 4) + ' more</summary><div class="t-kv">' + f.slice(4).map(function (x) { return kvRow(label, x, copy); }).join("") + "</div></details>" : "") + "</div>");
    }
    if (r.tree && r.tree.length) h.push('<div><h4>DNS lookups by include</h4><ul class="t-list2">' + r.tree.map(function (n) { return "<li><b>" + e(n.kind + ":" + n.host) + "</b> " + n.n + (n.n === 1 ? " lookup" : " lookups") + (n.note ? ", " + e(n.note) : "") + "</li>"; }).join("") + "</ul></div>");
    h.push("<div><h4>Why it matters</h4><p>" + e(r.why) + "</p></div>");
    if ((r.s === "pass" || r.s === "info") && r.fix.length) h.push('<div><h4>Next step</h4><ol class="t-steps">' + r.fix.map(function (x) { return "<li>" + e(x) + "</li>"; }).join("") + "</ol></div>");
    return h.join("");
  }
  function shell(dom) {
    out.innerHTML = '<div class="t-res t-in"><div id="dc-stage"></div>' +
      '<div class="t-res-h"><div><h2 id="dc-h" tabindex="-1">' + e(dom) + '</h2><p class="t-res-sub" id="dc-sub">Reading every DNS record for ' + e(dom) + "\u2026</p></div>" +
      '<div class="t-tb-row" id="dc-tools" hidden>' +
      '<button type="button" class="t-tb" data-act="again">' + B.icon("again") + "Check again</button>" +
      '<button type="button" class="t-tb" data-act="share">' + B.icon("link") + "Share</button>" +
      '<button type="button" class="t-tb" data-act="copy">' + B.icon("copy") + "Copy report</button>" +
      '<button type="button" class="t-tb" data-act="download">' + B.icon("down") + "Download</button></div></div>" +
      '<div class="t-table">' + ORDER.map(function (id) { return '<details class="t-trow" id="dc-r-' + id + '"><summary>' + rowSum(id) + '</summary><div class="t-tbody"></div></details>'; }).join("") + "</div>" +
      '<h3 class="t-h2">About this domain</h3><div class="t-facts" id="dc-facts"><div class="t-fact"><small>Looking up</small><b>' + B.badge("wait", "Checking") + "</b></div></div>" +
      '<h3 class="t-h2" id="dc-dns-h">All DNS records</h3><div class="t-table t-dns" id="dc-dns"><div class="t-dr"><span class="t-dt">' + B.badge("wait", "Reading") + "</span></div></div>" +
      '<div class="t-cta" hidden id="dc-cta"><p id="dc-cta-t"></p><a class="t-btn t-btn-sm" href="' + B.cta(SLUG) + '" target="_blank" rel="noopener">Book a 30-minute call</a></div>' +
      '<p class="t-privacy" id="dc-priv"></p></div>';
    stageP = B.load(JPATH).then(function () {
      if (!w.BLTJourney || !$("dc-stage")) return null;
      var st = w.BLTJourney.mount($("dc-stage"), { cap: MODE === "setup" ? "Is " + dom + " ready to send email?" : "Following one email from " + dom + " to the inbox", from: dom.length > 18 ? "Your email" : dom, fromSub: "Sender", gates: GATES.map(function (k) { return { k: k, label: NAME[k] }; }), bins: BINS });
      st.wait(); return st;
    }, function () { return null; });
  }
  function paintRow(r) {
    var el = $("dc-r-" + r.id); if (!el) return;
    el.querySelector("summary").innerHTML = rowSum(r.id, r);
    el.querySelector(".t-tbody").innerHTML = rowBody(r);
  }
  function gateNote(r) { return r.s === "fail" ? ((r.found && r.found.length) ? "Broken" : "Missing") : r.s === "warn" ? "Warning" : r.s === "info" ? "Optional" : "Pass"; }
  function setupVerdict(R, age) {
    var fails = GATES.filter(function (k) { return R[k].s === "fail"; }), warns = GATES.filter(function (k) { return R[k].s === "warn"; });
    var young = age != null && age < 30;
    if (fails.length) return { lane: "fix", head: "Fix first", text: "Fix " + fails.map(function (k) { return NAME[k]; }).join(", ") + " before this domain sends cold email." };
    if (warns.length || young) return { lane: "almost", head: "Almost ready", text: (warns.length ? "Tighten " + warns.map(function (k) { return NAME[k]; }).join(", ") + ". " : "") + (young ? "The domain is " + age + " days old, so warm up its inboxes for 2 to 3 weeks before cold email." : "") };
    return { lane: "ready", head: "Ready to send", text: "MX, SPF, DKIM and DMARC are in place. Warm up new inboxes before you send at volume." };
  }

  /* ---------- everything else in DNS ---------- */
  var TYPES = [["A", 1], ["AAAA", 28], ["NS", 2], ["MX", 15], ["TXT", 16], ["SOA", 6], ["CAA", 257]];
  function caa(data) {
    var s = String(data || "");
    if (s.indexOf("\\#") !== 0) return s;
    var hex = s.replace(/^\\#\s*\d+\s*/, "").replace(/\s+/g, ""), b = [];
    for (var i = 0; i < hex.length; i += 2) b.push(parseInt(hex.substr(i, 2), 16));
    if (b.length < 2) return s;
    var tl = b[1], tag = String.fromCharCode.apply(null, b.slice(2, 2 + tl)), val = String.fromCharCode.apply(null, b.slice(2 + tl));
    return b[0] + " " + tag + ' "' + val + '"';
  }
  function clean(type, data) { var s = type === "TXT" ? B.txtJoin(data) : type === "CAA" ? caa(data) : String(data || ""); return type === "TXT" ? s : s.replace(/\.$/, "").replace(/\.\s/g, " "); }
  function allDns(dom, o) {
    var jobs = TYPES.map(function (t) { return [dom, t[0], t[1]]; }).concat([["www." + dom, "CNAME", 5], ["_dmarc." + dom, "TXT", 16], ["_mta-sts." + dom, "TXT", 16], ["_smtp._tls." + dom, "TXT", 16], ["default._bimi." + dom, "TXT", 16]]);
    return Promise.all(jobs.map(function (j) {
      return B.dns(j[0], j[1], o).then(function (r) { return (r.answers || []).filter(function (a) { return a.type === j[2]; }).map(function (a) { return { type: j[1], name: j[0], value: clean(j[1], a.data), ttl: a.TTL }; }); }, function () { return []; });
    })).then(function (lists) { return [].concat.apply([], lists); });
  }
  function rdap(dom) {
    if (!w.fetch) return Promise.reject();
    var ctl = w.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 9000);
    return fetch("https://rdap.org/domain/" + encodeURIComponent(dom), { signal: ctl ? ctl.signal : undefined, headers: { accept: "application/rdap+json" } })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error("rdap"); return r.json(); })
      .then(function (j) {
        var ev = {}, reg = "";
        (j.events || []).forEach(function (x) { ev[x.eventAction] = x.eventDate; });
        (j.entities || []).forEach(function (en) { if ((en.roles || []).indexOf("registrar") >= 0 && en.vcardArray && en.vcardArray[1]) en.vcardArray[1].forEach(function (f) { if (f[0] === "fn") reg = f[3]; }); });
        return { created: ev.registration || "", expires: ev.expiration || "", registrar: reg };
      });
  }
  function ageText(iso) {
    var t = Date.parse(iso); if (isNaN(t)) return { text: "", days: null };
    var days = Math.floor((Date.now() - t) / 864e5), y = Math.floor(days / 365), m = Math.floor(days / 30.4);
    return { days: days, text: y >= 1 ? y + (y === 1 ? " year" : " years") + " old" : m >= 1 ? m + (m === 1 ? " month" : " months") + " old" : days + (days === 1 ? " day" : " days") + " old" };
  }
  function day(iso) { var t = Date.parse(iso); return isNaN(t) ? "" : new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); }
  function nsName(list) {
    var s = list.join(" ").toLowerCase();
    return /cloudflare/.test(s) ? "Cloudflare" : /awsdns/.test(s) ? "Amazon Route 53" : /domaincontrol/.test(s) ? "GoDaddy" : /registrar-servers/.test(s) ? "Namecheap" : /googledomains|google\.com/.test(s) ? "Google" : /azure-dns/.test(s) ? "Azure DNS" : /dnsimple/.test(s) ? "DNSimple" : /vercel/.test(s) ? "Vercel" : /netlify|nsone/.test(s) ? "NS1 / Netlify" : /hostinger/.test(s) ? "Hostinger" : /squarespace/.test(s) ? "Squarespace" : /wixdns/.test(s) ? "Wix" : "";
  }
  function webHost(ips) {
    if (!ips.length) return "";
    if (ips.some(function (ip) { return /^185\.199\.(108|109|110|111)\.153$/.test(ip); })) return "GitHub Pages";
    if (ips.some(function (ip) { return /^(104\.(1[6-9]|2\d|3[01])\.|172\.(6[4-9]|7[01])\.)/.test(ip); })) return "Behind Cloudflare";
    if (ips.some(function (ip) { return /^76\.76\.21\./.test(ip); })) return "Vercel";
    return "";
  }
  function paintFacts(dom, rows, R, info) {
    var by = function (t) { return rows.filter(function (r) { return r.type === t && r.name === dom; }).map(function (r) { return r.value; }); };
    var ns = by("NS"), a = by("A"), facts = [];
    if (info && info.registrar) facts.push(["Registrar", info.registrar, ""]);
    if (info && info.created) { var ag = ageText(info.created); facts.push(["Registered", day(info.created), ag.text + (ag.days != null && ag.days < 30 ? ". New domains need 2 to 3 weeks of warmup" : "")]); }
    if (info && info.expires) facts.push(["Expires", day(info.expires), ""]);
    if (ns.length) facts.push(["DNS host", nsName(ns) || ns[0], ns.length + " name servers"]);
    facts.push(["Email provider", R && R.mx && R.mx.provider ? R.mx.provider.name : by("MX").length ? "Custom mail servers" : "None found", by("MX").length + (by("MX").length === 1 ? " MX record" : " MX records")]);
    facts.push(["Website", a.length ? a[0] : "No A record", a.length ? (webHost(a) || a.length + " address" + (a.length === 1 ? "" : "es")) : "The domain has no web address"]);
    $("dc-facts").innerHTML = facts.map(function (f) { return '<div class="t-fact"><small>' + e(f[0]) + "</small><b>" + e(f[1]) + "</b>" + (f[2] ? "<span>" + e(f[2]) + "</span>" : "") + "</div>"; }).join("");
    return info && info.created ? ageText(info.created).days : null;
  }
  function paintDns(dom, rows) {
    $("dc-dns-h").textContent = "All DNS records (" + rows.length + ")";
    $("dc-dns").innerHTML = '<div class="t-dr is-h"><span>Type</span><span>Name</span><span>Value</span><span>TTL</span></div>' + (rows.length ? rows.map(function (r) {
      return '<div class="t-dr"><span class="t-dt">' + e(r.type) + '</span><span class="t-dn">' + e(r.name) + '</span><span class="t-dv">' + e(r.value) + '</span><span class="t-dl">' + (r.ttl != null ? e(r.ttl + "s") : "") + "</span></div>";
    }).join("") : '<div class="t-dr"><span class="t-dv">No records found.</span></div>');
  }
  function changes(prev, R) {
    if (!prev) return "";
    var rank = { fail: 0, warn: 1, pass: 2, info: 2 }, out2 = [];
    ["spf", "dkim", "dmarc", "mx"].forEach(function (k) {
      var a = prev.s && prev.s[k], b = R[k].s;
      if (!a || rank[a] === rank[b]) return;
      out2.push(NAME[k] + (rank[b] > rank[a] ? " improved" : " got worse"));
    });
    return out2.length ? " Since your last check on " + B.when(prev.t) + ": " + out2.join(", ") + "." : " No change since your last check on " + B.when(prev.t) + ".";
  }
  function paintRecent() {
    var rec = H.recent(5);
    if (!rec.length) { recentEl.hidden = true; recentEl.innerHTML = ""; return; }
    recentEl.hidden = false;
    recentEl.innerHTML = "<span>Recent:</span>" + rec.map(function (x) {
      return '<button type="button" class="t-lnk" data-run="' + e(x.d) + '" data-sel="' + e(x.sel || "") + '" title="Checked ' + e(B.ago(x.t)) + '">' + e(x.d) + "</button>";
    }).join("") + '<button type="button" class="t-lnk" data-act="clear">Clear</button>';
  }
  function report(R, dom, L, rows) {
    var lines = [(MODE === "setup" ? "Inbox setup report: " : "Email deliverability report: ") + dom, "Checked " + B.when(R.t) + " through " + (R.src || "Cloudflare DNS"), (MODE === "setup" ? "Verdict: " : "Likely landing: ") + L.head, L.text, ""];
    ORDER.forEach(function (k) {
      var r = R[k];
      lines.push(NAME[k] + ": " + LABEL[r.s] + ". " + r.line);
      (r.found || []).forEach(function (f) { lines.push("  Found: " + f); });
      if (r.s !== "pass" && r.s !== "info") r.fix.forEach(function (f, i) { lines.push("  Fix " + (i + 1) + ": " + f); });
      if (r.rec && r.s !== "pass") lines.push("  Record: " + r.rec.type + " " + r.rec.host + " " + r.rec.value);
      lines.push("");
    });
    if (rows && rows.length) { lines.push("All DNS records:"); rows.forEach(function (r) { lines.push("  " + r.type + " " + r.name + " " + r.value); }); lines.push(""); }
    lines.push("Check it again: " + PAGE + "?d=" + encodeURIComponent(dom));
    lines.push("Free tool by Be Leaded. The lookups ran in the browser, so nothing was sent to Be Leaded.");
    return lines.join("\n");
  }

  /* ---------- run ---------- */
  function check(raw, sel, fresh, auto) {
    var dom = normalize(raw);
    sel = String(sel || "").trim().toLowerCase().replace(/\._domainkey.*$/, "");
    err.hidden = true;
    if (!valid(dom)) { err.textContent = raw ? "\u201C" + String(raw).slice(0, 80) + "\u201D is not a valid domain. Try something like yourcompany.com." : "Enter a domain, such as yourcompany.com."; err.hidden = false; input.focus(); return; }
    if (sel && !/^[a-z0-9._-]{1,63}$/.test(sel)) { sel = ""; }
    input.value = dom; selIn.value = sel;
    var me = ++run, o = { fresh: !!fresh }, t = Date.now();
    go.setAttribute("aria-busy", "true");
    live.textContent = "Checking " + dom + ".";
    B.setParams({ d: dom, s: sel || null });
    shell(dom);
    var res = out.querySelector(".t-res");
    if (!auto && res) { var top = res.getBoundingClientRect().top; if (top > w.innerHeight * 0.55 || top < 0) res.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" }); }
    var R = { t: t }, rows = [], info = null;
    function done(r) { if (me !== run) return r; R[r.id] = r; paintRow(r); return r; }
    function safe(id, p) { return p.then(null, function () { return errRes(id); }).then(done); }
    var mxP = checkMx(dom, o).then(function (r) { R.src = r.src; return r; });
    var all = [
      safe("mx", mxP),
      safe("spf", mxP.then(function (m) { return checkSpf(dom, o, m.provider); }, function () { return checkSpf(dom, o, null); })),
      safe("dkim", mxP.then(function (m) { return checkDkim(dom, o, m.provider, sel); }, function () { return checkDkim(dom, o, null, sel); })),
      safe("dmarc", checkDmarc(dom, o)),
      safe("bimi", checkBimi(dom, o)),
      allDns(dom, o).then(function (x) { rows = x; }),
      rdap(orgOf(dom)).then(function (x) { info = x; }, function () { info = null; })
    ];
    Promise.all(all).then(function () {
      if (me !== run) return;
      go.removeAttribute("aria-busy");
      var age = paintFacts(dom, rows, R, info);
      paintDns(dom, rows);
      var L = MODE === "setup" ? setupVerdict(R, age) : landing(R), c = counts(R), prev = H.before(dom, t);
      cur = { dom: dom, sel: sel, R: R, L: L, rows: rows };
      $("dc-sub").textContent = verdictText(c) + "." + changes(prev, R);
      $("dc-tools").hidden = false;
      $("dc-cta-t").textContent = ctaFor(R, dom);
      $("dc-cta").hidden = false;
      $("dc-priv").textContent = "Lookups ran in your browser through " + (R.src || "Cloudflare DNS") + (info ? " and the public RDAP registry" : "") + ". Nothing was sent to Be Leaded. Recent checks stay in this browser.";
      var first = ORDER.filter(function (k) { return R[k].s === "fail"; })[0];
      if (first) $("dc-r-" + first).open = true;
      var states = {};
      GATES.forEach(function (k) { states[k] = { s: R[k].s === "info" ? "pass" : R[k].s, note: gateNote(R[k]) }; });
      stageP.then(function (st) {
        if (me !== run) return;
        var stEl = $("dc-stage");
        function say() { if (!stEl || me !== run) return; var p = d.createElement("p"); p.className = "tj-say"; p.innerHTML = (MODE === "setup" ? "<b>" + e(L.head) + ".</b> " : "Likely landing: <b>" + e(L.head) + ".</b> ") + e(L.text) + " " + (MODE === "setup" ? "" : tipSpan(HOW, "how we decide")); var tj = stEl.querySelector(".tj"); (tj || stEl).appendChild(p); }
        if (st) st.play(states, L.lane, say); else say();
      });
      H.add({ k: dom, d: dom, sel: sel, t: t, s: { spf: R.spf.s, dkim: R.dkim.s, dmarc: R.dmarc.s, mx: R.mx.s }, lane: L.lane });
      paintRecent();
      live.textContent = dom + ": " + verdictText(c) + ". " + (MODE === "setup" ? "Verdict: " : "Likely landing: ") + L.head + ".";
      B.track("tool_check", { tool_name: SLUG, outcome: L.lane });
    });
  }

  form.addEventListener("submit", function (ev) { ev.preventDefault(); check(input.value, ""); });
  form.addEventListener("focusin", function () { B.load(JPATH); }, { once: true });
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-try],[data-run],[data-act]");
    if (!t || !(form.contains(t) || out.contains(t))) return;
    if (t.hasAttribute("data-try")) { input.value = t.getAttribute("data-try"); check(input.value, ""); return; }
    if (t.hasAttribute("data-run")) { check(t.getAttribute("data-run"), t.getAttribute("data-sel") || ""); return; }
    var a = t.getAttribute("data-act");
    if (a === "clear") { H.clear(); paintRecent(); B.toast("History cleared"); return; }
    if (!cur) return;
    if (a === "again") check(cur.dom, cur.sel, true);
    else if (a === "sel") { var v = ($("dc-sel2") || {}).value || ""; if (v.trim()) check(cur.dom, v, true); }
    else if (a === "share") B.copy(PAGE + "?d=" + encodeURIComponent(cur.dom) + (cur.sel ? "&s=" + encodeURIComponent(cur.sel) : "")).then(function (ok) { B.toast(ok ? "Share link copied" : "Copy failed"); });
    else if (a === "copy") B.copy(report(cur.R, cur.dom, cur.L, cur.rows)).then(function (ok) { B.toast(ok ? "Report copied" : "Copy failed"); });
    else if (a === "download") B.download((MODE === "setup" ? "inbox-setup-" : "deliverability-") + cur.dom + ".txt", report(cur.R, cur.dom, cur.L, cur.rows));
  });
  d.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && ev.target && ev.target.id === "dc-sel2") { ev.preventDefault(); var v = ev.target.value.trim(); if (v && cur) check(cur.dom, v, true); } });

  paintRecent();
  var q = B.params(), qd = q.get("d") || q.get("domain");
  if (qd) check(qd, q.get("s") || "", false, true);
})(window, document);
