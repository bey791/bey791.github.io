/* Phrases commonly associated with spam filtering.
   Drawn from public lists, not a copy of either article:
   HubSpot, "Spam trigger words" (https://blog.hubspot.com/marketing/email-spam-trigger-words)
   Mailmeteor, "Spam words to avoid" (https://mailmeteor.com/blog/spam-words)
   The list is not exhaustive and does not describe how a filter works today.
   "quick question" is intentionally absent. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof root && root.window === root) root.SpamPhrases = api;
  else if (typeof window !== "undefined") window.SpamPhrases = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var CATEGORIES = [
    {
      id: "urgency",
      label: "Urgency",
      suggestion: "Urgency: name the date or the reason, instead of telling the reader to rush.",
      phrases: ["act now", "limited time", "once in a lifetime", "offer expires", "expires today", "while supplies last", "time is running out", "last chance", "don't miss out", "don't miss", "urgent"]
    },
    {
      id: "money",
      label: "Money and offers",
      suggestion: "Money and offers: say what the reader gets, instead of a promise about price or income.",
      phrases: ["one hundred percent free", "100% free", "risk free", "risk-free", "no obligation", "no cost", "no fees", "earn extra cash", "earn money", "make money", "extra income", "extra cash", "cash bonus", "be your own boss", "financial freedom", "double your income", "double your", "million dollars", "save big money", "save big", "lowest price", "free gift", "free money", "free access", "no strings attached", "money back", "pure profit", "guarantee", "guaranteed", "free"]
    },
    {
      id: "hype",
      label: "Hype",
      suggestion: "Hype: use one concrete detail, instead of a superlative.",
      phrases: ["will not believe your eyes", "unbelievable", "incredible deal", "incredible", "amazing offer", "amazing", "miracle"]
    },
    {
      id: "pressure",
      label: "Pressure",
      suggestion: "Pressure: ask for a reply or a time, and drop the command.",
      phrases: ["click below", "click here", "call now", "buy now", "order now", "apply now", "buy direct"]
    },
    {
      id: "claims",
      label: "Finance and medical claims",
      suggestion: "Finance and medical claims: these phrases are commonly associated with spam. State the plain fact if it belongs in the email.",
      phrases: ["consolidate your debt", "consolidate debt", "no credit check", "pre-approved", "avoid bankruptcy", "social security number", "work from home", "work at home", "lose weight", "weight loss", "cures baldness", "human growth hormone", "viagra", "cialis"]
    },
    {
      id: "cold",
      label: "Bulk-mail phrasing",
      suggestion: "Bulk-mail phrasing: these lines are commonly associated with mass mail. Say why you wrote, in one specific sentence.",
      phrases: ["this is not spam", "this isn't spam", "this isn't junk", "not spam", "you have been selected", "you are a winner", "you've won", "dear friend", "increase your sales", "increase sales"]
    }
  ];

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  var compiled = [];
  CATEGORIES.forEach(function (cat) {
    cat.phrases.forEach(function (phrase) {
      compiled.push({
        phrase: phrase,
        category: cat.id,
        label: cat.label,
        suggestion: cat.suggestion,
        re: new RegExp("(^|[^A-Za-z0-9])(" + escapeRe(phrase) + ")(?=$|[^A-Za-z0-9])", "gi")
      });
    });
  });
  compiled.sort(function (a, b) { return b.phrase.length - a.phrase.length; });

  function find(text) {
    var src = String(text || "");
    var taken = [];
    var hits = [];
    function overlaps(start, end) {
      for (var i = 0; i < taken.length; i++) {
        if (start < taken[i][1] && end > taken[i][0]) return true;
      }
      return false;
    }
    compiled.forEach(function (item) {
      item.re.lastIndex = 0;
      var m;
      while ((m = item.re.exec(src))) {
        var start = m.index + m[1].length;
        var end = start + m[2].length;
        if (overlaps(start, end)) continue;
        taken.push([start, end]);
        hits.push({
          start: start,
          end: end,
          text: m[2],
          phrase: item.phrase,
          category: item.category,
          label: item.label,
          suggestion: item.suggestion
        });
        if (m.index === item.re.lastIndex) item.re.lastIndex++;
      }
    });
    hits.sort(function (a, b) { return a.start - b.start; });
    return hits;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function highlight(text) {
    var src = String(text || "");
    var hits = find(src);
    var html = "";
    var cursor = 0;
    hits.forEach(function (hit) {
      html += escapeHtml(src.slice(cursor, hit.start));
      html += '<mark class="hit">' + escapeHtml(src.slice(hit.start, hit.end)) + "</mark>";
      cursor = hit.end;
    });
    html += escapeHtml(src.slice(cursor));
    return html;
  }

  function byCategory(hits) {
    var order = [];
    var map = {};
    hits.forEach(function (hit) {
      if (!map[hit.category]) {
        map[hit.category] = { id: hit.category, label: hit.label, suggestion: hit.suggestion, phrases: [] };
        order.push(map[hit.category]);
      }
      var shown = hit.text;
      if (map[hit.category].phrases.indexOf(shown) === -1 && map[hit.category].phrases.map(function (p) { return p.toLowerCase(); }).indexOf(shown.toLowerCase()) === -1) {
        map[hit.category].phrases.push(shown);
      }
    });
    return order;
  }

  return { CATEGORIES: CATEGORIES, find: find, highlight: highlight, byCategory: byCategory, escapeHtml: escapeHtml };
});
