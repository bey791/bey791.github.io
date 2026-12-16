(function () {
  var BOOK = "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-subject-line-tester";

  function lib() {
    if (typeof window !== "undefined" && window.SpamPhrases) return window.SpamPhrases;
    return require("../spam-word-checker/phrases.js");
  }

  function codePoints(s) {
    return Array.from(String(s || ""));
  }

  function truncate(s, n) {
    var chars = codePoints(s);
    if (chars.length <= n) return s;
    return chars.slice(0, n).join("") + "…";
  }

  function words(text) {
    return String(text || "").trim().split(/\s+/).filter(function (token) { return /[A-Za-z0-9]/.test(token); });
  }

  function capsWords(text) {
    var out = [];
    var re = /\b[A-Za-z]{2,}\b/g;
    var m;
    while ((m = re.exec(String(text || "")))) {
      if (m[0] === m[0].toUpperCase()) out.push(m[0]);
    }
    return out;
  }

  function mergeTags(text) {
    var out = [];
    var re = /\{\{\s*[^}]+\}\}|\{[A-Za-z][A-Za-z0-9_.]*\}|\[[A-Z][A-Za-z]+(?:\s+[A-Za-z]+)+\]|%[A-Za-z][A-Za-z0-9_]*%/g;
    var m;
    while ((m = re.exec(String(text || "")))) {
      if (out.indexOf(m[0]) === -1) out.push(m[0]);
    }
    return out;
  }

  function emojiCount(text) {
    var matches = String(text || "").match(/\p{Extended_Pictographic}/gu);
    return matches ? matches.length : 0;
  }

  function analyze(subject, preview, mode) {
    var phrases = lib();
    var sub = String(subject || "");
    var pre = String(preview || "");
    var combined = pre.trim() ? sub + " " + pre : sub;
    var hits = phrases.find(sub);
    var bangs = (sub.match(/!/g) || []).length;
    var questions = (sub.match(/\?/g) || []).length;
    var tags = mergeTags(sub + " " + pre);
    var prefixed = /^\s*(re|fwd|fw)\s*:/i.test(sub);
    var hasNumber = /\d/.test(sub);
    var personalized = tags.length > 0;
    var cold = mode !== "newsletter";
    var checks = [
      {
        id: "caps",
        tone: capsWords(sub).length ? "check" : "pass",
        text: capsWords(sub).length ? "ALL-CAPS words: " + capsWords(sub).join(", ") + "." : "No ALL-CAPS words."
      },
      {
        id: "punct",
        tone: bangs > 1 || questions > 1 ? "check" : "pass",
        text: bangs > 1 || questions > 1
          ? "More than one exclamation mark (" + bangs + ") or question mark (" + questions + ")."
          : "Exclamation marks: " + bangs + ". Question marks: " + questions + "."
      },
      {
        id: "emoji",
        tone: emojiCount(sub) ? "check" : "pass",
        text: "Emoji: " + emojiCount(sub) + "."
      },
      {
        id: "phrases",
        tone: hits.length ? "check" : "pass",
        text: hits.length
          ? "Phrases from the spam-word list: " + phrases.byCategory(hits).map(function (g) { return g.phrases.join(", "); }).join("; ") + "."
          : "No phrases from the spam-word list."
      },
      {
        id: "merge",
        tone: tags.length ? "check" : "pass",
        text: tags.length ? "Unfilled merge tags: " + tags.join(", ") + "." : "No unfilled merge tags."
      },
      {
        id: "prefix",
        tone: prefixed ? "check" : "pass",
        text: prefixed ? "Starts with Re: or Fwd:. That is a false thread unless this message is a real reply or forward." : "Does not start with Re: or Fwd:."
      },
      {
        id: "number",
        tone: hasNumber ? "pass" : "check",
        text: hasNumber ? "Contains a number." : "No number. Worth a look if the subject is generic."
      },
      {
        id: "personal",
        tone: personalized || !cold ? "pass" : "check",
        text: personalized
          ? "A personalization tag is present."
          : (cold ? "No personalization tag. Cold email subjects often name the company or a detail." : "No personalization tag. A newsletter can use the same subject for the whole list.")
      },
      {
        id: "length",
        tone: codePoints(sub).length > 60 ? "check" : "pass",
        text: codePoints(sub).length > 60
          ? "About 60 characters fit a desktop inbox preview. This subject is longer, so the end is cut off in that mockup."
          : "Subject length is within about 60 characters, the rough desktop inbox cutoff."
      }
    ];
    return {
      subject: sub,
      preview: pre,
      mode: cold ? "cold" : "newsletter",
      characters: codePoints(sub).length,
      words: words(sub).length,
      phone: truncate(combined, 35),
      desktop: truncate(combined, 60),
      checks: checks
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function render(result) {
    var root = document.getElementById("sub-results");
    root.replaceChildren();
    root.appendChild(el("p", "checker-summary", result.characters + " characters, " + result.words + (result.words === 1 ? " word." : " words.") + " Cutoffs below are approximate."));
    var phone = el("div", "mock");
    phone.appendChild(el("p", "checker-note", "Phone lock screen, about 35 characters"));
    phone.appendChild(el("p", "", result.phone || "(empty)"));
    var desk = el("div", "mock");
    desk.appendChild(el("p", "checker-note", "Desktop inbox, about 60 characters"));
    var line = el("p", "");
    if (result.preview.trim()) {
      var shown = result.desktop;
      var subChars = codePoints(result.subject);
      var head = subChars.length <= 60 ? result.subject : subChars.slice(0, 60).join("");
      line.appendChild(el("strong", "", head));
      var rest = shown.slice(head.length);
      if (rest) line.appendChild(el("span", "cut", rest));
    } else {
      line.textContent = result.desktop || "(empty)";
    }
    desk.appendChild(line);
    if (result.preview.trim()) desk.appendChild(el("p", "checker-note", "Preview text is shown after the subject, in the lighter part when it fits."));
    root.appendChild(phone);
    root.appendChild(desk);
    var list = el("ul", "fact-list");
    result.checks.forEach(function (check) {
      var li = el("li");
      li.setAttribute("data-tone", check.tone);
      li.setAttribute("data-check", check.id);
      var badge = el("strong", "", check.tone === "pass" ? "Pass. " : "Check. ");
      li.appendChild(badge);
      li.appendChild(document.createTextNode(check.text));
      list.appendChild(li);
    });
    root.appendChild(list);
    var cta = el("div", "checker-cta");
    cta.appendChild(el("p", "", "Want subject lines and copy written and sent for you?"));
    var link = el("a", "btn btn-dark", "Book a 30-minute call");
    link.href = BOOK;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("data-cta", "inline");
    cta.appendChild(link);
    root.appendChild(cta);
    root.hidden = false;
  }

  var api = { analyze: analyze, truncate: truncate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  function boot() {
    var subject = document.getElementById("sub-subject");
    var preview = document.getElementById("sub-preview");
    var button = document.getElementById("sub-check");
    var error = document.getElementById("sub-error");
    if (!subject || !button) return;
    function mode() {
      var picked = document.querySelector("input[name='sub-mode']:checked");
      return picked ? picked.value : "cold";
    }
    function run() {
      if (!subject.value.trim()) {
        error.hidden = false;
        error.textContent = "Enter a subject line.";
        return;
      }
      error.hidden = true;
      error.textContent = "";
      render(analyze(subject.value, preview ? preview.value : "", mode()));
    }
    button.addEventListener("click", run);
    subject.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); run(); }
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
