(function () {
  var BOOK = "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-email-header-analyzer";
  var MULTI = {
    "co.uk": 1, "org.uk": 1, "ac.uk": 1, "gov.uk": 1, "com.au": 1, "net.au": 1, "org.au": 1,
    "co.nz": 1, "com.br": 1, "co.jp": 1, "com.mx": 1, "co.in": 1, "com.sg": 1, "com.tr": 1,
    "co.kr": 1, "com.ar": 1, "com.tw": 1, "co.id": 1, "com.hk": 1, "com.cn": 1, "com.my": 1,
    "co.il": 1, "com.ng": 1, "co.za": 1, "com.co": 1, "co.th": 1, "com.pk": 1, "co.ke": 1
  };

  function unfold(raw) {
    var text = String(raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var lines = text.split("\n");
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if ((line.charAt(0) === " " || line.charAt(0) === "\t") && out.length) {
        out[out.length - 1] += " " + line.replace(/^[ \t]+/, "");
      } else if (line.trim() === "" && out.length) {
        break;
      } else {
        out.push(line);
      }
    }
    return out;
  }

  function headersFrom(lines) {
    var list = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var cut = line.indexOf(":");
      if (cut <= 0) continue;
      list.push({ name: line.slice(0, cut).trim().toLowerCase(), value: line.slice(cut + 1).trim() });
    }
    return list;
  }

  function first(headers, name) {
    for (var i = 0; i < headers.length; i++) if (headers[i].name === name) return headers[i].value;
    return "";
  }

  function all(headers, name) {
    var out = [];
    for (var i = 0; i < headers.length; i++) if (headers[i].name === name) out.push(headers[i].value);
    return out;
  }

  function domainOf(value) {
    var raw = String(value || "").trim();
    var angled = raw.match(/<([^>]*)>/);
    if (angled) raw = angled[1];
    raw = raw.replace(/^mailto:/i, "").trim();
    if (!raw || raw === "<>") return "";
    var at = raw.lastIndexOf("@");
    var host = at === -1 ? raw : raw.slice(at + 1);
    host = host.replace(/^[\s"']+|[\s"';,]+$/g, "").replace(/\.+$/, "").toLowerCase();
    if (!/^[a-z0-9.-]+$/.test(host) || host.indexOf(".") === -1) return "";
    return host;
  }

  function addressText(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    return raw;
  }

  function orgDomain(host) {
    host = String(host || "").toLowerCase().replace(/\.+$/, "");
    if (host.slice(0, 4) === "www.") host = host.slice(4);
    var parts = host.split(".").filter(Boolean);
    if (parts.length <= 2) return parts.join(".");
    var last2 = parts.slice(-2).join(".");
    if (MULTI[last2] && parts.length >= 3) return parts.slice(-3).join(".");
    return last2;
  }

  function aligned(a, b) {
    if (!a || !b) return "missing";
    return orgDomain(a) === orgDomain(b) ? "pass" : "fail";
  }

  function methods(value) {
    var src = String(value || "");
    var re = /\b(spf|dkim|dmarc)\s*=\s*([a-z0-9]+)/ig;
    var found = [];
    var m;
    while ((m = re.exec(src))) {
      found.push({ name: m[1].toLowerCase(), result: m[2].toLowerCase(), at: m.index, end: m.index + m[0].length });
    }
    for (var i = 0; i < found.length; i++) {
      var next = found[i + 1] ? found[i + 1].at : src.length;
      found[i].body = src.slice(found[i].end, next);
    }
    return found;
  }

  function tag(body, name) {
    var re = new RegExp("(?:^|[\\s;])" + name.replace(".", "\\.") + "\\s*=\\s*([^\\s;]+)", "i");
    var m = String(body || "").match(re);
    if (!m) return "";
    return m[1].replace(/^@/, "").replace(/[;,]+$/g, "");
  }

  function tone(result) {
    if (!result) return "missing";
    if (result === "pass") return "pass";
    if (result === "none" || result === "neutral") return "missing";
    return "fail";
  }

  function labelFor(result, kind) {
    if (!result) return "Missing";
    if (result === "pass") return "Pass";
    if (result === "none" || result === "neutral") return result.charAt(0).toUpperCase() + result.slice(1);
    if (result === "softfail") return "Softfail";
    if (result === "temperror") return "Temperror";
    if (result === "permerror") return "Permerror";
    if (result === "fail") return "Fail";
    return result;
  }

  function dkimTags(value) {
    var tags = {};
    String(value || "").split(";").forEach(function (part) {
      var cut = part.indexOf("=");
      if (cut === -1) return;
      var key = part.slice(0, cut).trim().toLowerCase();
      var val = part.slice(cut + 1).trim();
      if (key) tags[key] = val;
    });
    return { d: (tags.d || "").replace(/\.+$/, "").toLowerCase(), s: tags.s || "" };
  }

  function parseReceived(value) {
    var src = String(value || "");
    var date = "";
    var semi = src.lastIndexOf(";");
    if (semi !== -1) {
      date = src.slice(semi + 1).trim();
      src = src.slice(0, semi);
    }
    var fromM = src.match(/\bfrom\s+(\S+)/i);
    var byM = src.match(/\bby\s+(\S+)/i);
    return {
      from: fromM ? fromM[1].replace(/[;,]+$/g, "") : "",
      by: byM ? byM[1].replace(/[;,]+$/g, "") : "",
      date: date
    };
  }

  function formatDelay(ms) {
    if (ms == null || isNaN(ms)) return "";
    var sign = ms < 0 ? "-" : "";
    var sec = Math.round(Math.abs(ms) / 1000);
    if (sec < 60) return sign + sec + "s";
    var min = Math.round(sec / 60);
    if (min < 60) return sign + min + "m";
    var hr = Math.floor(min / 60);
    var rem = min % 60;
    return sign + hr + "h " + rem + "m";
  }

  function pickAuth(headers) {
    var names = ["authentication-results", "arc-authentication-results"];
    for (var n = 0; n < names.length; n++) {
      var values = all(headers, names[n]);
      for (var i = 0; i < values.length; i++) {
        var parsed = methods(values[i]);
        if (parsed.length) return { source: names[n], methods: parsed, raw: values[i] };
      }
    }
    return { source: "", methods: [], raw: "" };
  }

  function explain(id, result, extra) {
    extra = extra || "";
    if (id === "spf") {
      if (result === "pass") return "";
      if (!result) return "No SPF result was in the pasted headers.";
      if (result === "softfail") return "SPF softfail: the domain tells receivers the sending server is not listed, and asks them to treat the message with suspicion." + extra;
      if (result === "neutral" || result === "none") return "SPF did not pass or fail. The result in the header is " + result + ".";
      if (result === "temperror") return "SPF temperror: the check did not finish, which can be a DNS timeout.";
      if (result === "permerror") return "SPF permerror: the SPF record could not be used, which happens with two SPF records or more than 10 DNS lookups.";
      return "SPF failed: the server that sent the message is not in the domain's SPF record.";
    }
    if (id === "dkim") {
      if (result === "pass") return "";
      if (!result) return "No DKIM result was in the pasted headers.";
      if (result === "none") return "DKIM result is none: the header does not show a signature the receiver verified.";
      if (result === "temperror") return "DKIM temperror: the check did not finish.";
      if (result === "permerror") return "DKIM permerror: the signature or the DNS key could not be used.";
      return "DKIM failed: the signature did not match, which can happen if the message was changed in transit.";
    }
    if (id === "dmarc") {
      if (result === "pass") return "";
      if (!result) return "No DMARC result was in the pasted headers.";
      if (result === "none") return "DMARC result is none: the receiver did not apply a policy.";
      if (result === "temperror" || result === "permerror") return "DMARC " + result + ": the policy check did not complete.";
      return "DMARC failed: the message did not pass SPF or DKIM in alignment with the From domain.";
    }
    return "";
  }

  function parse(raw) {
    var lines = unfold(raw);
    var headers = headersFrom(lines);
    if (!headers.length) return { error: "These lines do not look like email headers. Paste the full original, including the lines that start with Received and Authentication-Results." };
    var from = first(headers, "from");
    var returnPath = first(headers, "return-path");
    var fromDomain = domainOf(from);
    var returnDomain = domainOf(returnPath);
    var auth = pickAuth(headers);
    var spf = null;
    var dmarc = null;
    var dkimAuth = [];
    auth.methods.forEach(function (item) {
      if (item.name === "spf" && !spf) spf = item;
      else if (item.name === "dmarc" && !dmarc) dmarc = item;
      else if (item.name === "dkim") dkimAuth.push(item);
    });
    var receivedSpf = first(headers, "received-spf");
    if (!spf && receivedSpf) {
      var word = (receivedSpf.match(/^([a-z0-9]+)/i) || [])[1] || "";
      if (word) spf = { name: "spf", result: word.toLowerCase(), body: receivedSpf, fromReceived: true };
    }
    var signatures = all(headers, "dkim-signature").map(dkimTags).filter(function (sig) { return sig.d || sig.s; });
    var dkimRows = [];
    if (dkimAuth.length) {
      dkimAuth.forEach(function (item) {
        var d = tag(item.body, "header.d") || domainOf(tag(item.body, "header.i"));
        var s = tag(item.body, "header.s") || "";
        dkimRows.push({ result: item.result, d: d, s: s });
      });
    }
    signatures.forEach(function (sig) {
      var already = false;
      for (var i = 0; i < dkimRows.length; i++) {
        if (dkimRows[i].d === sig.d && (dkimRows[i].s === sig.s || !dkimRows[i].s)) {
          if (!dkimRows[i].s) dkimRows[i].s = sig.s;
          if (!dkimRows[i].d) dkimRows[i].d = sig.d;
          already = true;
        }
      }
      if (!already) dkimRows.push({ result: "", d: sig.d, s: sig.s });
    });
    var dkimAlign = "missing";
    if (fromDomain && dkimRows.length) {
      dkimAlign = "fail";
      for (var k = 0; k < dkimRows.length; k++) {
        var one = aligned(dkimRows[k].d, fromDomain);
        dkimRows[k].alignment = one;
        if (one === "pass") dkimAlign = "pass";
      }
      if (dkimRows.every(function (row) { return row.alignment === "missing"; })) dkimAlign = "missing";
    }
    var spfResult = spf ? spf.result : "";
    var dmarcResult = dmarc ? dmarc.result : "";
    var dkimResult = "";
    if (dkimRows.some(function (row) { return row.result === "pass"; })) dkimResult = "pass";
    else if (dkimRows.some(function (row) { return row.result && tone(row.result) === "fail"; })) {
      dkimResult = (dkimRows.filter(function (row) { return tone(row.result) === "fail"; })[0] || {}).result || "fail";
    } else if (dkimRows.some(function (row) { return row.result; })) {
      dkimResult = dkimRows[0].result;
    }
    var hops = all(headers, "received").map(parseReceived);
    for (var h = 0; h < hops.length; h++) {
      var here = hops[h].date ? Date.parse(hops[h].date) : NaN;
      var below = hops[h + 1] && hops[h + 1].date ? Date.parse(hops[h + 1].date) : NaN;
      hops[h].delay = !isNaN(here) && !isNaN(below) ? formatDelay(here - below) : "";
    }
    var markerNames = ["x-spam-status", "x-spam-flag", "x-ms-exchange-organization-scl"];
    var markers = [];
    headers.forEach(function (header) {
      if (markerNames.indexOf(header.name) !== -1) markers.push({ name: header.name, value: header.value });
    });
    var explanations = [];
    [["spf", spfResult], ["dkim", dkimResult], ["dmarc", dmarcResult]].forEach(function (pair) {
      var text = explain(pair[0], pair[1]);
      if (text) explanations.push({ id: pair[0], text: text });
    });
    if (spfResult === "pass" && aligned(returnDomain, fromDomain) === "fail") {
      explanations.push({ id: "spf-align", text: "SPF passed for " + (returnDomain || "the Return-Path") + ", and that domain does not share an organizational domain with the From address" + (fromDomain ? " (" + fromDomain + ")" : "") + ". Relaxed alignment compares the registrable domain, so a subdomain of the From domain still aligns." });
    } else if (fromDomain && returnDomain && aligned(returnDomain, fromDomain) === "fail") {
      explanations.push({ id: "spf-align", text: "SPF alignment failed: the Return-Path domain " + returnDomain + " and the From domain " + fromDomain + " are not the same organizational domain." });
    }
    if (dkimResult === "pass" && dkimAlign === "fail") {
      explanations.push({ id: "dkim-align", text: "DKIM passed, and the d= domain does not match the From domain. DMARC can still fail when the passing signature is for a different domain." });
    } else if (dkimAlign === "fail") {
      explanations.push({ id: "dkim-align", text: "DKIM alignment failed: d= does not match the From domain." });
    }
    return {
      error: "",
      from: addressText(from),
      returnPath: addressText(returnPath),
      replyTo: addressText(first(headers, "reply-to")),
      subject: first(headers, "subject"),
      date: first(headers, "date"),
      messageId: first(headers, "message-id"),
      fromDomain: fromDomain,
      returnDomain: returnDomain,
      authSource: auth.source,
      spf: { result: spfResult, tone: tone(spfResult), label: labelFor(spfResult), alignment: aligned(returnDomain, fromDomain), mailfrom: spf ? (tag(spf.body, "smtp.mailfrom") || domainOf(tag(spf.body, "smtp.mailfrom"))) : "" },
      dkim: { result: dkimResult, tone: tone(dkimResult), label: labelFor(dkimResult), alignment: dkimAlign, rows: dkimRows },
      dmarc: { result: dmarcResult, tone: tone(dmarcResult), label: labelFor(dmarcResult), headerFrom: dmarc ? tag(dmarc.body, "header.from") : "" },
      hops: hops,
      markers: markers,
      explanations: explanations
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function alignLabel(value) {
    if (value === "pass") return "Pass";
    if (value === "fail") return "Fail";
    return "Missing";
  }

  function render(result) {
    var root = document.getElementById("hdr-results");
    root.replaceChildren();
    if (result.error) {
      var err = el("p", "checker-error", result.error);
      root.appendChild(err);
      root.hidden = false;
      return;
    }
    var source = result.authSource === "arc-authentication-results"
      ? "Read from ARC-Authentication-Results, because Authentication-Results had no SPF, DKIM, or DMARC result."
      : (result.authSource === "authentication-results"
        ? "Read from the first Authentication-Results header that names SPF, DKIM, or DMARC."
        : "No Authentication-Results header named SPF, DKIM, or DMARC. SPF falls back to Received-SPF when that line is present.");
    root.appendChild(el("p", "checker-summary", source));

    var table = document.createElement("table");
    table.className = "table";
    var thead = document.createElement("thead");
    var hr = document.createElement("tr");
    ["Check", "Result", "Alignment"].forEach(function (name) {
      var th = document.createElement("th");
      th.scope = "col";
      th.textContent = name;
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    function row(name, check, alignment) {
      var tr = document.createElement("tr");
      tr.setAttribute("data-check", name.toLowerCase());
      var th = document.createElement("th");
      th.scope = "row";
      th.textContent = name;
      var td1 = document.createElement("td");
      td1.textContent = check;
      td1.setAttribute("data-tone", check.toLowerCase() === "pass" ? "pass" : (check.toLowerCase() === "missing" || check.toLowerCase() === "none" || check.toLowerCase() === "neutral" ? "missing" : "fail"));
      var td2 = document.createElement("td");
      td2.textContent = alignment;
      tr.appendChild(th);
      tr.appendChild(td1);
      tr.appendChild(td2);
      tbody.appendChild(tr);
    }
    row("SPF", result.spf.label, alignLabel(result.spf.alignment));
    row("DKIM", result.dkim.label, alignLabel(result.dkim.alignment));
    row("DMARC", result.dmarc.label, result.dmarc.result === "pass" ? "Pass" : (result.dmarc.result ? "See result" : "Missing"));
    table.appendChild(tbody);
    root.appendChild(table);

    if (result.dkim.rows.length) {
      var dkimList = el("ul", "fact-list");
      result.dkim.rows.forEach(function (item) {
        var bits = [];
        if (item.result) bits.push(item.result);
        if (item.s) bits.push("s=" + item.s);
        if (item.d) bits.push("d=" + item.d);
        if (item.alignment) bits.push("alignment " + item.alignment);
        dkimList.appendChild(el("li", "", "DKIM signature: " + bits.join(", ")));
      });
      root.appendChild(dkimList);
    }

    var ids = el("ul", "fact-list");
    [
      ["From", result.from],
      ["Return-Path", result.returnPath],
      ["Reply-To", result.replyTo],
      ["Subject", result.subject],
      ["Date", result.date],
      ["Message-ID", result.messageId]
    ].forEach(function (pair) {
      if (!pair[1]) return;
      var li = el("li");
      li.appendChild(el("strong", "", pair[0] + ": "));
      li.appendChild(document.createTextNode(pair[1]));
      ids.appendChild(li);
    });
    if (ids.childNodes.length) root.appendChild(ids);

    if (result.explanations.length) {
      var notes = el("ul", "fact-list");
      result.explanations.forEach(function (item) {
        var li = el("li", "", item.text);
        li.setAttribute("data-explain", item.id);
        notes.appendChild(li);
      });
      root.appendChild(notes);
    }

    var path = el("div", "");
    path.appendChild(el("h3", "h3-look", "Sending path"));
    if (!result.hops.length) {
      path.appendChild(el("p", "", "No Received lines were in the paste."));
    } else {
      var ol = document.createElement("ol");
      ol.className = "fact-list";
      result.hops.forEach(function (hop, index) {
        var li = document.createElement("li");
        var bits = [];
        if (hop.from) bits.push("from " + hop.from);
        if (hop.by) bits.push("by " + hop.by);
        if (hop.date) bits.push(hop.date);
        var text = bits.join(" · ") || "Hop " + (index + 1);
        if (hop.delay) text += hop.delay.charAt(0) === "-" ? " · timestamp is " + hop.delay.slice(1) + " earlier than the hop below" : " · " + hop.delay + " after the hop below";
        li.textContent = text;
        ol.appendChild(li);
      });
      path.appendChild(el("p", "checker-note", "Newest hop first, in the order the header lists Received lines."));
      path.appendChild(ol);
    }
    root.appendChild(path);

    if (result.markers.length) {
      var marks = el("div", "");
      marks.appendChild(el("h3", "h3-look", "Spam markers, as written"));
      var ul = el("ul", "fact-list");
      result.markers.forEach(function (marker) {
        ul.appendChild(el("li", "", marker.name + ": " + marker.value));
      });
      marks.appendChild(el("p", "checker-note", "Shown as the header wrote them. This page does not turn a marker into a score."));
      marks.appendChild(ul);
      root.appendChild(marks);
    }

    var cta = el("div", "checker-cta");
    cta.appendChild(el("p", "", "Header showing failures?"));
    var link = el("a", "btn btn-dark", "Book a 30-minute call");
    link.href = BOOK;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("data-cta", "inline");
    cta.appendChild(link);
    root.appendChild(cta);
    root.hidden = false;
  }

  var api = { parse: parse, unfold: unfold, orgDomain: orgDomain, domainOf: domainOf, aligned: aligned };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.HeaderAnalyzer = api;

  function boot() {
    var input = document.getElementById("hdr-input");
    var button = document.getElementById("hdr-check");
    var error = document.getElementById("hdr-error");
    if (!input || !button) return;
    function run() {
      if (!input.value.trim()) {
        error.hidden = false;
        error.textContent = "Paste the full email headers.";
        return;
      }
      error.hidden = true;
      error.textContent = "";
      render(parse(input.value));
    }
    button.addEventListener("click", run);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
