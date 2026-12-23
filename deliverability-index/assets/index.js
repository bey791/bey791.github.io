/* Be Leaded AI Search & Deliverability Index: copy buttons and table sorting.
   Builds no markup from data; uses textContent and DOM moves only. */
(function () {
  "use strict";
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function markDone(btn) {
    btn.setAttribute("data-done", "");
    var label = btn.getAttribute("data-di-label");
    if (!label) {
      label = btn.textContent;
      btn.setAttribute("data-di-label", label);
    }
    var last = btn.lastChild;
    if (last && last.nodeType === 3) last.nodeValue = btn.getAttribute("data-t-done") || "Copied";
    setTimeout(function () {
      btn.removeAttribute("data-done");
      if (last && last.nodeType === 3) last.nodeValue = label;
    }, 1600);
  }
  function sortTable(btn) {
    var box = btn.closest("[data-di-table]");
    if (!box) return;
    var key = btn.getAttribute("data-di-sort");
    var table = box.querySelector("table");
    var tbody = table && table.tBodies[0];
    if (!tbody) return;
    var th = table.querySelector('th .di-sort[data-di-sort="' + key + '"]');
    th = th ? th.parentNode : null;
    var prev = th ? th.getAttribute("aria-sort") : null;
    var numeric = key !== "domain" && key !== "vertical" && key !== "bots" && key !== "dmarc" && key !== "checks";
    var dir;
    if (btn.classList.contains("di-sort-btn")) dir = key === "domain" || key === "rank" ? 1 : -1;
    else dir = prev === (numeric && key !== "rank" ? "descending" : "ascending") ? -1 : 1;
    if (!btn.classList.contains("di-sort-btn") && prev) dir = prev === "ascending" ? -1 : 1;
    if (!btn.classList.contains("di-sort-btn") && !prev) dir = key === "rank" || key === "domain" || key === "vertical" ? 1 : -1;
    var rows = Array.prototype.slice.call(tbody.rows);
    rows.sort(function (a, b) {
      var x = a.getAttribute("data-" + key) || "";
      var y = b.getAttribute("data-" + key) || "";
      var c;
      if (key === "grade") {
        var order = { A: 5, B: 4, C: 3, D: 2, F: 1 };
        c = (order[x] || 0) - (order[y] || 0);
      } else if (numeric) c = Number(x) - Number(y);
      else c = x.localeCompare(y);
      if (c === 0) c = Number(a.getAttribute("data-rank")) - Number(b.getAttribute("data-rank"));
      return c * dir;
    });
    rows.forEach(function (r) { tbody.appendChild(r); });
    Array.prototype.forEach.call(table.querySelectorAll("th[aria-sort]"), function (h) { h.removeAttribute("aria-sort"); });
    if (!th) {
      var hs = table.querySelectorAll("thead th");
      Array.prototype.forEach.call(hs, function (h) {
        var b = h.querySelector(".di-sort");
        if (b && b.getAttribute("data-di-sort") === key) th = h;
      });
    }
    if (th) th.setAttribute("aria-sort", dir === 1 ? "ascending" : "descending");
    Array.prototype.forEach.call(box.querySelectorAll(".di-sort-btn"), function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-di-sort") === key ? "true" : "false");
    });
  }
  document.addEventListener("click", function (e) {
    var t = e.target;
    var c = t.closest && t.closest("[data-di-copy]");
    if (c) {
      var text = c.getAttribute("data-di-copy") || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { markDone(c); }, function () { if (fallbackCopy(text)) markDone(c); });
      } else if (fallbackCopy(text)) markDone(c);
      return;
    }
    var s = t.closest && t.closest("[data-di-sort]");
    if (s) sortTable(s);
  });
})();
