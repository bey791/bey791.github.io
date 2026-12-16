(function () {
  var BOOK = "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-spam-word-checker";

  function phrases() {
    return window.SpamPhrases;
  }

  function codePoints(s) {
    return Array.from(String(s || "")).length;
  }

  function words(text) {
    var tokens = String(text || "").trim().split(/\s+/);
    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      if (/[A-Za-z0-9]/.test(tokens[i])) out.push(tokens[i]);
    }
    return out;
  }

  function sentences(text) {
    var parts = String(text || "").split(/[.!?]+/);
    var n = 0;
    for (var i = 0; i < parts.length; i++) {
      if (/[A-Za-z0-9]/.test(parts[i])) n++;
    }
    return n;
  }

  function syllableCount(word) {
    var w = String(word || "").toLowerCase().replace(/[^a-z]/g, "");
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/e$/, "");
    var groups = w.match(/[aeiouy]+/g);
    return Math.max(1, groups ? groups.length : 1);
  }

  function flesch(text) {
    var w = words(text);
    var s = sentences(text);
    if (!w.length || !s) return null;
    var syl = 0;
    for (var i = 0; i < w.length; i++) syl += syllableCount(w[i]);
    var grade = 0.39 * (w.length / s) + 11.8 * (syl / w.length) - 15.59;
    return { grade: Math.round(grade * 10) / 10, words: w.length, short: w.length < 30 };
  }

  function capsWords(text) {
    var out = [];
    var re = /\b[A-Za-z]{2,}\b/g;
    var m;
    var src = String(text || "");
    while ((m = re.exec(src))) {
      if (m[0] === m[0].toUpperCase()) out.push(m[0]);
    }
    return out;
  }

  function links(text) {
    var out = [];
    var re = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
    var src = String(text || "");
    var m;
    while ((m = re.exec(src))) {
      out.push(m[0].replace(/[.,);:\]]+$/, ""));
    }
    return out;
  }

  var SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rb.gy", "tiny.cc"];

  function hostOf(url) {
    var raw = String(url || "");
    if (raw.slice(0, 4).toLowerCase() === "www.") raw = "http://" + raw;
    try {
      return new URL(raw).hostname.replace(/^www\./, "").toLowerCase();
    } catch (e) {
      return "";
    }
  }

  function shorteners(urls) {
    var out = [];
    for (var i = 0; i < urls.length; i++) {
      var host = hostOf(urls[i]);
      if (SHORTENERS.indexOf(host) !== -1 && out.indexOf(urls[i]) === -1) out.push(urls[i]);
    }
    return out;
  }

  function mergeTags(text) {
    var out = [];
    var re = /\{\{\s*[^}]+\}\}|\{[A-Za-z][A-Za-z0-9_.]*\}|\[[A-Z][A-Za-z]+(?:\s+[A-Za-z]+)+\]|%[A-Za-z][A-Za-z0-9_]*%/g;
    var src = String(text || "");
    var m;
    while ((m = re.exec(src))) {
      if (out.indexOf(m[0]) === -1) out.push(m[0]);
    }
    return out;
  }

  function analyze(subject, body) {
    var lib = phrases();
    var sub = String(subject || "");
    var bod = String(body || "");
    var subHits = lib.find(sub);
    var bodyHits = lib.find(bod);
    var grouped = lib.byCategory(subHits.concat(bodyHits));
    var urlList = links(sub + "\n" + bod);
    var grade = flesch(bod);
    var bodyWords = words(bod);
    var letters = /[A-Za-z]/.test(bod);
    return {
      subject: sub,
      body: bod,
      grouped: grouped,
      hitCount: subHits.length + bodyHits.length,
      subjectHtml: lib.highlight(sub),
      bodyHtml: lib.highlight(bod),
      caps: capsWords(sub + "\n" + bod),
      exclamations: (sub.match(/!/g) || []).length + (bod.match(/!/g) || []).length,
      urls: urlList,
      shorteners: shorteners(urlList),
      mergeTags: mergeTags(sub + "\n" + bod),
      subjectLength: codePoints(sub),
      wordCount: bodyWords.length,
      emptyBody: bod.trim() === "",
      linkOnly: !letters && urlList.length > 0 && bod.trim() !== "",
      grade: grade
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function render(result) {
    var root = document.getElementById("spam-results");
    root.replaceChildren();
    var summary = el("p", "checker-summary");
    if (!result.hitCount) {
      summary.textContent = "No commonly flagged phrases found. Wording is only one part of inbox placement.";
    } else {
      summary.textContent = result.hitCount === 1
        ? "1 phrase matched the list."
        : result.hitCount + " phrases matched the list.";
    }
    root.appendChild(summary);

    if (result.subject.trim()) {
      var sh = el("h3", "h3-look", "Subject");
      var sp = el("div", "hl-copy");
      sp.innerHTML = result.subjectHtml;
      root.appendChild(sh);
      root.appendChild(sp);
    }
    if (result.body.trim()) {
      var bh = el("h3", "h3-look", "Body");
      var bp = el("div", "hl-copy");
      bp.innerHTML = result.bodyHtml;
      root.appendChild(bh);
      root.appendChild(bp);
    }

    if (result.grouped.length) {
      var list = el("ul", "fact-list");
      result.grouped.forEach(function (group) {
        var li = el("li");
        var title = el("strong", "", group.label + ": ");
        li.appendChild(title);
        li.appendChild(document.createTextNode(group.phrases.join(", ")));
        var sug = el("p", "check-fix", group.suggestion);
        li.appendChild(sug);
        list.appendChild(li);
      });
      root.appendChild(list);
    }

    var facts = el("ul", "fact-list");
    function fact(text) {
      facts.appendChild(el("li", "", text));
    }
    fact("Subject length: " + result.subjectLength + (result.subjectLength === 1 ? " character." : " characters."));
    fact("ALL-CAPS words: " + (result.caps.length ? result.caps.join(", ") : "none."));
    fact("Exclamation marks: " + result.exclamations + ".");
    fact("Links: " + result.urls.length + ".");
    fact("URL shorteners (bit.ly, tinyurl, t.co, and similar): " + (result.shorteners.length ? result.shorteners.join(", ") : "none."));
    if (result.emptyBody) fact("The body is empty.");
    else if (result.linkOnly) fact("The body is only a link.");
    fact("Unfilled merge tags: " + (result.mergeTags.length ? result.mergeTags.join(", ") : "none."));
    fact("Body word count: " + result.wordCount + ".");
    if (!result.grade) fact("Flesch-Kincaid grade level: not computed. The body needs at least one sentence.");
    else fact("Flesch-Kincaid grade level: " + result.grade.grade + ". Computed in the browser from this text. It is not a spam score." + (result.grade.short ? " Short text makes this grade unstable." : ""));
    root.appendChild(facts);

    var cta = el("div", "checker-cta");
    cta.appendChild(el("p", "", "Want copy and a sending setup that land in the inbox?"));
    var link = el("a", "btn btn-dark", "Book a 30-minute call");
    link.href = BOOK;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("data-cta", "inline");
    cta.appendChild(link);
    root.appendChild(cta);
    root.hidden = false;
  }

  var api = { analyze: analyze, words: words, flesch: flesch, capsWords: capsWords, links: links, shorteners: shorteners, mergeTags: mergeTags };
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  function boot() {
    var subject = document.getElementById("spam-subject");
    var body = document.getElementById("spam-body");
    var button = document.getElementById("spam-check");
    var error = document.getElementById("spam-error");
    if (!subject || !body || !button) return;
    function run() {
      if (!subject.value.trim() && !body.value.trim()) {
        error.hidden = false;
        error.textContent = "Paste a subject line, an email body, or both.";
        return;
      }
      error.hidden = true;
      error.textContent = "";
      render(analyze(subject.value, body.value));
    }
    button.addEventListener("click", run);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
