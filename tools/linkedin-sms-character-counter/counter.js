(function () {
  var BOOK = "https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-linkedin-sms-character-counter";

  /* GSM 7-bit default alphabet and extension table, 3GPP TS 23.038.
     Single-segment and concatenated lengths, 3GPP TS 23.040 clause 9.2.3.24.1. */
  var BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
  var EXT = "\f^{}\\[~]|€";

  var FIELDS = {
    connection: {
      label: "LinkedIn connection note",
      limit: 200,
      unit: "characters",
      note: "LinkedIn's current Personalize invitations page says each note can be up to 200 characters. An older help page still says Premium notes can be 300. This counter uses 200."
    },
    message: {
      label: "LinkedIn message",
      limit: null,
      unit: "characters",
      note: "LinkedIn's messaging help does not publish a character limit for messages to connections. This counter does not invent one."
    },
    "inmail-subject": {
      label: "LinkedIn InMail subject",
      limit: 200,
      unit: "characters",
      note: "Both current InMail help pages cap the subject at 200 characters."
    },
    "inmail-body": {
      label: "LinkedIn InMail body",
      limit: 2000,
      unit: "characters",
      note: "Send an InMail Message, the more recently updated page, says the body can be up to 2,000 characters. The older InMail character limits page says 1,900. This counter uses 2,000."
    },
    post: {
      label: "LinkedIn post",
      limit: 3000,
      unit: "characters",
      note: "LinkedIn's Post and share updates page says posts can contain up to 3,000 characters."
    },
    sms: {
      label: "SMS",
      limit: null,
      unit: "SMS length",
      note: "A single GSM-7 message holds 160 characters. Past that, each segment holds 153, because the concatenation header takes 7 characters (3GPP TS 23.040). UCS-2 holds 70, then 67 per segment. Characters in the GSM extension table, including € [ ] { } \\ ^ ~ |, count as two. One character outside GSM-7, including emoji, switches the whole message to UCS-2, and an emoji outside the Basic Multilingual Plane counts as two UCS-2 characters."
    }
  };

  function codePoints(s) {
    return Array.from(String(s || ""));
  }

  function words(text) {
    return String(text || "").trim().split(/\s+/).filter(function (token) { return /\S/.test(token); }).length;
  }

  function gsmUnits(text) {
    var chars = codePoints(text);
    var units = 0;
    var extended = 0;
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      if (BASIC.indexOf(ch) !== -1) units += 1;
      else if (EXT.indexOf(ch) !== -1) { units += 2; extended += 1; }
      else return null;
    }
    return { units: units, extended: extended };
  }

  function sms(text) {
    var src = String(text || "");
    var gsm = gsmUnits(src);
    if (gsm) {
      var segments = gsm.units === 0 ? 0 : (gsm.units <= 160 ? 1 : Math.ceil(gsm.units / 153));
      return {
        encoding: "GSM-7",
        units: gsm.units,
        extended: gsm.extended,
        single: 160,
        perSegment: 153,
        segments: segments,
        ucsNote: ""
      };
    }
    var ucs = src.length;
    var segmentsU = ucs === 0 ? 0 : (ucs <= 70 ? 1 : Math.ceil(ucs / 67));
    var points = codePoints(src).length;
    return {
      encoding: "UCS-2",
      units: ucs,
      extended: 0,
      single: 70,
      perSegment: 67,
      segments: segmentsU,
      ucsNote: points !== ucs ? "Unicode code points: " + points + ". UCS-2 characters: " + ucs + ". Emoji outside the Basic Multilingual Plane use two UCS-2 characters." : ""
    };
  }

  function analyze(text, fieldId) {
    var field = FIELDS[fieldId] || FIELDS.connection;
    var src = String(text || "");
    var points = codePoints(src).length;
    var base = {
      field: field,
      fieldId: fieldId,
      characters: points,
      words: src.trim() ? words(src) : 0,
      sms: fieldId === "sms" ? sms(src) : null
    };
    if (fieldId === "sms") {
      var info = base.sms;
      var limit = info.segments <= 1 ? info.single : info.perSegment * info.segments;
      base.used = info.units;
      base.limit = info.single;
      base.remaining = info.units <= info.single ? info.single - info.units : 0;
      base.over = info.segments > 1;
      base.overBy = info.segments > 1 ? info.units - info.single : 0;
      base.splitLimit = limit;
      return base;
    }
    base.used = points;
    base.limit = field.limit;
    base.remaining = field.limit == null ? null : Math.max(0, field.limit - points);
    base.over = field.limit != null && points > field.limit;
    base.overBy = base.over ? points - field.limit : 0;
    return base;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function render(result) {
    var root = document.getElementById("count-results");
    root.replaceChildren();
    var summary = el("p", "checker-summary");
    if (result.fieldId === "sms") {
      summary.textContent = result.sms.encoding + ", " + result.sms.units + (result.sms.units === 1 ? " unit, " : " units, ") + result.sms.segments + (result.sms.segments === 1 ? " segment." : " segments.");
    } else if (result.limit == null) {
      summary.textContent = result.characters + (result.characters === 1 ? " character" : " characters") + ", " + result.words + (result.words === 1 ? " word." : " words.");
    } else {
      summary.textContent = result.used + " of " + result.limit + " characters.";
    }
    root.appendChild(summary);

    if (result.limit != null) {
      var meter = el("div", "meter" + (result.over ? " is-over" : ""));
      var bar = document.createElement("span");
      var pct = result.limit ? Math.min(100, Math.round((result.used / result.limit) * 100)) : 0;
      bar.style.width = pct + "%";
      meter.appendChild(bar);
      root.appendChild(meter);
      var remain = el("p", "");
      if (result.fieldId === "sms") {
        if (!result.over) remain.textContent = result.remaining + " characters left in a single segment.";
        else remain.textContent = "Past a single segment by " + result.overBy + ". Segments: " + result.sms.segments + ".";
      } else if (result.over) {
        remain.textContent = "Over the published limit by " + result.overBy + ".";
      } else {
        remain.textContent = result.remaining + " characters left.";
      }
      root.appendChild(remain);
    }

    var facts = el("ul", "fact-list");
    if (result.fieldId !== "sms") {
      facts.appendChild(el("li", "", "Characters, counted as Unicode code points: " + result.characters + "."));
      facts.appendChild(el("li", "", "Words: " + result.words + "."));
      facts.appendChild(el("li", "", result.field.note));
    } else {
      facts.appendChild(el("li", "", "Encoding: " + result.sms.encoding + "."));
      facts.appendChild(el("li", "", "Single segment: " + result.sms.single + ". Each further segment: " + result.sms.perSegment + "."));
      facts.appendChild(el("li", "", "Segments: " + result.sms.segments + "."));
      if (result.sms.extended) facts.appendChild(el("li", "", "GSM extension characters in this message: " + result.sms.extended + ". Each one counts as two."));
      if (result.sms.ucsNote) facts.appendChild(el("li", "", result.sms.ucsNote));
      facts.appendChild(el("li", "", "Unicode code points: " + result.characters + ". Words: " + result.words + "."));
      facts.appendChild(el("li", "", result.field.note));
    }
    root.appendChild(facts);

    var cta = el("div", "checker-cta");
    cta.appendChild(el("p", "", "Want LinkedIn and SMS outreach run for you?"));
    var link = el("a", "btn btn-dark", "Book a 30-minute call");
    link.href = BOOK;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("data-cta", "inline");
    cta.appendChild(link);
    root.appendChild(cta);
    root.hidden = false;
  }

  var api = { FIELDS: FIELDS, analyze: analyze, sms: sms, codePoints: codePoints };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.CharCounter = api;

  function boot() {
    var input = document.getElementById("count-text");
    var field = document.getElementById("count-field");
    var error = document.getElementById("count-error");
    if (!input || !field) return;
    function run() {
      error.hidden = true;
      render(analyze(input.value, field.value));
    }
    input.addEventListener("input", run);
    field.addEventListener("change", run);
    run();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
