(function () {
  var BOOK = "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-dmarc-spf-dkim-generator";
  var SERVICES = [
    { id: "google", label: "Google Workspace", include: "_spf.google.com" },
    { id: "microsoft", label: "Microsoft 365", include: "spf.protection.outlook.com" },
    { id: "zoho", label: "Zoho Mail", include: "zohomail.com" },
    { id: "ses", label: "Amazon SES", include: "amazonses.com" },
    { id: "mailgun", label: "Mailgun", include: "mailgun.org" },
    { id: "sendgrid", label: "SendGrid", include: "sendgrid.net" },
    { id: "mailchimp", label: "Mailchimp", include: "servers.mcsv.net" },
    { id: "mandrill", label: "Mandrill", include: "spf.mandrillapp.com" }
  ];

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

  function hostOf(term) {
    return String(term || "").split(/[/%]/)[0].replace(/\.+$/, "").toLowerCase();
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
      if (lower === "all") { all = (q || "+") + "all"; continue; }
      if (lower.indexOf("redirect=") === 0) { redirect = hostOf(term.slice(9)); lookups++; continue; }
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

  function isSpf(txt) { return /^v=spf1(\s|$)/i.test(String(txt || "").trim()); }
  function isDmarc(txt) { return /^v=dmarc1(\s|;|$)/i.test(String(txt || "").trim()); }

  function emailsOf(raw) {
    return String(raw || "").split(/[\s,]+/).map(function (s) {
      return s.replace(/^mailto:/i, "").trim();
    }).filter(Boolean);
  }

  function validEmail(s) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  }

  function buildDmarc(opts) {
    var warnings = [];
    var p = opts.p || "none";
    if (["none", "quarantine", "reject"].indexOf(p) === -1) p = "none";
    var parts = ["v=DMARC1", "p=" + p];
    if (opts.sp && opts.sp !== "same" && opts.sp !== p) {
      if (["none", "quarantine", "reject"].indexOf(opts.sp) !== -1) parts.push("sp=" + opts.sp);
    }
    ["rua", "ruf"].forEach(function (key) {
      var list = emailsOf(opts[key]);
      var good = [];
      list.forEach(function (email) {
        if (validEmail(email)) good.push("mailto:" + email);
        else warnings.push(key + " skipped an address that is not an email: " + email);
      });
      if (good.length) parts.push(key + "=" + good.join(","));
    });
    var adkim = opts.adkim === "s" ? "s" : "r";
    var aspf = opts.aspf === "s" ? "s" : "r";
    parts.push("adkim=" + adkim);
    parts.push("aspf=" + aspf);
    var pct = opts.pct === "" || opts.pct == null ? 100 : Number(opts.pct);
    if (!isFinite(pct) || pct < 0 || pct > 100 || Math.round(pct) !== pct) {
      warnings.push("pct must be a whole number from 0 to 100. It was left off the record.");
    } else if (pct !== 100) {
      parts.push("pct=" + pct);
    }
    if (opts.fo && /^(0|1|d|s)$/.test(opts.fo)) parts.push("fo=" + opts.fo);
    var domain = opts.domain || "";
    return {
      host: domain ? "_dmarc." + domain : "_dmarc",
      type: "TXT",
      value: parts.join("; ") + ";",
      warnings: warnings
    };
  }

  function splitTokens(raw) {
    return String(raw || "").split(/[\s,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function validIp4(token) {
    var bits = String(token || "").split("/");
    var ip = bits[0].split(".");
    if (ip.length !== 4) return false;
    for (var i = 0; i < 4; i++) {
      if (!/^\d{1,3}$/.test(ip[i]) || Number(ip[i]) > 255) return false;
    }
    if (bits.length === 1) return true;
    return bits.length === 2 && /^\d{1,2}$/.test(bits[1]) && Number(bits[1]) <= 32;
  }

  function validIp6(token) {
    var bits = String(token || "").split("/");
    if (!/^[0-9A-Fa-f:]+$/.test(bits[0]) || bits[0].indexOf(":") === -1) return false;
    if (bits.length === 1) return true;
    return bits.length === 2 && /^\d{1,3}$/.test(bits[1]) && Number(bits[1]) <= 128;
  }

  function includeHost(raw) {
    var s = String(raw || "").trim();
    s = s.replace(/^include:/i, "").replace(/\.+$/, "");
    return normalizeDomain(s);
  }

  function buildSpf(opts) {
    var warnings = [];
    var mechanisms = [];
    if (opts.a) mechanisms.push("a");
    if (opts.mx) mechanisms.push("mx");
    splitTokens(opts.ips).forEach(function (token) {
      if (token.toLowerCase().indexOf("ip4:") === 0) token = token.slice(4);
      if (token.toLowerCase().indexOf("ip6:") === 0) token = token.slice(4);
      if (validIp4(token)) mechanisms.push("ip4:" + token);
      else if (validIp6(token)) mechanisms.push("ip6:" + token);
      else warnings.push("Skipped an IP that is not IPv4 or IPv6: " + token);
    });
    var includes = [];
    (opts.services || []).forEach(function (id) {
      for (var i = 0; i < SERVICES.length; i++) {
        if (SERVICES[i].id === id && includes.indexOf(SERVICES[i].include) === -1) includes.push(SERVICES[i].include);
      }
    });
    if (opts.hubspot) {
      var hub = includeHost(opts.hubspotHost);
      if (!hub || !validDomain(hub)) warnings.push("HubSpot is selected, and the include host is missing. HubSpot does not publish one shared include. Copy the host from the domain connection screen. The record was built without it.");
      else if (includes.indexOf(hub) === -1) includes.push(hub);
    }
    splitTokens(opts.custom).forEach(function (token) {
      var host = includeHost(token);
      if (!host || !validDomain(host)) warnings.push("Skipped a custom include that is not a domain: " + token);
      else if (includes.indexOf(host) === -1) includes.push(host);
    });
    includes.forEach(function (host) { mechanisms.push("include:" + host); });
    var all = opts.all === "-all" ? "-all" : "~all";
    var value = "v=spf1" + (mechanisms.length ? " " + mechanisms.join(" ") : "") + " " + all;
    if (!mechanisms.length) warnings.push("This record authorizes no servers. Add a service, an IP, or the a or mx mechanism before you publish it.");
    var direct = parseSpf(value).lookups;
    return { host: opts.domain || "@", type: "TXT", value: value, warnings: warnings, directLookups: direct };
  }

  function countSpf(record) {
    var state = { count: 0, queries: 0, seen: {}, incomplete: false, loop: false, nestedMulti: false, capped: false };
    var parsed = parseSpf(record);
    state.count = parsed.lookups;
    var hosts = parsed.includes.slice();
    if (parsed.redirect && !parsed.all) hosts.push(parsed.redirect);
    function visit(host, depth) {
      if (state.count > 10) return Promise.resolve();
      if (state.seen[host]) { state.loop = true; return Promise.resolve(); }
      if (depth > 5) { state.capped = true; return Promise.resolve(); }
      if (state.queries >= 20) { state.incomplete = true; return Promise.resolve(); }
      state.seen[host] = true;
      state.queries++;
      return lookup(host, "TXT").then(function (data) {
        if (!data || data.Status === 3) { state.incomplete = true; return; }
        var recs = [];
        txtsFrom(data).forEach(function (txt) { if (isSpf(txt)) recs.push(String(txt).trim()); });
        if (!recs.length) { state.incomplete = true; return; }
        if (recs.length > 1) { state.nestedMulti = true; return; }
        var nested = parseSpf(recs[0]);
        state.count += nested.lookups;
        if (depth >= 5) {
          if (nested.includes.length || nested.redirect) state.capped = true;
          return;
        }
        if (state.count > 10) return;
        var next = [];
        if (nested.redirect && !nested.all) next.push(nested.redirect);
        for (var i = 0; i < nested.includes.length; i++) next.push(nested.includes[i]);
        var chain = Promise.resolve();
        next.forEach(function (child) {
          chain = chain.then(function () { return visit(child, depth + 1); });
        });
        return chain;
      }, function () { state.incomplete = true; });
    }
    var chain = Promise.resolve();
    hosts.forEach(function (host) {
      chain = chain.then(function () { return visit(host, 1); });
    });
    return chain.then(function () { return state; });
  }

  function lookupTxt(name) {
    return lookup(name, "TXT").then(function (data) {
      return { error: false, status: data.Status, records: txtsFrom(data) };
    }, function () {
      return { error: true, status: null, records: [] };
    });
  }

  function b64(buf) {
    var bytes = new Uint8Array(buf);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function pem(buf, label) {
    var raw = b64(buf);
    var lines = raw.match(/.{1,64}/g) || [];
    return "-----BEGIN " + label + "-----\n" + lines.join("\n") + "\n-----END " + label + "-----";
  }

  function generateDkim(bits) {
    var size = bits === 1024 ? 1024 : 2048;
    var subtle = (typeof crypto !== "undefined" && crypto.subtle) ? crypto.subtle : null;
    if (!subtle) return Promise.reject(new Error("WebCrypto is not available in this browser."));
    return subtle.generateKey({
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: size,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256"
    }, true, ["sign", "verify"]).then(function (pair) {
      return Promise.all([
        subtle.exportKey("spki", pair.publicKey),
        subtle.exportKey("pkcs8", pair.privateKey)
      ]);
    }).then(function (parts) {
      return { bits: size, p: b64(parts[0]), privatePem: pem(parts[1], "PRIVATE KEY") };
    });
  }

  function buildDkimRecord(selector, domain, p) {
    var sel = String(selector || "").trim().toLowerCase() || "google";
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(sel)) sel = "google";
    var host = sel + "._domainkey" + (domain ? "." + domain : "");
    return { selector: sel, host: host, type: "TXT", value: "v=DKIM1; k=rsa; p=" + p };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function copyButton(value, label) {
    var button = el("button", "btn", label || "Copy");
    button.type = "button";
    button.addEventListener("click", function () {
      var done = function () { button.textContent = "Copied"; setTimeout(function () { button.textContent = label || "Copy"; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(done, function () { fallback(); });
      } else fallback();
      function fallback() {
        var area = document.createElement("textarea");
        area.value = value;
        document.body.appendChild(area);
        area.select();
        try { document.execCommand("copy"); done(); } catch (e) {}
        area.remove();
      }
    });
    return button;
  }

  function recordBlock(title, host, type, value) {
    var card = el("article", "check-card");
    card.appendChild(el("h3", "", title));
    card.appendChild(el("p", "check-mean", "Host: " + host));
    card.appendChild(el("p", "check-mean", "Type: " + type));
    var pre = document.createElement("pre");
    pre.className = "rec";
    var code = document.createElement("code");
    code.textContent = value;
    pre.appendChild(code);
    card.appendChild(pre);
    card.appendChild(copyButton(value, "Copy record"));
    return card;
  }

  function warnList(items) {
    if (!items || !items.length) return null;
    var ul = el("ul", "fact-list");
    items.forEach(function (text) {
      var li = el("li", "", text);
      li.setAttribute("data-warn", "1");
      ul.appendChild(li);
    });
    return ul;
  }

  function ctaBlock() {
    var cta = el("div", "checker-cta");
    cta.appendChild(el("p", "", "Want these records set up and checked for you?"));
    var link = el("a", "btn btn-dark", "Book a 30-minute call");
    link.href = BOOK;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("data-cta", "inline");
    cta.appendChild(link);
    return cta;
  }

  function publishedBlock(title, packet, match) {
    var card = el("article", "check-card");
    card.appendChild(el("h3", "", title));
    if (!packet) return card;
    if (packet.error) {
      card.appendChild(el("p", "check-mean", "The current record could not be looked up."));
      return card;
    }
    if (packet.status === 3) {
      card.appendChild(el("p", "check-mean", "No TXT record. This name does not exist in DNS."));
      return card;
    }
    var found = (packet.records || []).filter(match || function () { return true; });
    if (!found.length) {
      card.appendChild(el("p", "check-mean", "No matching TXT record is published at this name."));
      if (packet.records && packet.records.length) card.appendChild(el("p", "checker-note", "Other TXT records were present and are not shown."));
      return card;
    }
    found.forEach(function (txt) {
      var pre = document.createElement("pre");
      pre.className = "rec";
      var code = document.createElement("code");
      code.textContent = txt;
      pre.appendChild(code);
      card.appendChild(pre);
    });
    return card;
  }

  function renderDmarc(built, current) {
    var root = document.getElementById("gen-results");
    root.replaceChildren();
    root.appendChild(recordBlock("New DMARC record", built.host, built.type, built.value));
    var warns = built.warnings.slice();
    if (current && !current.error) {
      var existing = (current.records || []).filter(isDmarc);
      if (existing.length > 1) warns.push("More than one DMARC record is published. Keep a single TXT record at _dmarc.");
    }
    var list = warnList(warns);
    if (list) root.appendChild(list);
    if (current) root.appendChild(publishedBlock("Published now", current, isDmarc));
    root.appendChild(el("p", "checker-note", "Publish this as one TXT record. If the host field at your DNS provider asks for the name relative to the domain, enter _dmarc."));
    root.appendChild(ctaBlock());
    root.hidden = false;
  }

  function renderSpf(built, count, current) {
    var root = document.getElementById("gen-results");
    root.replaceChildren();
    root.appendChild(recordBlock("New SPF record", built.host, built.type, built.value));
    var warns = built.warnings.slice();
    if (count) {
      var word = count.count === 1 ? "lookup" : "lookups";
      var line = "DNS lookups, including nested includes: " + count.count + " " + word + ". The limit is 10. Depth stops at 5.";
      if (count.count > 10) warns.push("This SPF record uses " + count.count + " DNS lookups. SPF fails with a permerror above 10.");
      else root.appendChild(el("p", "check-mean", line));
      if (count.capped) warns.push("Nested includes past depth 5 were not followed, so the lookup count can be low.");
      if (count.incomplete) warns.push("Some included domains did not answer, so the lookup count can be low.");
      if (count.loop) warns.push("An include pointed at a domain already counted.");
      if (count.nestedMulti) warns.push("An included domain publishes more than one SPF record.");
    }
    if (current && !current.error) {
      var existing = (current.records || []).filter(isSpf);
      if (existing.length) warns.push("You already have an SPF record. Merge into it; a domain must have only one SPF record.");
      if (existing.length > 1) warns.push("More than one SPF record is published. Delete the extras and keep a single TXT record.");
    }
    var list = warnList(warns);
    if (list) root.appendChild(list);
    if (current) root.appendChild(publishedBlock("Published SPF now", current, isSpf));
    root.appendChild(ctaBlock());
    root.hidden = false;
  }

  function renderDkim(record, keys, current, defaulted) {
    var root = document.getElementById("gen-results");
    root.replaceChildren();
    root.appendChild(recordBlock("New DKIM record", record.host, record.type, record.value));
    var priv = el("article", "check-card");
    priv.appendChild(el("h3", "", "Private key"));
    priv.appendChild(el("p", "check-mean", "This private key was created in your browser and has not been sent anywhere. Paste it into the mail server that will sign with this selector, then leave the page. This page does not store it. Generating again creates a different key."));
    var area = document.createElement("textarea");
    area.readOnly = true;
    area.value = keys.privatePem;
    area.setAttribute("aria-label", "DKIM private key");
    priv.appendChild(area);
    priv.appendChild(copyButton(keys.privatePem, "Copy private key"));
    root.appendChild(priv);
    var notes = [];
    if (defaulted) notes.push("Selector was empty, so the host uses google. Change it if your mail server expects another name.");
    notes.push("Google Workspace and Microsoft 365 generate DKIM keys in their admin consoles. Use this key for a mail server you run, or for a sender that asks you to paste a public key.");
    notes.push("The public value is " + keys.bits + " bits. If your DNS host limits one TXT string to 255 characters, split the value into adjacent quoted strings. They are still one record.");
    var list = warnList(notes);
    if (list) root.appendChild(list);
    if (current) root.appendChild(publishedBlock("Published DKIM now", current, function (txt) { return /v=DKIM1/i.test(txt) || /(?:^|;)\s*p\s*=/.test(txt); }));
    root.appendChild(ctaBlock());
    root.hidden = false;
  }

  function domainFromInput() {
    var input = document.getElementById("gen-domain");
    var domain = normalizeDomain(input.value);
    if (input.value.trim() && !validDomain(domain)) return { error: "Enter a domain such as example.com, or leave the field blank to build a record without a lookup." };
    return { domain: input.value.trim() ? domain : "" };
  }

  function boot() {
    var button = document.getElementById("gen-build");
    var error = document.getElementById("gen-error");
    var tabs = document.querySelectorAll("[data-gen-tab]");
    var panels = document.querySelectorAll("[data-gen-panel]");
    if (!button || !tabs.length) return;
    var runId = 0;

    function activeTab() {
      var on = document.querySelector("[data-gen-tab][aria-selected='true']");
      return on ? on.getAttribute("data-gen-tab") : "dmarc";
    }

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        tabs.forEach(function (other) { other.setAttribute("aria-selected", other === tab ? "true" : "false"); });
        panels.forEach(function (panel) {
          panel.hidden = panel.getAttribute("data-gen-panel") !== tab.getAttribute("data-gen-tab");
        });
        button.textContent = tab.getAttribute("data-gen-tab") === "dkim" ? "Generate DKIM key" : "Build record";
      });
    });

    var hub = document.getElementById("spf-hubspot");
    var hubHost = document.getElementById("spf-hubspot-wrap");
    if (hub && hubHost) {
      hub.addEventListener("change", function () { hubHost.hidden = !hub.checked; });
    }

    function showError(message) {
      error.hidden = false;
      error.textContent = message;
    }

    function run() {
      var parsed = domainFromInput();
      if (parsed.error) { showError(parsed.error); return; }
      error.hidden = true;
      error.textContent = "";
      var id = ++runId;
      var tab = activeTab();
      button.disabled = true;
      var idle = tab === "dkim" ? "Generate DKIM key" : "Build record";
      button.textContent = tab === "dkim" ? "Generating" : "Building";
      var domain = parsed.domain;
      var task;
      if (tab === "dmarc") {
        var built = buildDmarc({
          domain: domain,
          p: valueOf("dmarc-p"),
          sp: valueOf("dmarc-sp"),
          rua: valueOf("dmarc-rua"),
          ruf: valueOf("dmarc-ruf"),
          adkim: valueOf("dmarc-adkim"),
          aspf: valueOf("dmarc-aspf"),
          pct: valueOf("dmarc-pct"),
          fo: valueOf("dmarc-fo")
        });
        task = (domain ? lookupTxt("_dmarc." + domain) : Promise.resolve(null)).then(function (current) {
          if (id !== runId) return;
          renderDmarc(built, current);
        });
      } else if (tab === "spf") {
        var services = [];
        document.querySelectorAll("input[name='spf-svc']:checked").forEach(function (box) { services.push(box.value); });
        var spf = buildSpf({
          domain: domain,
          a: checked("spf-a"),
          mx: checked("spf-mx"),
          ips: valueOf("spf-ips"),
          services: services,
          hubspot: checked("spf-hubspot"),
          hubspotHost: valueOf("spf-hubspot-host"),
          custom: valueOf("spf-custom"),
          all: document.querySelector("input[name='spf-all']:checked") ? document.querySelector("input[name='spf-all']:checked").value : "~all"
        });
        task = Promise.all([
          countSpf(spf.value),
          domain ? lookupTxt(domain) : Promise.resolve(null)
        ]).then(function (parts) {
          if (id !== runId) return;
          renderSpf(spf, parts[0], parts[1]);
        });
      } else {
        var selectorInput = valueOf("dkim-selector");
        var bits = document.querySelector("input[name='dkim-bits']:checked");
        task = generateDkim(bits && Number(bits.value) === 1024 ? 1024 : 2048).then(function (keys) {
          var record = buildDkimRecord(selectorInput, domain, keys.p);
          var name = domain ? record.selector + "._domainkey." + domain : "";
          return (name ? lookupTxt(name) : Promise.resolve(null)).then(function (current) {
            if (id !== runId) return;
            renderDkim(record, keys, current, !selectorInput.trim());
          });
        });
      }
      task.catch(function (err) {
        if (id !== runId) return;
        showError(err && err.message ? err.message : "The record could not be built.");
      }).then(function () {
        if (id !== runId) return;
        button.disabled = false;
        button.textContent = idle;
      });
    }

    button.addEventListener("click", run);
    var domainInput = document.getElementById("gen-domain");
    if (domainInput) {
      domainInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); run(); }
      });
    }
  }

  function valueOf(id) {
    var node = document.getElementById(id);
    return node ? node.value : "";
  }

  function checked(id) {
    var node = document.getElementById(id);
    return !!(node && node.checked);
  }

  var api = {
    SERVICES: SERVICES,
    normalizeDomain: normalizeDomain,
    validDomain: validDomain,
    parseSpf: parseSpf,
    buildDmarc: buildDmarc,
    buildSpf: buildSpf,
    buildDkimRecord: buildDkimRecord,
    generateDkim: generateDkim,
    countSpf: countSpf,
    lookup: lookup
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RecordGenerator = api;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
