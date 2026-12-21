/* LinkedIn and SMS character counter: type once, see every limit at the same time. Limits and SMS math live in counter.js. */
(function (w, d) {
  "use strict";
  var B = w.BLT, C = w.CharCounter, $ = function (id) { return d.getElementById(id); };
  var inp = $("ct-in"), out = $("ct-out"), live = $("ct-live");
  if (!B || !C || !inp) return;
  var SLUG = "linkedin-sms-character-counter", e = B.esc, H = B.hist("counter"), lastSeg = 0, saveT, liveT, used = false;
  var ORDER = ["connection", "inmail-subject", "inmail-body", "post", "message", "sms"];
  var EXAMPLE = "Hi Priya, saw your team is hiring two SDRs. We help B2B teams book meetings with cold email, so your new reps start with a warm pipeline. Worth a quick chat next week?";
  function shell() {
    out.innerHTML = '<div class="t-res"><div class="t-table">' + ORDER.map(function (k) {
      var f = C.FIELDS[k];
      return '<div class="t-trow" id="ct-r-' + k + '"><div class="t-tsum"><span class="t-b"></span><span><span class="t-tname">' + e(f.label) + " " + B.tip(f.note, f.label) + '</span><span class="t-cnt"><b></b><span></span><span class="t-meter"><span></span></span></span>' + (k === "sms" ? '<span class="t-segs" aria-hidden="true"></span>' : "") + "</span><span></span></div></div>";
    }).join("") + "</div>" +
      '<div class="t-tb-row" style="margin-top:10px"><button type="button" class="t-tb" data-act="copy">' + B.icon("copy") + 'Copy text</button><button type="button" class="t-tb" data-act="clear-text">' + B.icon("again") + "Clear</button></div>" +
      B.resultCta(SLUG, "Counts are in. Book an outbound pipeline review of these results.", { id: "ct-cta", hidden: true }) +
      '<p class="t-privacy">LinkedIn counts are Unicode characters. SMS counts follow GSM-7 and UCS-2 segment rules. The count runs in this browser and nothing is sent to Be Leaded.</p></div>';
  }
  function paint() {
    var text = inp.value, any = text.length > 0;
    ORDER.forEach(function (k) {
      var r = C.analyze(text, k), el = $("ct-r-" + k), s, lab, main, sub, pct;
      if (k === "sms") {
        var m = r.sms;
        s = !any ? "wait" : m.segments <= 1 ? "pass" : "warn";
        lab = !any ? "Empty" : m.segments <= 1 ? "1 SMS" : m.segments + " SMS";
        main = m.units + " of " + (m.segments <= 1 ? m.single : m.perSegment * m.segments) + " " + m.encoding + " characters";
        sub = m.segments > 1 ? "Sent as " + m.segments + " parts of up to " + m.perSegment : m.single - m.units + " left in one SMS";
        pct = m.segments <= 1 ? m.units / m.single * 100 : 100;
        var segs = el.querySelector(".t-segs"), html = "";
        for (var i = 0; i < Math.max(1, m.segments); i++) {
          var cap = m.segments <= 1 ? m.single : m.perSegment, fill = m.segments <= 1 ? m.units : Math.min(cap, Math.max(0, m.units - i * cap));
          html += '<span class="t-seg-b' + (i >= lastSeg && i > 0 ? " is-new" : "") + '"><i style="width:' + Math.round(fill / cap * 100) + '%"></i><em>' + (i + 1) + "</em></span>";
        }
        segs.innerHTML = html; lastSeg = Math.max(1, m.segments);
      } else if (r.limit == null) {
        s = any ? "pass" : "wait"; lab = "No limit"; main = r.characters + " characters"; sub = "LinkedIn publishes no limit"; pct = 0;
      } else {
        s = !any ? "wait" : r.over ? "fail" : r.remaining < r.limit * 0.1 ? "warn" : "pass";
        lab = !any ? "Empty" : r.over ? "Over by " + r.overBy : "Fits";
        main = r.characters + " of " + r.limit; sub = r.over ? r.overBy + " over" : r.remaining + " left"; pct = Math.min(100, r.characters / r.limit * 100);
      }
      el.querySelector(".t-b").outerHTML = '<span class="t-b">' + B.badge(s === "wait" ? "wait" : s, lab).replace('<span class="t-spin" aria-hidden="true"></span>', "") + "</span>";
      el.querySelector(".t-cnt b").textContent = main;
      el.querySelector(".t-cnt>span:not(.t-meter)").textContent = sub;
      var mt = el.querySelector(".t-meter"); mt.setAttribute("data-s", s === "fail" ? "fail" : s === "warn" ? "warn" : "pass"); mt.firstChild.style.width = pct + "%";
    });
    var cp = Array.from(text).length, wd = text.trim() ? text.trim().split(/\s+/).length : 0;
    $("ct-stat").textContent = cp + (cp === 1 ? " character, " : " characters, ") + wd + (wd === 1 ? " word" : " words");
    var box = $("ct-cta") || out.querySelector(".t-cta");
    if (box) {
      if (any) B.paintCta(box, SLUG, "Counts are in. Book an outbound pipeline review of these results.", "results");
      else box.hidden = true;
    }
    if (any && !used) { used = true; B.ran(SLUG, { action: "count" }); }
    clearTimeout(liveT); liveT = setTimeout(function () { if (any) live.textContent = cp + " characters."; }, 1200);
    clearTimeout(saveT); saveT = setTimeout(function () { if (text.trim()) { H.add({ k: "last", t: Date.now(), v: text.slice(0, 5000) }); } }, 1500);
  }
  if (!out.querySelector(".t-table")) shell();
  paint();
  inp.addEventListener("input", paint);
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-act]");
    if (!t || !($("ct").contains(t) || out.contains(t))) return;
    var a = t.getAttribute("data-act");
    if (a === "example") { inp.value = EXAMPLE; paint(); inp.focus(); }
    else if (a === "last") { var x = H.all()[0]; if (x) { inp.value = x.v; paint(); } }
    else if (a === "copy") B.copy(inp.value).then(function (ok) { B.toast(ok ? "Text copied" : "Copy failed"); });
    else if (a === "clear-text") { inp.value = ""; lastSeg = 0; paint(); inp.focus(); }
  });
  var last = H.all()[0];
  if (last && last.v) { var b = $("ct-last"); if (b) b.hidden = false; }
})(window, document);
