/* Outbound calculator: one number in, the sending setup out. Sizes infrastructure only, never meetings or revenue. */
(function (w, d) {
  "use strict";
  var B = w.BLT, $ = function (id) { return d.getElementById(id); };
  var form = $("oc-form"), out = $("oc-out"), err = $("oc-err"), live = $("oc-live");
  if (!B || !form) return;
  var SLUG = "outbound-calculator", PAGE = "https://www.beleaded.com/tools/" + SLUG + "/", e = B.esc, cur = null;
  var F = { n: "oc-n", touches: "oc-touches", days: "oc-days", per: "oc-per", dom: "oc-dom" };
  var INBOX_COST = 3, DOMAIN_COST = 1.2;
  function num(id, lo, hi, def) { var v = Math.round(+$(id).value); return isFinite(v) && v >= lo && v <= hi ? v : def; }
  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
  function money(n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
  function countUp(el, to, f) {
    if (B.reduced()) { el.textContent = f(to); return; }
    var t0 = performance.now();
    (function step(t) { var k = Math.min(1, (t - t0) / 900), ease = 1 - Math.pow(1 - k, 3); el.textContent = f(to * ease); if (k < 1) requestAnimationFrame(step); })(t0);
  }
  function calc(auto) {
    var n = num(F.n, 1, 1000000, NaN);
    if (!isFinite(n)) { err.textContent = "Enter how many new people you want to email each month, such as 3000."; err.hidden = false; $(F.n).focus(); return; }
    err.hidden = true;
    var touches = num(F.touches, 1, 12, 3), days = num(F.days, 1, 31, 22), per = num(F.per, 5, 100, 35), pd = num(F.dom, 1, 10, 3);
    var month = n * touches, day = Math.ceil(month / days), inboxes = Math.max(1, Math.ceil(day / per)), domains = Math.max(1, Math.ceil(inboxes / pd)), cost = inboxes * INBOX_COST + domains * DOMAIN_COST;
    cur = { n: n, touches: touches, days: days, per: per, pd: pd, month: month, day: day, inboxes: inboxes, domains: domains, cost: cost };
    var shown = Math.min(domains, 48), farm = "", left = inboxes;
    for (var i = 0; i < shown; i++) {
      var k = Math.min(pd, left); left -= k;
      var bars = ""; for (var j = 0; j < k; j++) bars += '<span class="t-ib"><i style="animation-delay:' + (0.25 + i * 0.05 + j * 0.08).toFixed(2) + 's"></i></span>';
      farm += '<div class="t-dom" style="animation-delay:' + (i * 0.05).toFixed(2) + 's"><b>Domain ' + (i + 1) + '</b><span class="t-ibs">' + bars + "</span></div>";
    }
    if (domains > shown) farm += '<div class="t-more-d">+' + fmt(domains - shown) + " more</div>";
    var cards = [["Emails a month", month, fmt, fmt(n) + " people \u00d7 " + touches + " emails"], ["Emails a day", day, fmt, "Over " + days + " sending days"], ["Inboxes", inboxes, fmt, "At " + per + " emails each a day"], ["Sending domains", domains, fmt, pd + " inboxes per domain"], ["Rough cost a month", cost, money, "About $3 an inbox and $1.20 a domain"]];
    out.innerHTML = '<div class="t-res t-in"><div class="t-facts t-f5">' + cards.map(function (c, i) { return '<div class="t-fact"><small>' + e(c[0]) + '</small><b class="t-big-n" id="oc-c' + i + '">0</b><span>' + e(c[3]) + "</span></div>"; }).join("") + "</div>" +
      '<div class="t-mid"><h3 class="t-h2">Your sending setup</h3><div class="t-farm" aria-hidden="true">' + farm + "</div>" +
      '<p class="t-say">Each box is a sending domain and each bar is an inbox. Warm up new inboxes for 2 to 3 weeks before they send at full volume, and keep your main domain out of cold email.</p>' +
      '<div class="t-tb-row"><button type="button" class="t-tb" data-act="share">' + B.icon("link") + 'Share</button><button type="button" class="t-tb" data-act="copy">' + B.icon("copy") + "Copy plan</button></div></div>" +
      '<div class="t-cta"><p>Want this setup built and warmed for you? We buy the domains, set up the inboxes and handle warmup before anything sends.</p><a class="t-btn t-btn-sm" href="' + B.cta(SLUG) + '" target="_blank" rel="noopener">Book a 30-minute call</a></div>' +
      '<p class="t-privacy">These numbers size the sending setup only. They are not a forecast of replies or meetings. Nothing is sent to Be Leaded.</p></div>';
    cards.forEach(function (c, i) { countUp($("oc-c" + i), c[1], c[2]); });
    if (!auto) { var res = out.firstChild, top = res.getBoundingClientRect().top; if (top > w.innerHeight * 0.55 || top < 0) res.scrollIntoView({ behavior: B.reduced() ? "auto" : "smooth", block: "start" }); }
    B.setParams({ n: n, t: touches !== 3 ? touches : null, dd: days !== 22 ? days : null, p: per !== 35 ? per : null, pd: pd !== 3 ? pd : null });
    live.textContent = fmt(month) + " emails a month needs " + fmt(inboxes) + " inboxes on " + fmt(domains) + " domains.";
    B.track("tool_check", { tool_name: SLUG, inboxes: inboxes });
  }
  function plan(c) { return ["Outbound sending plan", fmt(c.n) + " new people a month, " + c.touches + " emails each, " + c.days + " sending days", "Emails a month: " + fmt(c.month), "Emails a day: " + fmt(c.day), "Inboxes: " + fmt(c.inboxes) + " at " + c.per + " a day", "Domains: " + fmt(c.domains) + " at " + c.pd + " inboxes each", "Rough cost a month: " + money(c.cost) + " (about $3 an inbox and $1.20 a domain)", "", "Made with the free Be Leaded outbound calculator: " + PAGE].join("\n"); }
  form.addEventListener("submit", function (ev) { ev.preventDefault(); calc(); });
  d.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-act],[data-try]");
    if (!t || !(form.contains(t) || out.contains(t))) return;
    if (t.hasAttribute("data-try")) { $(F.n).value = t.getAttribute("data-try"); calc(); return; }
    var a = t.getAttribute("data-act");
    if (a === "share" && cur) B.copy(w.location.href.split("#")[0].replace(/^http:\/\/localhost:\d+/, "https://www.beleaded.com")).then(function (ok) { B.toast(ok ? "Share link copied" : "Copy failed"); });
    else if (a === "copy" && cur) B.copy(plan(cur)).then(function (ok) { B.toast(ok ? "Plan copied" : "Copy failed"); });
  });
  var q = B.params();
  [["n", F.n], ["t", F.touches], ["dd", F.days], ["p", F.per], ["pd", F.dom]].forEach(function (x) { if (q.get(x[0])) $(x[1]).value = q.get(x[0]).replace(/[^\d]/g, "").slice(0, 7); });
  if (q.get("t") || q.get("dd") || q.get("p") || q.get("pd")) $("oc-adv").open = true;
  if (q.get("n")) calc(true);
})(window, document);
