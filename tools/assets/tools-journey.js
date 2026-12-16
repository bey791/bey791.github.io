/* Journey stage for Be Leaded tools: an envelope leaves the sender, passes each check and drops into a result bin.
   BLTJourney.mount(el, {cap, from, fromSub, gates:[{k,label}], bins:[{k,label,tone,icon}]}) returns {wait(), play(states, binKey, done)}. */
(function (w, d) {
  "use strict";
  var B = w.BLT;
  var ENV = '<svg viewBox="0 0 44 32" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="41" height="29" rx="5" fill="#C7FB6D" stroke="#111204" stroke-width="2.5"/><path d="M3.5 4.5 22 18 40.5 4.5" fill="none" stroke="#111204" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  var WORD = { pass: "Pass", warn: "Warning", fail: "Fail", info: "Info" };
  var e = B.esc;
  function ico(s) { return B.icon(s === "pass" ? "check" : s === "fail" ? "x" : s === "warn" ? "warn" : "info"); }
  function mount(el, o) {
    var gates = o.gates || [], bins = o.bins || [];
    el.innerHTML = '<div class="tj" aria-hidden="true" style="--n:' + (gates.length + 1) + ";--b:" + Math.max(1, bins.length) + '">' +
      (o.cap ? '<p class="tj-cap">' + e(o.cap) + "</p>" : "") +
      '<div class="tj-track"><div class="tj-line"><span class="tj-fill"></span></div>' +
      '<div class="tj-node tj-from"><i>' + B.icon(o.fromIcon || "at") + "</i><b>" + e(o.from || "Your email") + "</b><small>" + e(o.fromSub || "Sender") + "</small></div>" +
      gates.map(function (g) { return '<div class="tj-node" data-k="' + e(g.k) + '" data-s="wait"><i><span class="t-spin"></span></i><b title="' + e(g.title || g.label) + '">' + e(g.label) + "</b><small>" + e(g.sub || "Checking") + "</small></div>"; }).join("") +
      "</div>" + (bins.length ? '<div class="tj-bins">' + bins.map(function (b) { return '<div class="tj-bin" data-k="' + e(b.k) + '" data-tone="' + e(b.tone) + '">' + (b.icon ? B.icon(b.icon) : "") + e(b.label) + "</div>"; }).join("") + "</div>" : "") +
      '<div class="tj-env"><span>' + ENV + "</span></div></div>";
    var root = el.firstChild, env = root.querySelector(".tj-env"), fill = root.querySelector(".tj-fill"), timers = [], anim = null, done = false, endKey = null;
    function at(node) { var r = node.getBoundingClientRect(), s = root.getBoundingClientRect(); return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top]; }
    function circle(node) { return at(node.querySelector("i")); }
    function tr(p) { return "translate(" + p[0].toFixed(1) + "px," + p[1].toFixed(1) + "px)"; }
    function nodes() { return [].slice.call(root.querySelectorAll(".tj-node[data-k]")); }
    function home() { env.style.transform = tr(circle(root.querySelector(".tj-from"))); }
    function clear() { timers.forEach(clearTimeout); timers = []; if (anim) { try { anim.cancel(); } catch (x) {} anim = null; } }
    function setGate(n, st, quiet) {
      var s = st && st.s ? st.s : "info";
      n.setAttribute("data-s", s);
      n.querySelector("i").innerHTML = ico(s);
      n.querySelector("small").textContent = st && st.note ? st.note : WORD[s];
      if (!quiet) { n.classList.remove("is-hit", "is-shake"); void n.offsetWidth; n.classList.add(s === "fail" ? "is-shake" : "is-hit"); }
    }
    function land(k) {
      done = true; endKey = k; root.classList.add("is-done"); env.classList.add("is-in");
      var bin = k != null ? root.querySelector('.tj-bin[data-k="' + k + '"]') : null;
      if (bin) bin.classList.add("is-on");
      env.style.transform = tr(bin ? at(bin) : circle(nodes().slice(-1)[0] || root.querySelector(".tj-from")));
    }
    function wait() {
      clear(); done = false; root.classList.remove("is-done"); env.classList.remove("is-in");
      [].forEach.call(root.querySelectorAll(".tj-bin"), function (b) { b.classList.remove("is-on"); });
      nodes().forEach(function (n) { n.setAttribute("data-s", "wait"); n.querySelector("i").innerHTML = '<span class="t-spin"></span>'; n.querySelector("small").textContent = "Checking"; });
      fill.style.width = "0"; home(); env.classList.add("is-wait");
    }
    function play(states, binKey, cb) {
      clear(); env.classList.remove("is-wait");
      var ns = nodes(), pts = [circle(root.querySelector(".tj-from"))].concat(ns.map(circle));
      var bin = binKey != null ? root.querySelector('.tj-bin[data-k="' + binKey + '"]') : null, end = bin ? at(bin) : pts[pts.length - 1];
      var span = (pts[pts.length - 1][0] - pts[0][0]) || 1;
      function st(n) { return states[n.getAttribute("data-k")] || {}; }
      if (B.reduced() || !env.animate) {
        ns.forEach(function (n) { setGate(n, st(n), true); });
        fill.style.width = "100%"; land(binKey); if (cb) cb(); return;
      }
      var MOVE = 480, HOLD = 230, DROP = 720, t = 0, frames = [{ transform: tr(pts[0]), easing: "cubic-bezier(.45,0,.2,1)", at: 0 }], hits = [];
      ns.forEach(function (n, i) {
        t += MOVE; hits.push([t, n, i + 1]);
        frames.push({ transform: tr(pts[i + 1]), easing: "linear", at: t });
        t += st(n).s === "fail" ? HOLD * 2.4 : st(n).s === "warn" ? HOLD * 1.6 : HOLD;
        frames.push({ transform: tr(pts[i + 1]), easing: "cubic-bezier(.45,0,.2,1)", at: t });
      });
      t += DROP; frames.push({ transform: tr(end), at: t });
      frames.forEach(function (f) { f.offset = t ? f.at / t : 1; delete f.at; });
      anim = env.animate(frames, { duration: t, fill: "forwards" });
      hits.forEach(function (h) {
        timers.push(setTimeout(function () { setGate(h[1], st(h[1])); fill.style.width = Math.min(100, (pts[h[2]][0] - pts[0][0]) / span * 100) + "%"; }, h[0]));
      });
      timers.push(setTimeout(function () { land(binKey); if (cb) cb(); }, t + 20));
    }
    var rz;
    w.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (!root.isConnected) return; if (done) land(endKey); else if (env.classList.contains("is-wait")) home(); }, 120); });
    requestAnimationFrame(home);
    return { wait: wait, play: play, root: root };
  }
  w.BLTJourney = { mount: mount };
})(window, document);
