(function () {
  var SELECTORS = ["google", "selector1", "selector2", "default", "k1", "s1", "s2", "mail", "dkim", "mandrill", "smtp", "everlytickey1", "zoho", "protonmail"];
  var GAP_COPY = "Your domain has deliverability gaps that send cold email and newsletters to spam. We fix SPF, DKIM and DMARC setups and run outreach that lands in the inbox.";
  var CLEAN_COPY = "Your records are clean. If replies are still low, the problem is usually copy, targeting or volume, and that's what we fix.";
  var BOOK = "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-email-deliverability-checker";

  function stripWww(host) {
    host = String(host || "").replace(/\.+$/, "").toLowerCase();
    if (host.slice(0, 4) === "www." && host.indexOf(".", 4) !== -1) host = host.slice(4);
    return host;
  }

  function normalizeDomain(raw) {
    var original = String(raw || "").trim();
    if (!original) return "";
    var lower = original.toLowerCase();
    var hasProto = /^[a-z][a-z0-9+.-]*:\/\//.test(lower);
    var candidate = hasProto ? original.trim() : "http://" + original.trim().replace(/^\/\//, "");
    try {
      var host = new URL(candidate).hostname;
      if (host) return stripWww(host);
    } catch (e) {}
    var s = lower.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^\/\//, "");
    var cut = s.search(/[/?#]/);
    if (cut !== -1) s = s.slice(0, cut);
    var at = s.lastIndexOf("@");
    if (at !== -1) s = s.slice(at + 1);
    s = s.replace(/:\d+$/, "").replace(/\.+$/, "").trim();
    return stripWww(s);
  }

  function validDomain(domain) {
    return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain);
  }

  function parseTxt(data) {
    var s = String(data || "");
    if (s.indexOf('"') === -1) return s.trim();
    var parts = [];
    var re = /"((?:\\.|[^"\\])*)"/g;
    var m;
    while ((m = re.exec(s))) parts.push(m[1].replace(/\\(.)/g, "$1"));
    return (parts.length ? parts.join("") : s).trim();
  }

  function txtsFrom(data) {
    var answers = (data && data.Answer) || [];
    var out = [];
    for (var i = 0; i < answers.length; i++) {
      if (answers[i].type === 16) out.push(parseTxt(answers[i].data));
    }
    return out;
  }

  function mxsFrom(data) {
    var answers = (data && data.Answer) || [];
    var out = [];
    for (var i = 0; i < answers.length; i++) {
      if (answers[i].type !== 15) continue;
      var parts = String(answers[i].data || "").trim().split(/\s+/);
      var host = String(parts.length > 1 ? parts[1] : parts[0] || "").replace(/\.+$/, "").toLowerCase();
      out.push(host || ".");
    }
    return out;
  }

  function endsWith(h, suffix) {
    return h.length >= suffix.length && h.slice(h.length - suffix.length) === suffix;
  }

  function providerForHost(host) {
    var h = String(host || "").toLowerCase().replace(/\.+$/, "");
    if (!h || h === ".") return "";
    if (h === "google.com" || endsWith(h, ".google.com") || endsWith(h, ".googlemail.com")) return "Google";
    if (h === "outlook.com" || endsWith(h, ".outlook.com") || h.indexOf("protection.outlook.com") !== -1) return "Microsoft 365";
    var labels = h.split(".");
    for (var i = 0; i < labels.length; i++) {
      if (labels[i] === "zoho" || labels[i].indexOf("zoho") === 0) return "Zoho";
    }
    return "";
  }

  function joinNames(list) {
    var uniq = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && uniq.indexOf(list[i]) === -1) uniq.push(list[i]);
    }
    if (!uniq.length) return "";
    if (uniq.length === 1) return uniq[0];
    if (uniq.length === 2) return uniq[0] + " and " + uniq[1];
    return uniq.slice(0, -1).join(", ") + ", and " + uniq[uniq.length - 1];
  }

  function card(id, title, tone, label, meaning, fix) {
    return { id: id, title: title, tone: tone, label: label, meaning: meaning, fix: fix || "" };
  }

  function isSpf(txt) {
    return /^v=spf1(\s|$)/i.test(String(txt || "").trim());
  }

  function isDmarc(txt) {
    return /^v=dmarc1(\s|;|$)/i.test(String(txt || "").trim());
  }

  function isBimi(txt) {
    return /^v=bimi1(\s|;|$)/i.test(String(txt || "").trim());
  }

  function hostOf(term) {
    var host = String(term || "").split(/[/%]/)[0].replace(/\.+$/, "").toLowerCase();
    return host;
  }

  function parseSpf(record) {
    var terms = String(record || "").trim().split(/\s+/);
    var lookups = 0;
    var includes = [];
    var redirect = "";
    var all = "";
    for (var i = 0; i < terms.length; i++) {
      var raw = terms[i];
      if (!raw || /^v=spf1$/i.test(raw)) continue;
      var q = raw.charAt(0);
      var term = raw;
      if (q === "+" || q === "-" || q === "~" || q === "?") term = raw.slice(1);
      else q = "";
      var lower = term.toLowerCase();
      if (lower === "all") {
        all = (q || "+") + "all";
        continue;
      }
      if (lower.indexOf("redirect=") === 0) {
        redirect = hostOf(term.slice(9));
        lookups++;
        continue;
      }
      if (lower.indexOf("include:") === 0) {
        var inc = hostOf(term.slice(8));
        if (inc) includes.push(inc);
        lookups++;
        continue;
      }
      if (lower === "a" || lower.indexOf("a:") === 0 || lower.indexOf("a/") === 0) { lookups++; continue; }
      if (lower === "mx" || lower.indexOf("mx:") === 0 || lower.indexOf("mx/") === 0) { lookups++; continue; }
      if (lower === "ptr" || lower.indexOf("ptr:") === 0) { lookups++; continue; }
      if (lower.indexOf("exists:") === 0) { lookups++; continue; }
    }
    return { lookups: lookups, includes: includes, redirect: redirect, all: all };
  }

  function gradeMx(hosts) {
    var list = hosts || [];
    var real = [];
    var nul = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === ".") nul = true;
      else if (list[i]) real.push(list[i]);
    }
    if (!real.length) {
      if (nul) return card("mx", "MX", "fail", "Fail", "The MX record points nowhere, so this domain does not accept mail.", "Remove the null MX and add a record that points to your email provider if this domain should receive bounces or reports.");
      return card("mx", "MX", "fail", "Fail", "No MX record was found, so mail servers do not know where to deliver email for this domain.", "Add an MX record at your DNS host that points to your email provider.");
    }
    var names = [];
    for (var j = 0; j < real.length; j++) names.push(providerForHost(real[j]));
    var named = joinNames(names);
    if (named) return card("mx", "MX", "pass", "Pass", "Mail for this domain is handled by " + named + ".", "Leave the MX records in place.");
    return card("mx", "MX", "pass", "Pass", "This domain has MX records, so mail servers know where to deliver its email.", "Leave the MX records in place.");
  }

  function gradeSpf(records, info) {
    var spf = [];
    var all = records || [];
    for (var i = 0; i < all.length; i++) if (isSpf(all[i])) spf.push(String(all[i]).trim());
    if (!spf.length) return card("spf", "SPF", "fail", "Fail", "No SPF record was found, so receivers cannot tell which servers may send mail for this domain.", "Publish one TXT record that starts with v=spf1, lists your sending services, and ends with ~all or -all.");
    if (spf.length > 1) return card("spf", "SPF", "fail", "Fail", "More than one SPF record was found, so receivers may ignore them.", "Keep a single TXT record that starts with v=spf1 and delete the others.");
    var parsed = parseSpf(spf[0]);
    var count = info && typeof info.count === "number" ? info.count : parsed.lookups;
    var problems = [];
    var tone = "pass";
    if (info && info.loop) {
      tone = "warn";
      problems.push("the includes loop back to a domain already checked");
    }
    if (info && info.nestedMulti) {
      tone = "warn";
      problems.push("an included domain publishes more than one SPF record");
    }
    if (parsed.all === "+all") {
      tone = "fail";
      problems.push("it ends with +all, which lets any server send as this domain");
    } else if (parsed.all === "?all") {
      if (tone !== "fail") tone = "warn";
      problems.push("it ends with ?all, which does not tell receivers to reject unauthorized senders");
    } else if (parsed.all !== "~all" && parsed.all !== "-all") {
      if (tone !== "fail") tone = "warn";
      problems.push("it does not end with ~all or -all");
    }
    if (count > 10) {
      if (tone !== "fail") tone = "warn";
      problems.push("it uses " + count + " DNS lookups, and receivers return an error above 10");
    } else if (info && info.incomplete) {
      if (tone !== "fail") tone = "warn";
      problems.push("nested includes could not all be counted (at least " + count + " lookups, limit 10)");
    }
    var qualifier = parsed.all === "~all" || parsed.all === "-all" ? parsed.all : "";
    if (tone === "pass") {
      var lookupWord = count === 1 ? "lookup" : "lookups";
      return card("spf", "SPF", "pass", "Pass", "One SPF record ends with " + qualifier + " and uses " + count + " DNS " + lookupWord + ", under the limit of 10.", "When you add a sending service, edit this record instead of adding a second one.");
    }
    var meaning = "This SPF record needs a fix: " + problems.join(", and ") + ".";
    var fix = parsed.all === "+all"
      ? "Change +all to ~all or -all so only the servers you list are allowed."
      : (count > 10
        ? "Remove include, a, mx, ptr, exists, or redirect terms, or flatten includes, until the record stays at 10 lookups or fewer."
        : "Keep one TXT record, end it with ~all or -all, and stay at 10 DNS lookups or fewer.");
    return card("spf", "SPF", tone, tone === "fail" ? "Fail" : "Warn", meaning, fix);
  }

  function dmarcPolicy(txt) {
    var m = String(txt || "").match(/(?:^|;)\s*p\s*=\s*([a-z]+)/i);
    return m ? m[1].toLowerCase() : "";
  }

  function hasRua(txt) {
    return /(?:^|;)\s*rua\s*=\s*mailto:/i.test(String(txt || ""));
  }

  function gradeDmarc(records) {
    var found = [];
    var all = records || [];
    for (var i = 0; i < all.length; i++) if (isDmarc(all[i])) found.push(String(all[i]).trim());
    if (!found.length) return card("dmarc", "DMARC", "fail", "Fail", "No DMARC record was found at _dmarc, so receivers are not told what to do when a message fails checks.", "Add one TXT record at _dmarc that starts with v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com, then move the policy once reports look clean.");
    if (found.length > 1) return card("dmarc", "DMARC", "fail", "Fail", "More than one DMARC record was found, so receivers may ignore them.", "Keep a single TXT record at _dmarc.");
    var policy = dmarcPolicy(found[0]);
    var rua = hasRua(found[0]);
    if (policy === "reject" || policy === "quarantine") {
      if (!rua) return card("dmarc", "DMARC", "warn", "Warn", "The policy is " + policy + ", but there is no rua address, so you will not receive aggregate reports.", "Add rua=mailto:dmarc@yourdomain.com to the same TXT record at _dmarc.");
      var action = policy === "reject" ? "failing mail is blocked" : "failing mail is treated as spam";
      return card("dmarc", "DMARC", "pass", "Pass", "The DMARC policy is " + policy + " and rua is set, so " + action + " and you receive reports.", "Leave this DMARC record in place.");
    }
    if (policy === "none") return card("dmarc", "DMARC", "warn", "Warn", "p=none only monitors. Receivers can still deliver mail that fails DMARC.", "Keep the rua address. Change p=none to p=quarantine after reports show your real mail aligns, then to p=reject.");
    return card("dmarc", "DMARC", "warn", "Warn", "This DMARC record does not set a policy receivers can act on.", "Set p=none, p=quarantine, or p=reject on the TXT record at _dmarc, and add an rua address.");
  }

  function dkimKey(txt) {
    var m = String(txt || "").match(/(?:^|;)\s*p\s*=\s*([^;]*)/i);
    if (!m) return null;
    return m[1].replace(/\s+/g, "");
  }

  function gradeDkim(result) {
    var found = (result && result.found) || [];
    var revoked = (result && result.revoked) || [];
    var unknown = !!(result && result.unknown);
    if (found.length) {
      var listed = found.length > 3 ? found.slice(0, 3).join(", ") + ", and " + (found.length - 3) + " more" : joinNames(found);
      var extra = unknown ? " Some other selectors could not be checked." : "";
      return card("dkim", "DKIM", "pass", "Pass", "A DKIM key was found at " + listed + "." + extra, "Leave the key published, and turn signing on at your email provider if it is not already.");
    }
    if (unknown && !revoked.length) return card("dkim", "DKIM", "warn", "Warn", "The common DKIM selectors could not be checked.", "Try the check again. If it still fails, publish the selector from your email provider as a TXT record under _domainkey.");
    if (revoked.length) return card("dkim", "DKIM", "warn", "Warn", "Common selectors are published with an empty key, so they cannot verify mail. A custom selector may still exist.", "Publish a TXT record with a non-empty p= value from your email provider. The inbox setup checker can test one selector you type.");
    return card("dkim", "DKIM", "warn", "Warn", "No DKIM key was found at the common selectors. A custom selector may still exist.", "Publish the selector your email provider gives you as a TXT record at that name under _domainkey. The inbox setup checker can test one selector you type.");
  }

  function gradeBimi(records) {
    var found = [];
    var other = false;
    var all = records || [];
    for (var i = 0; i < all.length; i++) {
      if (isBimi(all[i])) found.push(String(all[i]).trim());
      else if (String(all[i] || "").trim()) other = true;
    }
    if (found.length) return card("bimi", "BIMI", "pass", "Pass", "A BIMI record is published. BIMI is optional and does not decide inbox placement.", "Leave it until you want a logo shown. It still needs DMARC at quarantine or reject before most inboxes will display it.");
    if (other) return card("bimi", "BIMI", "warn", "Warn", "A TXT record at default._bimi is not a BIMI record.", "Publish a TXT record that starts with v=BIMI1, or remove the stray record. BIMI is optional.");
    return card("bimi", "BIMI", "opt", "Optional", "No BIMI record. BIMI is optional and does not decide whether mail reaches the inbox.", "Skip BIMI until DMARC is at quarantine or reject. A logo record is not required for delivery.");
  }

  function ctaKind(cards) {
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].tone === "fail" || cards[i].tone === "warn") return "gap";
    }
    return "clean";
  }

  function errCard(id, title) {
    return card(id, title, "warn", "Warn", "This lookup did not answer, so the record could not be checked.", "Try again in a moment. If it keeps failing, check the record at your DNS host.");
  }

  var api = {
    SELECTORS: SELECTORS,
    GAP_COPY: GAP_COPY,
    CLEAN_COPY: CLEAN_COPY,
    normalizeDomain: normalizeDomain,
    validDomain: validDomain,
    parseTxt: parseTxt,
    txtsFrom: txtsFrom,
    mxsFrom: mxsFrom,
    parseSpf: parseSpf,
    gradeMx: gradeMx,
    gradeSpf: gradeSpf,
    gradeDmarc: gradeDmarc,
    gradeDkim: gradeDkim,
    gradeBimi: gradeBimi,
    ctaKind: ctaKind,
    dkimKey: dkimKey
  };
  if (typeof window !== "undefined") window.DeliverabilityCheck = api;

  function lookup(name, type) {
    function once(url, accept) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 8000);
      var headers = accept ? { accept: accept } : {};
      return fetch(url, { headers: headers, signal: ctrl.signal, cache: "no-store" }).then(function (res) {
        if (!res.ok) throw new Error("http");
        return res.json();
      }).then(function (data) {
        if (!data || typeof data.Status !== "number") throw new Error("bad");
        return data;
      }).finally(function () { clearTimeout(timer); });
    }
    var q = "name=" + encodeURIComponent(name) + "&type=" + encodeURIComponent(type);
    return once("https://cloudflare-dns.com/dns-query?" + q, "application/dns-json").catch(function () {
      return once("https://dns.google/resolve?" + q, "");
    });
  }

  function settled(promise, map) {
    return promise.then(function (data) {
      return { error: false, status: data.Status, records: map(data) };
    }, function () {
      return { error: true, status: null, records: [] };
    });
  }

  function spfRecordsOf(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) if (isSpf(list[i])) out.push(String(list[i]).trim());
    return out;
  }

  function countSpf(domain, record, state) {
    var key = String(domain || "").toLowerCase();
    if (state.seen[key]) { state.loop = true; return Promise.resolve(); }
    state.seen[key] = true;
    var parsed = parseSpf(record);
    state.count += parsed.lookups;
    if (state.count > 10) return Promise.resolve();
    var next = [];
    if (parsed.redirect && !parsed.all) next.push(parsed.redirect);
    for (var i = 0; i < parsed.includes.length; i++) next.push(parsed.includes[i]);
    var chain = Promise.resolve();
    next.forEach(function (host) {
      chain = chain.then(function () {
        if (state.count > 10) return;
        if (state.queries >= 12) { state.incomplete = true; return; }
        state.queries++;
        return settled(lookup(host, "TXT"), txtsFrom).then(function (packet) {
          if (packet.error || packet.status === 3) { state.incomplete = true; return; }
          var spf = spfRecordsOf(packet.records);
          if (!spf.length) { state.incomplete = true; return; }
          if (spf.length > 1) { state.nestedMulti = true; return; }
          return countSpf(host, spf[0], state);
        });
      });
    });
    return chain;
  }

  function readDkim(records) {
    var foundKey = false;
    var revoked = false;
    for (var i = 0; i < records.length; i++) {
      var key = dkimKey(records[i]);
      if (key) foundKey = true;
      else if (key === "" || /^v=dkim1(\s|;|$)/i.test(String(records[i] || "").trim())) revoked = true;
    }
    return { foundKey: foundKey, revoked: revoked };
  }

  function render(domain, cards, kind) {
    var root = document.getElementById("deliv-results");
    root.replaceChildren();
    var summary = document.createElement("p");
    summary.className = "checker-summary";
    summary.textContent = "Checked " + domain + ".";
    root.appendChild(summary);
    var grid = document.createElement("div");
    grid.className = "check-grid";
    for (var i = 0; i < cards.length; i++) {
      var item = cards[i];
      var art = document.createElement("article");
      art.className = "check-card is-" + item.tone;
      art.setAttribute("data-check", item.id);
      art.setAttribute("data-tone", item.tone);
      var header = document.createElement("header");
      var h = document.createElement("h3");
      h.textContent = item.title;
      var status = document.createElement("p");
      status.className = "check-status";
      status.textContent = item.label;
      header.appendChild(h);
      header.appendChild(status);
      var meaning = document.createElement("p");
      meaning.className = "check-mean";
      meaning.textContent = item.meaning;
      art.appendChild(header);
      art.appendChild(meaning);
      if (item.fix) {
        var fix = document.createElement("p");
        fix.className = "check-fix";
        fix.textContent = item.fix;
        art.appendChild(fix);
      }
      grid.appendChild(art);
    }
    root.appendChild(grid);
    var next = document.createElement("p");
    next.className = "checker-note";
    var genLink = document.createElement("a");
    genLink.href = "/tools/dmarc-spf-dkim-generator/";
    genLink.textContent = "Generate the missing record";
    var headerLink = document.createElement("a");
    headerLink.href = "/tools/email-header-analyzer/";
    headerLink.textContent = "Paste your headers to see what the receiving server decided";
    next.appendChild(genLink);
    next.appendChild(document.createTextNode(". "));
    next.appendChild(headerLink);
    next.appendChild(document.createTextNode("."));
    root.appendChild(next);
    var cta = document.createElement("div");
    cta.className = "checker-cta";
    cta.setAttribute("data-cta-kind", kind);
    var copy = document.createElement("p");
    copy.textContent = kind === "clean" ? CLEAN_COPY : GAP_COPY;
    var link = document.createElement("a");
    link.className = "btn btn-dark";
    link.href = BOOK;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("data-cta", "inline");
    link.textContent = "Book a 30-minute call";
    cta.appendChild(copy);
    cta.appendChild(link);
    root.appendChild(cta);
    root.hidden = false;
  }

  function renderMessage(text) {
    var root = document.getElementById("deliv-results");
    root.replaceChildren();
    var message = document.createElement("p");
    message.className = "checker-summary";
    message.setAttribute("data-check", "nxdomain");
    message.textContent = text;
    root.appendChild(message);
    root.hidden = false;
  }

  function boot() {
    var input = document.getElementById("deliv-domain");
    var button = document.getElementById("deliv-check");
    var error = document.getElementById("deliv-error");
    var results = document.getElementById("deliv-results");
    if (!input || !button) return;
    var runId = 0;

    function showError(message) {
      error.hidden = false;
      error.textContent = message;
      input.setAttribute("aria-invalid", "true");
    }

    function clearError() {
      error.hidden = true;
      error.textContent = "";
      input.removeAttribute("aria-invalid");
    }

    function run() {
      var domain = normalizeDomain(input.value);
      if (!domain || !validDomain(domain)) {
        showError("Enter a domain such as example.com.");
        results.replaceChildren();
        return;
      }
      clearError();
      var id = ++runId;
      button.disabled = true;
      button.textContent = "Checking";
      results.setAttribute("aria-busy", "true");
      var mxP = settled(lookup(domain, "MX"), mxsFrom);
      var txtP = settled(lookup(domain, "TXT"), txtsFrom);
      var dmarcP = settled(lookup("_dmarc." + domain, "TXT"), txtsFrom);
      var bimiP = settled(lookup("default._bimi." + domain, "TXT"), txtsFrom);
      var dkimPs = SELECTORS.map(function (sel) {
        return settled(lookup(sel + "._domainkey." + domain, "TXT"), txtsFrom).then(function (packet) {
          packet.selector = sel;
          return packet;
        });
      });
      Promise.all([mxP, txtP, dmarcP, bimiP, Promise.all(dkimPs)]).then(function (parts) {
        if (id !== runId) return;
        var mx = parts[0];
        var txt = parts[1];
        if ((mx.status === 3) || (txt.status === 3)) {
          renderMessage("This domain does not exist in DNS. Check the spelling.");
          return;
        }
        var spfRecs = txt.error ? null : spfRecordsOf(txt.records);
        var spfInfo = { count: 0, queries: 0, seen: {}, incomplete: false, loop: false, nestedMulti: false };
        var walk = Promise.resolve();
        if (spfRecs && spfRecs.length === 1) {
          var direct = parseSpf(spfRecs[0]);
          spfInfo.count = direct.lookups;
          var hosts = [];
          if (direct.redirect && !direct.all) hosts.push(direct.redirect);
          for (var n = 0; n < direct.includes.length; n++) hosts.push(direct.includes[n]);
          hosts.forEach(function (host) {
            walk = walk.then(function () {
              if (spfInfo.count > 10) return;
              if (spfInfo.queries >= 12) { spfInfo.incomplete = true; return; }
              spfInfo.queries++;
              return settled(lookup(host, "TXT"), txtsFrom).then(function (packet) {
                if (packet.error || packet.status === 3) { spfInfo.incomplete = true; return; }
                var nested = spfRecordsOf(packet.records);
                if (!nested.length) { spfInfo.incomplete = true; return; }
                if (nested.length > 1) { spfInfo.nestedMulti = true; return; }
                return countSpf(host, nested[0], spfInfo);
              });
            });
          });
          if (hosts.length) {
            spfInfo.seen[domain] = true;
            spfInfo.count = direct.lookups;
          }
        }
        return walk.then(function () {
          if (id !== runId) return;
          var found = [];
          var revoked = [];
          var unknown = false;
          var dkimParts = parts[4];
          for (var i = 0; i < dkimParts.length; i++) {
            var packet = dkimParts[i];
            if (packet.error) { unknown = true; continue; }
            var read = readDkim(packet.records);
            if (read.foundKey) found.push(packet.selector);
            else if (read.revoked) revoked.push(packet.selector);
          }
          var cards = [
            mx.error ? errCard("mx", "MX") : gradeMx(mx.records),
            txt.error ? errCard("spf", "SPF") : gradeSpf(txt.records, spfInfo),
            parts[2].error ? errCard("dmarc", "DMARC") : gradeDmarc(parts[2].records),
            gradeDkim({ found: found, revoked: revoked, unknown: unknown && !found.length }),
            parts[3].error ? card("bimi", "BIMI", "opt", "Optional", "BIMI could not be checked. BIMI is optional and does not decide inbox placement.", "Try again if you publish a logo record. Delivery does not depend on it.") : gradeBimi(parts[3].records)
          ];
          render(domain, cards, ctaKind(cards));
        });
      }).finally(function () {
        if (id !== runId) return;
        button.disabled = false;
        button.textContent = "Check domain";
        results.removeAttribute("aria-busy");
      });
    }

    button.addEventListener("click", run);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        run();
      }
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
