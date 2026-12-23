/* Be Leaded guided chat: a short, tap-first lead capture flow. No dependencies and no AI calls.

   Add to every page, after site.css and site.js:
     <link rel="stylesheet" href="/assets/bl-chat.css?v=20261222b">
     <script src="/assets/bl-chat.js?v=20261222b" defer></script>

   Optional settings, set before this script: window.BL_CHAT = { endpoint, calendly, privacy, transport, path }
   A tool can pass its result so the chat opens on it:
     BeLeadedChat.setContext({ tool: "blacklist-checker", target: "acme.com", result: "Listed on 2 of 102", needsHelp: true })

   Lead storage: one POST of JSON to CFG.endpoint. See the payload in lead(). The visitor always gets the
   booking step, even when the POST fails. */
(function (w, d) {
  "use strict";
  if (w.BeLeadedChat) return;
  var CFG = { endpoint: "https://tools-api.beleaded.com/api/leads", calendly: "https://calendly.com/ahmad-beleaded/30min", privacy: "/privacy/", email: "sales@beleaded.com", transport: null, path: null };
  var k, user = w.BL_CHAT || {};
  for (k in user) if (Object.prototype.hasOwnProperty.call(user, k)) CFG[k] = user[k];

  /* ---------------- small helpers ---------------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function svg(p) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + p + "</svg>"; }
  var IC = {
    chev: svg('<path d="M9.5 6.5 15 12l-5.5 5.5"/>'), back: svg('<path d="M14.5 6.5 9 12l5.5 5.5"/>'),
    close: svg('<path d="M7 7l10 10M17 7 7 17"/>'), again: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>'),
    cal: svg('<rect x="4" y="5.5" width="16" height="14" rx="3.4"/><path d="M4 10.6h16M8.6 3.4v4M15.4 3.4v4"/>')
  };
  var MARK_VB = "204.358 270.195 391.283 259.626";
  function mark(cls) { return '<svg' + (cls ? ' class="' + cls + '"' : "") + ' viewBox="0 0 37 24" aria-hidden="true" focusable="false"><use href="#bl-mark"/></svg>'; }
  function reduced() { return !!(w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function phone() { return !!(w.matchMedia && w.matchMedia("(max-width: 600px)").matches); }
  function track(name, p) { try { if (typeof w.gtag === "function") w.gtag("event", name, p || {}); } catch (x) {} }
  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(w.sessionStorage.getItem(key) || "null");
      if (val === null) { w.sessionStorage.removeItem(key); return null; }
      w.sessionStorage.setItem(key, JSON.stringify(val));
      return val;
    } catch (x) {}
    return null;
  }
  function pageContext(p) {
    var tools = {
      "/tools/": ["T0", "Ask Be Leaded", "Trying one of our free tools? Tell us what you are checking and we will point you to the fix.", "Cold Email & Deliverability"],
      "/tools/email-spam-score-tester/": ["T1", "Get a quick audit", "Saw you are checking your spam score. Want help fixing what is landing you in spam?", "Cold Email & Deliverability"],
      "/tools/blacklist-checker/": ["T2", "Get a quick audit", "Saw you are checking blacklists. Want help getting your domain or IP delisted and kept clean?", "Cold Email & Deliverability"],
      "/tools/outbound-calculator/": ["T3", "Ask Be Leaded", "Planning your outbound numbers? We can build the list, sending setup and copy, and book the meetings for you.", "Cold Email & Deliverability"],
      "/tools/inbox-setup-checker/": ["T4", "Get a quick audit", "Checking your inbox setup? If anything fails, we can set up and warm sending domains for you.", "Cold Email & Deliverability"],
      "/tools/email-deliverability-checker/": ["T5", "Get a quick audit", "Checking deliverability? If SPF, DKIM or DMARC looks off, we can fix it and keep your mail in the inbox.", "Cold Email & Deliverability"],
      "/tools/dmarc-spf-dkim-generator/": ["T6", "Get a quick audit", "Generating DNS records? We can publish them correctly and monitor them so your mail keeps landing.", "Cold Email & Deliverability"],
      "/tools/spam-word-checker/": ["T7", "Get a quick audit", "Checking your copy for spam words? We write cold email that gets replies, and you approve every line.", "Cold Email & Deliverability"],
      "/tools/email-header-analyzer/": ["T8", "Get a quick audit", "Reading email headers? If the results point to a delivery problem, we can find the cause and fix it.", "Cold Email & Deliverability"],
      "/tools/subject-line-tester/": ["T9", "Ask Be Leaded", "Testing subject lines? We write and test cold email and newsletters that get opened and answered.", "Cold Email & Deliverability"],
      "/tools/linkedin-sms-character-counter/": ["T10", "Ask Be Leaded", "Writing LinkedIn or SMS messages? We run LinkedIn outreach and consent based SMS for brands.", "Quick Question"],
      "/tools/mx-lookup/": ["T11", "Get a quick audit", "Looking up MX records? We can check your full sending setup and fix anything that hurts delivery.", "Cold Email & Deliverability"],
      "/tools/reverse-dns-checker/": ["T12", "Get a quick audit", "Checking reverse DNS? We can review your sending setup end to end and fix what holds it back.", "Cold Email & Deliverability"],
      "/tools/domain-age-checker/": ["T13", "Get a quick audit", "Checking domain age? New sending domains need the right setup and warmup, and we handle both.", "Cold Email & Deliverability"]
    };
    var row, slugBit;
    if (tools[p]) { row = tools[p]; return { id: row[0], launcher: row[1], opener: row[2], highlight: row[3] }; }
    if (p.indexOf("/tools/") === 0) {
      slugBit = p.slice(7);
      return { id: "TF", launcher: /spam|blacklist|dmarc|spf|dkim|deliverability|mx|dns|inbox|header|domain/.test(slugBit) ? "Get a quick audit" : "Ask Be Leaded", opener: "Need help acting on what this tool shows? Tell us what you are working on and we will point you to the next step.", highlight: "Cold Email & Deliverability" };
    }
    if (p === "/cold-email-agency/" || p === "/cold-email-deliverability/" || p === "/outsourced-sdr-team/" || p === "/full-cycle-outbound-lead-generation/") return { id: "S1", launcher: "Ask Be Leaded", opener: "Want cold email that lands in the inbox and books qualified meetings? Tell us where you are today.", highlight: "Cold Email & Deliverability" };
    if (p === "/ecommerce-email-sms-marketing/" || p === "/ecommerce-newsletter-agency/" || p === "/newsletter-agency/" || p === "/mailerlite-agency/" || p === "/sms-marketing-agency/" || p === "/newsletters/") return { id: "S2", launcher: "Ask Be Leaded", opener: "Want email, SMS and newsletter flows that bring customers back? Tell us what you run today.", highlight: "Ecommerce Email/SMS Flows" };
    if (p === "/ai-voice-agents/" || p === "/ai-voice-agent-for-restaurants/" || p === "/ai-appointment-booking-agent-medical-practices/" || p === "/custom-ai-agent-development/" || p === "/ai-automation-agency/" || p === "/ai-implementation-small-business/" || p === "/marketing-workflows/") return { id: "S3", launcher: "Ask Be Leaded", opener: "Want every inbound lead called back and booked fast? Tell us how leads reach you today.", highlight: "AI Voice Agent" };
    if (p === "/ai-seo-agency/") return { id: "S4", launcher: "Ask Be Leaded", opener: "Want your company to show up when buyers ask ChatGPT and Google? Tell us where you stand today.", highlight: "AI SEO / ChatGPT Visibility" };
    if (p === "/appointment-setting/" || p === "/appointment-setting-for-commercial-roofing/" || p === "/lead-generation-services/" || p === "/lead-generation-outsourcing/" || p === "/lead-generation-for-technology-companies/" || p === "/linkedin-lead-generation-agency/" || p === "/cold-calling-services/" || p === "/demand-generation-agency/" || p === "/month-to-month-lead-generation/" || p === "/it-lead-generation/" || p === "/account-based-marketing-agency/" || p === "/m-and-a-deal-flow/" || p === "/private-equity-deal-sourcing/" || p === "/search-fund-deal-sourcing/" || p === "/m-and-a-buyer-outreach/" || p.indexOf("/industries/") === 0) return { id: "S5", launcher: "Ask Be Leaded", opener: "Want more qualified sales meetings on your calendar? Tell us what you sell and who you sell to.", highlight: "Cold Email & Deliverability" };
    if (p === "/" || p === "/services/" || p === "/match/") return { id: "S6", launcher: "Ask Be Leaded", opener: "What are you looking to grow or fix right now?", highlight: "" };
    return { id: "SF", launcher: "Ask Be Leaded", opener: "What are you looking to grow or fix right now?", highlight: "" };
  }

  /* ---------------- where the visitor is ---------------- */
  var path = (CFG.path || w.location.pathname).replace(/index\.html$/, "");
  if (path.length > 1 && path.charAt(path.length - 1) !== "/") path += "/";
  var slug = path.replace(/^\/+|\/+$/g, "").replace(/\//g, "-") || "home";
  var PAGE = pageContext(path);
  var lead1 = PAGE.highlight === "Ecommerce Email/SMS Flows" ? "ecom" : PAGE.highlight === "AI Voice Agent" ? "voice" : PAGE.highlight === "AI SEO / ChatGPT Visibility" ? "aiseo" : "cold";
  var utm = (function () {
    var keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"], found = {}, any = false, sp;
    try { sp = new URLSearchParams(w.location.search); } catch (x) { sp = null; }
    keys.forEach(function (n) { var v = sp && sp.get(n); if (v) { found[n.slice(4)] = v.slice(0, 120); any = true; } });
    if (any) { store("blc:utm", found); return found; }
    return store("blc:utm") || {};
  })();
  var ctx = null;

  /* ---------------- the flow ---------------- */
  var TOPICS = {
    cold: { label: "Cold Email & Deliverability", sub: "",
      q: "How is your cold email running today?", pains: ["Not sending yet", "Sending, but landing in spam", "Sending, but few replies", "Sending well and want to scale"],
      next: "On the call we look at your domain setup, your sending volume and where replies drop off. You leave with a plan.",
      more: ["/tools/email-spam-score-tester/", "Run the free spam score test"] },
    ecom: { label: "Ecommerce Email/SMS Flows", sub: "",
      q: "Where are your email and SMS flows today?", pains: ["No flows set up yet", "Flows live, but underperforming", "Switching platforms, such as to MailerLite", "Want newsletters and campaigns managed"],
      next: "On the call we go through your core flows and what each one earns. You leave with a fix list.",
      more: ["/ecommerce-email-sms-marketing/", "Read the flows guide"] },
    voice: { label: "AI Voice Agent", sub: "",
      q: "What should the voice agent handle?", pains: ["Inbound calls and booking", "Calling back new leads fast", "After hours and overflow calls", "Outbound follow up with opted in leads"],
      next: "On the call we map where calls and leads slip, and what a voice agent would handle for you.",
      more: ["/ai-voice-agents/", "See how the voice agent works"] },
    aiseo: { label: "AI SEO / ChatGPT Visibility", sub: "",
      q: "How visible are you in AI search today?", pains: ["Not showing up in ChatGPT or AI answers", "Show up sometimes, want more", "Not sure, want a check", "Want SEO and AI visibility together"],
      next: "On the call we check where your brand shows up in ChatGPT and AI search today, and what to fix first.",
      more: ["/ai-seo-agency/", "See the AI SEO service"] },
    ask: { label: "Quick Question", sub: "",
      q: "What is your question about?", pains: ["Pricing and terms", "How fast you can launch", "Deliverability or compliance", "Which service fits me", "Something else"],
      next: "Thirty minutes with Ahmad, the founder.",
      more: null },
    deliv: { label: "Cold Email & Deliverability", sub: "",
      q: "How is your cold email running today?", pains: ["Not sending yet", "Sending, but landing in spam", "Sending, but few replies", "Sending well and want to scale"],
      next: "On the call we look at your domain setup, your sending volume and what your test shows. You leave with a plan.",
      more: ["/cold-email-deliverability/", "Read the deliverability guide"] }
  };
  var ORDER = ["cold", "ecom", "voice", "aiseo", "ask"];
  ORDER.sort(function (a, b) { return (b === lead1) - (a === lead1); });
  /* Answers come from the public FAQ and pricing pages. Change them there first, then here. */
  var FAQ = {
    cost: ["What does it cost?", 'Programs run month to month with no long-term contract. Scope depends on the channels you need, and you get an exact quote on a 30-minute call with Ahmad. <a href="/pricing/">See pricing</a>'],
    speed: ["How fast can we start?", "Most outbound programs go live in about three weeks, once domains are warmed and the first sequences are approved. Paid programs produce leads within days of launch."],
    tools: ["Which tools do you work in?", "Apollo and Clay for data. Instantly, Smartlead and Saleshandy for sending. Dripify for LinkedIn. MailerLite and Klaviyo for newsletters and flows. Salesforce, HubSpot and GoHighLevel on the CRM side. Retell AI and ElevenLabs for voice, and n8n for automation. If you use something else, ask."],
    how: ["How does Be Leaded work?", "It starts with a 30-minute call with Ahmad, the founder. We learn your buyer, your offer and what a qualified meeting means to you. If it's a fit, you get a one-page scope and the build starts the same week. You approve every list and every message before it sends."]
  };

  /* ---------------- state ---------------- */
  function fresh() { return { view: "home", trail: [], topic: "", pain: "", size: "", domain: "", name: "", email: "", question: "", faq: "", saved: null, started: 0, steps: [], deliv: null, emailStatus: "" }; }
  var S = store("blc:state:v2") || fresh();
  function save() { store("blc:state:v2", S); }
  var launch, panel, body, bar, backBtn, scrim, lastFocus = null, isOpen = false;

  /* ---------------- views ---------------- */
  function said() {
    var a = [];
    if (S.topic && S.topic !== "deliv") a.push(TOPICS[S.topic].label);
    if (S.pain) a.push(S.pain);
    if (S.size) a.push(S.size);
    if (S.domain) a.push(S.domain);
    return a.length ? '<ul class="blc-said" aria-label="Your answers so far">' + a.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : "";
  }
  function opt(attr, label, sub, quiet) { return '<li><button type="button" class="blc-opt' + (quiet ? " is-quiet" : "") + '" ' + attr + "><span>" + esc(label) + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span>" + IC.chev + "</button></li>"; }
  function bookBtn(person) { return '<a class="blc-book" href="' + esc(bookUrl(person)) + '" target="_blank" rel="noopener" data-cta="chat" data-blc="book"><i>' + IC.cal + "</i>Book a 30-minute call</a>"; }
  function wantsDeliv() { return !!(S.domain && (S.topic === "cold" || S.topic === "deliv")); }
  function checkTone(st) {
    st = String(st || "").toLowerCase();
    if (st === "pass" || st === "ok" || st === "passed") return "pass";
    if (st === "fail" || st === "issue" || st === "error" || st === "bad" || st === "missing") return "issue";
    return "check";
  }
  function checkWord(tone) { return tone === "pass" ? "Pass" : tone === "issue" ? "Issue" : "Check"; }
  function checkOf(d, key) {
    var c = d && d.checks && d.checks[key];
    if (!c && d) c = d[key] || (key === "blacklists" ? d.blacklist : null);
    if (typeof c === "string") return { status: c };
    return c && typeof c === "object" ? c : {};
  }
  function delivCard() {
    var d = S.deliv, domain, rows, html, i, tone, fix;
    if (!d || typeof d !== "object" || !wantsDeliv()) return "";
    domain = d.domain || S.domain;
    rows = [["spf", "SPF"], ["dkim", "DKIM"], ["dmarc", "DMARC"], ["mx", "MX"], ["blacklists", "Blacklists"]];
    html = '<div class="blc-deliv"><h4>Deliverability check for ' + esc(domain) + '</h4><ul class="blc-deliv-rows">';
    for (i = 0; i < rows.length; i++) {
      tone = checkTone(checkOf(d, rows[i][0]).status);
      html += '<li class="blc-deliv-row"><span>' + rows[i][1] + '</span><b class="is-' + tone + '">' + checkWord(tone) + "</b></li>";
    }
    html += "</ul>";
    fix = (d.fixes && d.fixes[0]) || d.fixFirst || d.whatToFixFirst || d.summary || "";
    html += '<p class="blc-deliv-fix"><strong>What to fix first</strong>' + esc(fix || "Nothing urgent showed up on this check.") + "</p>";
    html += '<p class="blc-deliv-mail">' + (S.emailStatus === "sent" ? "We also emailed this check to " + esc(S.email) + "." : "Here is what we found right now. Pick a time below if you want us to fix it.") + "</p></div>";
    return html;
  }
  function ftUtmTerm() {
    var p = w.location && w.location.pathname || "";
    if (p === "/appointment-setting/" || p === "/guides/best-meeting-booking-company/" || p === "/paid-social-agency/") return "";
    var raw, ft;
    try { raw = w.localStorage.getItem("bl_ft"); } catch (x) { return ""; }
    if (!raw) return "";
    try { ft = JSON.parse(raw); } catch (x) { return ""; }
    if (!ft || typeof ft !== "object" || typeof ft.ts !== "number" || ft.ts !== ft.ts || Date.now() - ft.ts > 2592000000) return "";
    if (!ft.first_referrer) return "";
    function norm(v) {
      v = String(v || "").toLowerCase().replace(/^\s+|\s+$/g, "");
      if (!v) return "";
      if (v.indexOf("://") > -1) v = v.slice(v.indexOf("://") + 3);
      v = v.split("/")[0].split("?")[0].split("#")[0];
      if (v.indexOf("@") > -1) v = v.slice(v.lastIndexOf("@") + 1);
      v = v.replace(/:\d+$/, "").replace(/\.+$/, "");
      return v.indexOf("www.") === 0 ? v.slice(4) : v;
    }
    function inList(h, list) {
      for (var i = 0; i < list.length; i++) if (h === list[i] || (h.length > list[i].length && h.slice(-(list[i].length + 1)) === "." + list[i])) return list[i];
      return "";
    }
    var ai = ["chatgpt.com", "chat.openai.com", "perplexity.ai", "gemini.google.com", "copilot.microsoft.com", "claude.ai"];
    var org = ["bing.com", "duckduckgo.com", "yahoo.com", "ecosia.org", "search.brave.com"];
    var isG = function (h) { return /^google\.(com?\.)?[a-z]{2,3}$/.test(h); };
    var h = norm(ft.first_referrer !== "direct" ? ft.first_referrer : ""), s = norm(ft.utm_source || ""), hit;
    if (h && (hit = inList(h, ai))) return "ai-" + hit;
    if (s && (hit = inList(s, ai))) return "ai-" + hit;
    if (h && isG(h)) return "organic-" + h;
    if (h && (hit = inList(h, org))) return "organic-" + hit;
    if (s && isG(s)) return "organic-" + s;
    if (s && (hit = inList(s, org))) return "organic-" + hit;
    if (h) return "referral-" + h;
    return "";
  }
  function bookUrl(person) {
    var u = CFG.calendly + "?utm_source=beleaded&utm_medium=site&utm_campaign=chat&utm_content=" + encodeURIComponent(slug);
    var term = ftUtmTerm();
    if (term) u += "&utm_term=" + encodeURIComponent(term);
    if (person && S.name) u += "&name=" + encodeURIComponent(S.name);
    if (person && S.email) u += "&email=" + encodeURIComponent(S.email);
    return u;
  }
  var VIEWS = {
    home: function () {
      var opener = PAGE.opener;
      if (ctx && ctx.needsHelp && ctx.result) opener = "Your result: " + ctx.result + ". Want help fixing it?";
      return '<h3 class="blc-q" tabindex="-1">' + esc(opener) + '</h3><p class="blc-hint">Pick what fits best.</p><ul class="blc-opts">' +
        ORDER.map(function (t) {
          var hint = PAGE.highlight && TOPICS[t].label === PAGE.highlight ? " is-hint" : "";
          return '<li><button type="button" class="blc-opt' + hint + '" data-blc="topic" data-v="' + t + '"><span>' + esc(TOPICS[t].label) + "</span>" + IC.chev + "</button></li>";
        }).join("") + '</ul><div class="blc-home-cta">' + bookBtn(false) + "</div>";
    },
    pain: function () {
      var T = TOPICS[S.topic] || TOPICS.cold;
      return said() + '<h3 class="blc-q" tabindex="-1">' + esc(T.q) + '</h3><ul class="blc-opts">' + T.pains.map(function (p, i) { return opt('data-blc="pain" data-v="' + i + '"', p); }).join("") +
        (S.topic === "ask" ? '<li><button type="button" class="blc-link" data-blc="skipq">Skip and type my question</button></li>' : "") + "</ul>";
    },
    contact: function () {
      return said() + '<h3 class="blc-q" tabindex="-1">Where should we send your next step?</h3>' +
        '<form class="blc-form" data-blc-form="contact" novalidate>' +
        '<div class="blc-field"><label for="blc-domain">Website</label><input class="blc-input" id="blc-domain" name="domain" type="text" inputmode="url" autocomplete="url" autocapitalize="none" spellcheck="false" placeholder="yourcompany.com" value="' + esc(S.domain || (ctx && ctx.target) || "") + '"></div>' +
        (S.topic === "ask" ? '<div class="blc-field"><label for="blc-question">Your question</label><textarea class="blc-input" id="blc-question" name="question" maxlength="500" placeholder="Type your question here">' + esc(S.question) + "</textarea></div>" : "") +
        '<div class="blc-field"><label for="blc-name">Name</label><input class="blc-input" id="blc-name" name="name" type="text" autocomplete="name" placeholder="Your name" value="' + esc(S.name) + '"></div>' +
        '<div class="blc-field"><label for="blc-email">Work email</label><input class="blc-input" id="blc-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="you@yourcompany.com" value="' + esc(S.email) + '"></div>' +
        '<input class="blc-hp" type="text" name="company_site" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<p class="blc-err" id="blc-err" role="alert" hidden></p><div class="blc-row"><span></span><button type="submit" class="blc-btn">See my next step</button></div>' +
        '<p class="blc-fine">We use this only to reply about your request. <a href="' + esc(CFG.privacy) + '" target="_blank" rel="noopener">Privacy policy</a></p></form>';
    },
    done: function () {
      var T = TOPICS[S.topic] || TOPICS.cold, first = String(S.name || "").trim().split(/\s+/)[0], ok = S.saved !== false;
      var more = T.more && T.more[0] !== path ? '<div class="blc-more"><a href="' + esc(T.more[0]) + '">' + esc(T.more[1]) + "</a></div>" : "";
      return '<h3 class="blc-q" tabindex="-1">' + esc(ok ? "Thanks" + (first ? ", " + first : "") + ". Here's your next step." : "One more step" + (first ? ", " + first : "") + ".") + "</h3>" +
        '<p class="blc-hint">' + (ok ? "Your details are with our team. Pick a time and Ahmad, the founder, takes the call." : "We could not save your details just now. Booking still works, or email " + esc(CFG.email) + ".") + "</p>" +
        delivCard() +
        '<div class="blc-next">' + mark("blc-next-mark") + "<p>" + esc(T.next) + "</p>" + bookBtn(true) + "</div>" + more;
    },
    faq: function () {
      return '<h3 class="blc-q" tabindex="-1">Quick answers</h3><p class="blc-hint">Tap a question.</p><ul class="blc-opts">' +
        Object.keys(FAQ).map(function (id) { return opt('data-blc="faq" data-v="' + id + '"', FAQ[id][0]); }).join("") + opt('data-blc="go" data-v="ask"', "Ask something else", "", true) + "</ul>";
    },
    answer: function () {
      var f = FAQ[S.faq] || FAQ.cost;
      return '<h3 class="blc-q" tabindex="-1">' + esc(f[0]) + '</h3><div class="blc-ans">' + f[1] + '</div><div class="blc-next" style="background:var(--blc-card);border-color:var(--blc-line)"><p>Want numbers for your market?</p>' + bookBtn(false) + "</div>" +
        '<div class="blc-more"><button type="button" class="blc-link" data-blc="go" data-v="faq">Another question</button><button type="button" class="blc-link" data-blc="go" data-v="home">Tell us what you need</button></div>';
    },
    ask: function () {
      return '<h3 class="blc-q" tabindex="-1">What would you like to know?</h3>' +
        '<form class="blc-form" data-blc-form="ask" novalidate><div class="blc-field"><label for="blc-question">Your question</label><textarea class="blc-input" id="blc-question" name="question" maxlength="600">' + esc(S.question) + "</textarea></div>" +
        '<div class="blc-field"><label for="blc-email">Work email, for the answer</label><input class="blc-input" id="blc-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="you@company.com" value="' + esc(S.email) + '"></div>' +
        '<input class="blc-hp" type="text" name="company_site" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<p class="blc-err" id="blc-err" role="alert" hidden></p><div class="blc-row"><span></span><button type="submit" class="blc-btn">Send</button></div>' +
        '<p class="blc-fine">We use this to answer you. Nothing else. <a href="' + esc(CFG.privacy) + '" target="_blank" rel="noopener">Privacy policy</a></p></form>';
    },
    asked: function () {
      var ok = S.saved !== false;
      return '<h3 class="blc-q" tabindex="-1">' + (ok ? "Got it. We'll reply by email." : "That did not go through.") + '</h3><p class="blc-hint">' + (ok ? "Your question is with our team. If it is easier to talk it through, pick a time." : "Please email " + esc(CFG.email) + " instead, or pick a time to talk.") + "</p>" +
        '<div class="blc-next">' + mark("blc-next-mark") + "<p>Thirty minutes with Ahmad, the founder.</p>" + bookBtn(false) + "</div>";
    }
  };
  var STEP = { home: 0, pain: 1, contact: 2, done: 3, faq: 0, answer: 0, ask: 0, asked: 3 };
  function draw(focus) {
    if (!VIEWS[S.view]) S = fresh();
    body.innerHTML = '<div class="blc-view">' + VIEWS[S.view]() + "</div>";
    body.scrollTop = 0;
    var n = STEP[S.view] || 0;
    bar.style.width = Math.round(n / 3 * 100) + "%";
    backBtn.hidden = !S.trail.length || S.view === "done" || S.view === "asked";
    save();
    if (focus) { var q = body.querySelector(".blc-q"); if (q) try { q.focus({ preventScroll: true }); } catch (x) {} }
  }
  function go(view, keepTrail) {
    if (!keepTrail && S.view !== view) S.trail.push(S.view);
    S.view = view;
    if (S.steps.indexOf(view) < 0) { S.steps.push(view); track("chat_step", { step: view, page: slug }); }
    draw(true);
  }
  function back() { if (!S.trail.length) return; S.view = S.trail.pop(); draw(true); }
  function restart() { S = fresh(); S.started = Date.now(); draw(true); }

  /* ---------------- lead ---------------- */
  function lead(type) {
    var T = TOPICS[S.topic];
    return {
      source: "chat-widget", version: 1, type: type,
      topic: S.topic || "", topicLabel: T ? T.label : "", bottleneck: S.pain, size: S.size, domain: S.domain,
      name: S.name, email: S.email, emailType: /@(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|aol|proton|protonmail|gmx)\./i.test(S.email) ? "personal" : "work",
      question: S.question,
      page: { url: w.location.href.split("#")[0].slice(0, 500), path: path, title: d.title.slice(0, 160), referrer: (d.referrer || "").slice(0, 300) },
      utm: utm, tool: ctx ? { slug: ctx.tool || "", target: ctx.target || "", result: ctx.result || "" } : null,
      startedAt: S.started ? new Date(S.started).toISOString() : null, submittedAt: new Date().toISOString()
    };
  }
  function post(payload) {
    if (typeof CFG.transport === "function") return CFG.transport(payload);
    return fetch(CFG.endpoint, { method: "POST", mode: "cors", credentials: "omit", keepalive: true, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json().catch(function () { return {}; }); });
  }
  function submit(type, btn, then) {
    var payload = lead(type);
    btn.setAttribute("aria-busy", "true"); btn.textContent = type === "lead" && wantsDeliv() ? "Checking domain..." : "Sending";
    function fin(ok, res) {
      S.saved = ok;
      if (ok && res && typeof res === "object") {
        S.deliv = res.deliverability && typeof res.deliverability === "object" ? res.deliverability : null;
        S.emailStatus = res.email_status || "";
      } else {
        S.deliv = null; S.emailStatus = "";
      }
      track(ok ? "chat_lead" : "chat_lead_failed", { type: type, topic: S.topic, page: slug }); then();
    }
    post(payload).then(function (res) { fin(true, res); }, function () {
      setTimeout(function () { post(payload).then(function (res) { fin(true, res); }, function () { fin(false); }); }, 1200);
    });
  }
  function fail(form, msg, field) {
    var er = form.querySelector(".blc-err");
    if (er) { er.textContent = msg; er.hidden = false; }
    if (field) { field.setAttribute("aria-invalid", "true"); field.setAttribute("aria-describedby", "blc-err"); field.focus(); }
  }
  function cleanDomain(v) {
    v = String(v || "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^[^@\s]+@/, "").split(/[\/?#\s]/)[0].replace(/^www\./, "").replace(/\.$/, "");
    return /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(v) ? v : "";
  }
  function onSubmit(ev) {
    var form = ev.target, kind = form.getAttribute && form.getAttribute("data-blc-form");
    if (!kind) return;
    ev.preventDefault();
    var f = form.elements, btn = form.querySelector(".blc-btn");
    [].forEach.call(form.querySelectorAll("[aria-invalid]"), function (x) { x.removeAttribute("aria-invalid"); });
    var bot = f.company_site && f.company_site.value, quick = Date.now() - (S.started || 0) < 2500;
    var em = String(f.email.value || "").trim();
    if (kind === "contact") {
      var rawDom = String(f.domain && f.domain.value || "").trim();
      if (rawDom) {
        var dm = cleanDomain(rawDom);
        if (!dm) return fail(form, "Enter your company website, like yourcompany.com.", f.domain);
        S.domain = dm;
      } else S.domain = "";
      if (S.topic === "ask" && f.question) S.question = String(f.question.value || "").trim().slice(0, 500);
      var nm = String(f.name.value || "").trim();
      if (nm.length < 2) return fail(form, "Enter your name.", f.name);
      S.name = nm.slice(0, 80);
    } else {
      var qn = String(f.question.value || "").trim();
      if (qn.length < 5) return fail(form, "Type your question first.", f.question);
      S.question = qn.slice(0, 600);
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/i.test(em)) return fail(form, "Enter an email like you@company.com.", f.email);
    S.email = em.slice(0, 120);
    var next = kind === "contact" ? "done" : "asked";
    if (bot || quick) { S.saved = true; go(next); return; } /* bots get the same screen and nothing is stored */
    submit(kind === "contact" ? "lead" : "question", btn, function () { go(next); });
  }
  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest("[data-blc]") : null;
    if (!t) return;
    var a = t.getAttribute("data-blc"), v = t.getAttribute("data-v");
    if (a === "topic") { S.topic = v; S.pain = S.size = ""; go("pain"); }
    else if (a === "pain") { if (t.getAttribute("data-topic")) S.topic = t.getAttribute("data-topic"); S.pain = TOPICS[S.topic].pains[+v]; go("contact"); }
    else if (a === "skipq") { S.pain = ""; go("contact"); }
    else if (a === "faq") { S.faq = v; go("answer"); }
    else if (a === "go") { if (v === "home") { S.trail = []; S.view = "home"; draw(true); } else go(v); }
    else if (a === "back") back();
    else if (a === "restart") restart();
    else if (a === "close") close();
    else if (a === "book") track("chat_book_click", { topic: S.topic, page: slug });
  }

  /* ---------------- open and close ---------------- */
  function open() {
    if (isOpen) return;
    isOpen = true; lastFocus = d.activeElement;
    if (!S.started) S.started = Date.now();
    panel.classList.add("is-open"); scrim.classList.add("is-open"); launch.classList.add("is-open");
    launch.setAttribute("aria-expanded", "true"); panel.setAttribute("aria-modal", phone() ? "true" : "false");
    if (phone()) d.documentElement.classList.add("blc-lock");
    draw(true);
    track("chat_open", { page: slug });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    panel.classList.remove("is-open"); scrim.classList.remove("is-open"); launch.classList.remove("is-open");
    launch.setAttribute("aria-expanded", "false"); d.documentElement.classList.remove("blc-lock");
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (x) {}
    place();
  }
  function onKey(ev) {
    if (!isOpen) return;
    if (ev.key === "Escape") { ev.preventDefault(); close(); return; }
    if (ev.key !== "Tab" || !phone()) return;
    var f = [].filter.call(panel.querySelectorAll('a[href],button:not([disabled]),input:not([tabindex="-1"]),textarea,[tabindex="0"]'), function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && (d.activeElement === first || !panel.contains(d.activeElement))) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && d.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  /* ---------------- launcher manners: stay visible, and move off a control when needed ---------------- */
  var AVOID = 'a[href],button,summary,input,select,textarea,label,[role="button"],.book-bar,.cta-note,.blc-keep-clear';
  var awayT = 0, miniAt = 160;
  function overlaps(a, b) {
    return !(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1);
  }
  function controlBox(el) {
    if (!el || el === launch || el === scrim || launch.contains(el) || (panel && panel.contains(el))) return null;
    if (el.closest && (el.closest("#blc-launch") || el.closest("#blc-panel") || el.closest(".blc-scrim"))) return null;
    var cs = w.getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return null;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    if (r.bottom < 0 || r.top > w.innerHeight || r.right < 0 || r.left > d.documentElement.clientWidth) return null;
    return r;
  }
  function controlRects() {
    var nodes = d.querySelectorAll(AVOID), out = [], i, rect;
    for (i = 0; i < nodes.length; i++) {
      rect = controlBox(nodes[i]);
      if (rect) out.push(rect);
    }
    return out;
  }
  function hits(box, rects) {
    for (var i = 0; i < rects.length; i++) if (overlaps(box, rects[i])) return true;
    return false;
  }
  function clearNudge() {
    launch.style.left = "";
    launch.style.right = "";
    launch.style.bottom = "";
  }
  function placeAt(side, inset, bottom) {
    if (side === "left") {
      launch.style.left = inset + "px";
      launch.style.right = "auto";
    } else {
      launch.style.left = "auto";
      launch.style.right = inset + "px";
    }
    launch.style.bottom = bottom + "px";
  }
  function boxFor(side, inset, bottom, width, height) {
    var ww = d.documentElement.clientWidth, hh = w.innerHeight;
    var left = side === "left" ? inset : ww - inset - width;
    return { left: left, right: left + width, top: hh - bottom - height, bottom: hh - bottom };
  }
  function nudgeClear() {
    var mobile = w.matchMedia("(max-width: 767px)").matches;
    clearNudge();
    if (!mobile) return;
    var book = d.querySelector("a.book-bar");
    var bookOn = !!(book && !book.hidden && w.getComputedStyle(book).display !== "none" && d.body.classList.contains("has-book-bar"));
    var inset = 12, baseBottom = bookOn ? 60 : 12;
    var width = launch.offsetWidth, height = launch.offsetHeight;
    var hh = w.innerHeight, ww = d.documentElement.clientWidth;
    var rects = controlRects();
    var maxBottom = Math.max(baseBottom, hh - height - 72);
    var sides = ["right", "left"], s, bottom, box, chosen = null;
    for (s = 0; s < sides.length && !chosen; s++) {
      for (bottom = baseBottom; bottom <= maxBottom; bottom += 8) {
        box = boxFor(sides[s], inset, bottom, width, height);
        if (box.left < 8 || box.right > ww - 8 || box.top < 8 || box.bottom > hh - 8) continue;
        if (!hits(box, rects)) { chosen = { side: sides[s], bottom: bottom }; break; }
      }
    }
    if (!chosen) chosen = { side: "right", bottom: baseBottom };
    placeAt(chosen.side, inset, chosen.bottom);
  }
  function typing() { var a = d.activeElement; return !!(a && !panel.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && w.matchMedia("(max-width: 767px)").matches); }
  function place() {
    if (isOpen) return;
    launch.classList.toggle("is-mini", (w.pageYOffset || 0) > miniAt && w.matchMedia("(max-width: 767px)").matches);
    clearTimeout(awayT);
    if (typing()) {
      launch.classList.add("is-away");
      return;
    }
    launch.classList.remove("is-away");
    nudgeClear();
  }
  var tickT = 0, lastRun = 0;
  function onScroll() {
    var now = Date.now();
    if (now - lastRun > 140) { lastRun = now; place(); }
    clearTimeout(tickT); tickT = setTimeout(place, 110);
  }

  /* ---------------- build ---------------- */
  function build() {
    if (!d.getElementById("bl-mark")) {
      var sp = d.createElement("div");
      sp.innerHTML = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><symbol id="bl-mark" viewBox="' + MARK_VB + '"><g fill="currentColor"><path d="M550.13,426.5c-0.23,0.24-0.48,0.47-0.71,0.71h-23.97c-35.88,0.01-71.76-0.03-107.64,0.09 c-3.34,0.01-5.69-0.94-8.05-3.33c-15.55-15.76-31.27-31.37-46.92-47.02c-1.02-1.02-1.98-2.09-3.94-4.17h5.94 c36.05,0.01,72.09-0.04,108.13,0.09c3.54,0.01,6.01-0.99,8.46-3.52c7.42-7.64,15.1-15.03,22.41-23.76h-5.3 c-53.98,0-107.97-0.04-161.95,0.08c-3.7,0.01-6.26-1.11-8.84-3.71c-16.44-16.68-33.06-33.19-50.18-50.32 c1.8-0.21,2.96-0.47,4.1-0.47c60.77-0.02,121.54-0.03,182.32,0.07c1.88,0,4.3,0.64,5.57,1.89c17.48,17.23,34.82,34.62,52.18,51.97 c-9.15,8.91-18.13,17.65-27.29,26.57C513.53,390.43,531.65,408.28,550.13,426.5z"/><path d="M574.68,508.33l-32.75,0.53c-28.84-0.3-57.68-0.63-86.52-0.86l-77.25,0.86L225.32,337.64l38.6-37.31 L413.85,454.4h107.1C539.29,472.87,574.68,508.09,574.68,508.33z"/></g></symbol></svg>';
      d.body.insertBefore(sp.firstChild, d.body.firstChild);
    }
    launch = d.createElement("button");
    launch.type = "button"; launch.className = "blc-launch"; launch.id = "blc-launch";
    launch.setAttribute("aria-expanded", "false"); launch.setAttribute("aria-controls", "blc-panel"); launch.setAttribute("aria-label", PAGE.launcher + ". Opens a short guided chat.");
    launch.innerHTML = "<i>" + mark() + "</i><span>" + esc(PAGE.launcher) + "</span>";
    scrim = d.createElement("button");
    scrim.type = "button"; scrim.className = "blc-scrim"; scrim.setAttribute("aria-label", "Close chat"); scrim.tabIndex = -1;
    panel = d.createElement("section");
    panel.className = "blc"; panel.id = "blc-panel"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Ask Be Leaded");
    panel.innerHTML = '<header class="blc-head"><i>' + mark() + '</i><h2>Ask Be Leaded</h2>' +
      '<button type="button" class="blc-icon" data-blc="restart" aria-label="Start over">' + IC.again + '</button><button type="button" class="blc-icon" data-blc="close" aria-label="Close chat">' + IC.close + "</button></header>" +
      '<div class="blc-bar" aria-hidden="true"><b></b></div><div class="blc-body" aria-live="polite"></div>' +
      '<footer class="blc-foot"><button type="button" class="blc-back" data-blc="back" hidden>' + IC.back + "Back</button><span>Guided questions. No account needed.</span></footer>";
    d.body.appendChild(launch); d.body.appendChild(scrim); d.body.appendChild(panel);
    body = panel.querySelector(".blc-body"); bar = panel.querySelector(".blc-bar b"); backBtn = panel.querySelector(".blc-back");
    launch.addEventListener("click", open);
    scrim.addEventListener("click", close);
    panel.addEventListener("click", onClick);
    panel.addEventListener("submit", onSubmit);
    d.addEventListener("keydown", onKey);
    w.addEventListener("scroll", onScroll, { passive: true });
    w.addEventListener("resize", onScroll);
    d.addEventListener("focusin", function () { setTimeout(place, 60); });
    d.addEventListener("focusout", function () { setTimeout(place, 120); });
    if (w.MutationObserver) new MutationObserver(function () { setTimeout(place, 240); }).observe(d.body, { attributes: true, attributeFilter: ["class"] });
    draw(false);
    setTimeout(place, 400);
  }
  w.BeLeadedChat = {
    open: function () { if (launch) open(); }, close: function () { if (launch) close(); }, restart: function () { if (launch) restart(); },
    setContext: function (c) {
      ctx = c && typeof c === "object" ? c : null;
      if (!launch) return;
      var label = launch.querySelector("span");
      if (label) label.textContent = ctx && ctx.needsHelp ? "Get help with this" : PAGE.launcher;
      if (!isOpen && S.view === "home") draw(false);
    },
    state: function () { return JSON.parse(JSON.stringify(S)); }
  };
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", build); else build();
})(window, document);
