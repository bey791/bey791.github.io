(function () {
  "use strict";
  if (window.__blChatWidgetLoaded) return;
  window.__blChatWidgetLoaded = true;

  var API_URL = "https://tools-api.beleaded.com/api/leads";
  var CALENDLY_BASE = "https://calendly.com/ahmad-beleaded/30min";
  var TEASER_KEY = "bl_cw_teaser_seen";
  var FREE_MAIL = {
    "gmail.com": 1, "googlemail.com": 1, "yahoo.com": 1, "outlook.com": 1,
    "hotmail.com": 1, "live.com": 1, "icloud.com": 1, "me.com": 1,
    "aol.com": 1, "proton.me": 1, "protonmail.com": 1, "gmx.com": 1,
    "mail.com": 1, "yandex.com": 1, "zoho.com": 1
  };
  var AUDIT_SLUG_WORDS = [
    "spam", "blacklist", "dmarc", "spf", "dkim", "deliverability",
    "mx", "dns", "inbox", "header", "domain"
  ];

  var SERVICE_CHIPS = [
    "Cold Email & Deliverability",
    "Ecommerce Email/SMS Flows",
    "AI Voice Agent",
    "AI SEO / ChatGPT Visibility",
    "Quick Question"
  ];

  var STEP2_CONFIG = {
    "Cold Email & Deliverability": {
      prompt: "How is your cold email running today?",
      chips: [
        "Not sending yet",
        "Sending, but landing in spam",
        "Sending, but few replies",
        "Sending well and want to scale"
      ]
    },
    "Ecommerce Email/SMS Flows": {
      prompt: "Where are your email and SMS flows today?",
      chips: [
        "No flows set up yet",
        "Flows live, but underperforming",
        "Switching platforms, such as to MailerLite",
        "Want newsletters and campaigns managed"
      ]
    },
    "AI Voice Agent": {
      prompt: "What should the voice agent handle?",
      chips: [
        "Inbound calls and booking",
        "Calling back new leads fast",
        "After hours and overflow calls",
        "Outbound follow up with opted in leads"
      ]
    },
    "AI SEO / ChatGPT Visibility": {
      prompt: "How visible are you in AI search today?",
      chips: [
        "Not showing up in ChatGPT or AI answers",
        "Show up sometimes, want more",
        "Not sure, want a check",
        "Want SEO and AI visibility together"
      ]
    },
    "Quick Question": {
      prompt: "What is your question about?",
      chips: [
        "Pricing and terms",
        "How fast you can launch",
        "Deliverability or compliance",
        "Which service fits me",
        "Something else"
      ],
      allowSkip: true
    }
  };

  var FAQS = [
    {
      id: "F1",
      q: "How does pricing work?",
      a: "Programs run month to month with no long term contract. Scope depends on the channels you need, and you get an exact quote on a 30 minute call with Ahmad."
    },
    {
      id: "F2",
      q: "How fast can you launch?",
      a: "Outbound programs go live once sending domains are warmed and you approve the first sequences. Paid and newsletter timelines depend on scope. We agree the launch plan on the first call."
    },
    {
      id: "F3",
      q: "What makes Be Leaded different?",
      a: "Ahmad Khan, the founder, takes every first call and stays on every account. You approve every list and every message before it sends, and you can read every reply."
    },
    {
      id: "F4",
      q: "Do you handle deliverability, compliance and MailerLite?",
      a: "Yes. We set up, warm and monitor separate sending domains, so cold volume never goes out from your company domain. Cold email follows CAN-SPAM, and SMS and voice only reach people who opted in. We also set up and run MailerLite for newsletters and automations."
    },
    {
      id: "F5",
      q: "Can I book directly with Ahmad?",
      a: "Yes. Pick a time that works for you and Ahmad takes the call himself.",
      directBookLabel: "Book a 30 minute call"
    }
  ];

  var TOOL_OPENERS = {
    "/tools/": {
      id: "T0", label: "Ask Be Leaded",
      msg: "Trying one of our free tools? Tell us what you are checking and we will point you to the fix.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/email-spam-score-tester/": {
      id: "T1", label: "Get a quick audit",
      msg: "Saw you are checking your spam score. Want help fixing what is landing you in spam?",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/blacklist-checker/": {
      id: "T2", label: "Get a quick audit",
      msg: "Saw you are checking blacklists. Want help getting your domain or IP delisted and kept clean?",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/outbound-calculator/": {
      id: "T3", label: "Ask Be Leaded",
      msg: "Planning your outbound numbers? We can build the list, sending setup and copy, and book the meetings for you.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/inbox-setup-checker/": {
      id: "T4", label: "Get a quick audit",
      msg: "Checking your inbox setup? If anything fails, we can set up and warm sending domains for you.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/email-deliverability-checker/": {
      id: "T5", label: "Get a quick audit",
      msg: "Checking deliverability? If SPF, DKIM or DMARC looks off, we can fix it and keep your mail in the inbox.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/dmarc-spf-dkim-generator/": {
      id: "T6", label: "Get a quick audit",
      msg: "Generating DNS records? We can publish them correctly and monitor them so your mail keeps landing.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/spam-word-checker/": {
      id: "T7", label: "Get a quick audit",
      msg: "Checking your copy for spam words? We write cold email that gets replies, and you approve every line.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/email-header-analyzer/": {
      id: "T8", label: "Get a quick audit",
      msg: "Reading email headers? If the results point to a delivery problem, we can find the cause and fix it.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/subject-line-tester/": {
      id: "T9", label: "Ask Be Leaded",
      msg: "Testing subject lines? We write and test cold email and newsletters that get opened and answered.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/linkedin-sms-character-counter/": {
      id: "T10", label: "Ask Be Leaded",
      msg: "Writing LinkedIn or SMS messages? We run LinkedIn outreach and consent based SMS for brands.",
      highlight: "Quick Question"
    },
    "/tools/mx-lookup/": {
      id: "T11", label: "Get a quick audit",
      msg: "Looking up MX records? We can check your full sending setup and fix anything that hurts delivery.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/reverse-dns-checker/": {
      id: "T12", label: "Get a quick audit",
      msg: "Checking reverse DNS? We can review your sending setup end to end and fix what holds it back.",
      highlight: "Cold Email & Deliverability"
    },
    "/tools/domain-age-checker/": {
      id: "T13", label: "Get a quick audit",
      msg: "Checking domain age? New sending domains need the right setup and warmup, and we handle both.",
      highlight: "Cold Email & Deliverability"
    }
  };

  var SERVICE_GROUPS = [
    {
      id: "S1",
      routes: ["/cold-email-agency/", "/cold-email-deliverability/", "/outsourced-sdr-team/", "/full-cycle-outbound-lead-generation/"],
      label: "Ask Be Leaded",
      msg: "Want cold email that lands in the inbox and books qualified meetings? Tell us where you are today.",
      highlight: "Cold Email & Deliverability"
    },
    {
      id: "S2",
      routes: ["/ecommerce-email-sms-marketing/", "/ecommerce-newsletter-agency/", "/newsletter-agency/", "/mailerlite-agency/", "/sms-marketing-agency/", "/newsletters/"],
      label: "Ask Be Leaded",
      msg: "Want email, SMS and newsletter flows that bring customers back? Tell us what you run today.",
      highlight: "Ecommerce Email/SMS Flows"
    },
    {
      id: "S3",
      routes: ["/ai-voice-agents/", "/ai-voice-agent-for-restaurants/", "/ai-appointment-booking-agent-medical-practices/", "/custom-ai-agent-development/", "/ai-automation-agency/", "/ai-implementation-small-business/", "/marketing-workflows/"],
      label: "Ask Be Leaded",
      msg: "Want every inbound lead called back and booked fast? Tell us how leads reach you today.",
      highlight: "AI Voice Agent"
    },
    {
      id: "S4",
      routes: ["/ai-seo-agency/"],
      label: "Ask Be Leaded",
      msg: "Want your company to show up when buyers ask ChatGPT and Google? Tell us where you stand today.",
      highlight: "AI SEO / ChatGPT Visibility"
    },
    {
      id: "S5",
      routes: [
        "/appointment-setting/", "/appointment-setting-for-commercial-roofing/", "/lead-generation-services/",
        "/lead-generation-outsourcing/", "/lead-generation-for-technology-companies/", "/linkedin-lead-generation-agency/",
        "/cold-calling-services/", "/demand-generation-agency/", "/month-to-month-lead-generation/",
        "/it-lead-generation/", "/account-based-marketing-agency/", "/m-and-a-deal-flow/",
        "/private-equity-deal-sourcing/", "/search-fund-deal-sourcing/", "/m-and-a-buyer-outreach/"
      ],
      label: "Ask Be Leaded",
      msg: "Want more qualified sales meetings on your calendar? Tell us what you sell and who you sell to.",
      highlight: "Cold Email & Deliverability"
    },
    {
      id: "S6",
      routes: ["/", "/services/", "/match/"],
      label: "Ask Be Leaded",
      msg: "What are you looking to grow or fix right now?",
      highlight: null
    }
  ];

  function normalizePath(p) {
    var s = String(p || "/").toLowerCase().split("?")[0].split("#")[0];
    if (!s.startsWith("/")) s = "/" + s;
    if (s.endsWith("/index.html")) s = s.slice(0, -10);
    if (!s.endsWith("/")) s += "/";
    return s;
  }

  function getPageSlug(p) {
    var s = normalizePath(p).replace(/^\/+|\/+$/g, "");
    if (!s) return "home";
    return s.replace(/\//g, "-").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60) || "home";
  }

  function resolveOpener(p) {
    var path = normalizePath(p);
    if (TOOL_OPENERS[path]) return TOOL_OPENERS[path];
    if (path.indexOf("/tools/") === 0) {
      var isAudit = false;
      for (var i = 0; i < AUDIT_SLUG_WORDS.length; i++) {
        if (path.indexOf(AUDIT_SLUG_WORDS[i]) !== -1) { isAudit = true; break; }
      }
      return {
        id: "TF",
        label: isAudit ? "Get a quick audit" : "Ask Be Leaded",
        msg: "Need help acting on what this tool shows? Tell us what you are working on and we will point you to the next step.",
        highlight: "Cold Email & Deliverability"
      };
    }
    for (var g = 0; g < SERVICE_GROUPS.length; g++) {
      if (SERVICE_GROUPS[g].routes.indexOf(path) !== -1) return SERVICE_GROUPS[g];
    }
    if (path.indexOf("/industries/") === 0) {
      return SERVICE_GROUPS[4];
    }
    return {
      id: "SF",
      label: "Ask Be Leaded",
      msg: "What are you looking to grow or fix right now?",
      highlight: null
    };
  }

  function readFirstTouch() {
    var keys = ["landing_page", "first_referrer", "traffic_class", "utm_source", "utm_medium", "utm_campaign"];
    try {
      var raw = localStorage.getItem("bl_ft");
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          var out = {};
          for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (typeof parsed[k] === "string" && parsed[k]) out[k] = parsed[k].slice(0, 280);
          }
          if (!out.traffic_class) out.traffic_class = "unknown";
          return out;
        }
      }
    } catch (e) {}
    return { traffic_class: "unknown" };
  }

  function readUrlUtms() {
    var utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
    var out = {};
    var count = 0;
    try {
      var sp = new URLSearchParams(window.location.search || "");
      for (var i = 0; i < utmKeys.length; i++) {
        var v = sp.get(utmKeys[i]);
        if (v) { out[utmKeys[i]] = v.slice(0, 140); count++; }
      }
    } catch (e) {}
    return count ? out : null;
  }

  function normalizeCompanyDomain(raw) {
    var s = String(raw || "").trim().toLowerCase();
    if (!s || s.indexOf("@") !== -1 || /\s/.test(s)) return null;
    s = s.replace(/^https?:\/\//, "").replace(/^www\./, "");
    s = s.split("/")[0].split("?")[0].split("#")[0].replace(/\.$/, "");
    if (!s || s.length > 253 || s.indexOf(".") === -1) return null;
    if (FREE_MAIL[s]) return null;
    var parts = s.split(".");
    if (parts.length < 2) return null;
    var tld = parts[parts.length - 1];
    if (!/^[a-z]{2,63}$/.test(tld)) return null;
    for (var i = 0; i < parts.length; i++) {
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(parts[i])) return null;
    }
    return s;
  }

  function isValidEmail(raw) {
    var s = String(raw || "").trim().toLowerCase();
    if (!s || s.length > 254) return false;
    var at = s.indexOf("@");
    if (at < 1 || at > 64) return false;
    return /^[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s);
  }

  function isFreeMailEmail(email) {
    var s = String(email || "").trim().toLowerCase();
    var at = s.indexOf("@");
    if (at === -1) return false;
    return !!FREE_MAIL[s.slice(at + 1)];
  }

  function buildCalendlyUrl(pageSlug, name, email) {
    var params = [
      "utm_source=beleaded",
      "utm_medium=site",
      "utm_campaign=chat_widget",
      "utm_content=" + encodeURIComponent(pageSlug)
    ];
    if (name) params.push("name=" + encodeURIComponent(name));
    if (email) params.push("email=" + encodeURIComponent(email));
    return CALENDLY_BASE + "?" + params.join("&");
  }

  function sendGtag(eventName, params) {
    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", eventName, params);
      }
    } catch (e) {}
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function injectStyles() {
    if (document.getElementById("bl-cw-style")) return;
    var style = document.createElement("style");
    style.id = "bl-cw-style";
    style.textContent = [
      ".bl-cw-root,.bl-cw-root *{box-sizing:border-box;font-family:var(--text,system-ui,-apple-system,sans-serif)}",
      ".bl-cw-root{position:fixed;right:16px;bottom:16px;z-index:85;display:flex;flex-direction:column;align-items:flex-end;gap:10px;max-width:calc(100vw - 24px)}",
      ".bl-cw-root.bl-cw-suppressed{opacity:0;visibility:hidden;pointer-events:none}",
      ".bl-cw-launcher{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:10px 16px;background:var(--ink,#111204);color:var(--paper,#FBFCF8);border:1.5px solid var(--ink,#111204);border-radius:999px;font-size:14px;font-weight:600;line-height:1.1;letter-spacing:-.01em;cursor:pointer;box-shadow:0 8px 24px -10px rgba(17,18,4,.42);transition:transform .14s ease,background-color .14s ease}",
      ".bl-cw-launcher:hover{background:#23270F;transform:translateY(-1px)}",
      ".bl-cw-launcher:focus-visible{outline:2px solid var(--lime,#C7FB6D);outline-offset:2px}",
      ".bl-cw-dot{width:8px;height:8px;border-radius:50%;background:var(--lime,#C7FB6D);flex:0 0 auto}",
      ".bl-cw-teaser{position:relative;width:min(310px,calc(100vw - 32px));padding:12px 34px 12px 14px;background:var(--paper,#FBFCF8);color:var(--ink,#111204);border:1.5px solid var(--ink,#111204);border-radius:14px;box-shadow:0 14px 32px -16px rgba(17,18,4,.35);cursor:pointer;text-align:left;font-size:13.5px;line-height:1.45}",
      ".bl-cw-teaser:focus-visible{outline:2px solid var(--signal,#3F6B00);outline-offset:2px}",
      ".bl-cw-teaser-close{position:absolute;top:6px;right:6px;width:24px;height:24px;border:0;background:transparent;color:var(--ink-2,#474C3C);border-radius:6px;cursor:pointer;font-size:16px;line-height:1;display:inline-flex;align-items:center;justify-content:center}",
      ".bl-cw-teaser-close:hover{background:var(--paper-2,#F2F5EB);color:var(--ink,#111204)}",
      ".bl-cw-backdrop{position:fixed;inset:0;z-index:89;background:rgba(17,18,4,.28);display:none}",
      ".bl-cw-backdrop[data-open='true']{display:block}",
      ".bl-cw-panel{position:fixed;right:16px;bottom:16px;z-index:90;width:380px;max-width:calc(100vw - 32px);max-height:min(620px,calc(100vh - 32px));display:none;flex-direction:column;background:var(--paper,#FBFCF8);color:var(--ink,#111204);border:1.5px solid var(--ink,#111204);border-radius:18px;box-shadow:0 24px 64px -24px rgba(17,18,4,.48);overflow:hidden}",
      ".bl-cw-panel[data-open='true']{display:flex}",
      ".bl-cw-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;background:var(--paper-2,#F2F5EB);border-bottom:1px solid var(--line-2,#C9CFBC)}",
      ".bl-cw-brand{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".bl-cw-title{font-family:var(--display,var(--text,sans-serif));font-size:15px;font-weight:700;line-height:1.15;color:var(--ink,#111204)}",
      ".bl-cw-step{font-size:12px;color:var(--ink-3,#6B7160);line-height:1.2}",
      ".bl-cw-head-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto}",
      ".bl-cw-head-btn{border:1px solid var(--line-2,#C9CFBC);background:var(--card,#FFFFFF);color:var(--ink,#111204);border-radius:8px;padding:5px 9px;font-size:12px;font-weight:600;cursor:pointer;line-height:1.2}",
      ".bl-cw-head-btn:hover{border-color:var(--ink,#111204);background:var(--paper,#FBFCF8)}",
      ".bl-cw-close{width:32px;height:32px;border:1px solid var(--line-2,#C9CFBC);background:var(--card,#FFFFFF);color:var(--ink,#111204);border-radius:8px;font-size:18px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
      ".bl-cw-close:hover{border-color:var(--ink,#111204)}",
      ".bl-cw-body{flex:1 1 auto;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:12px}",
      ".bl-cw-msg{background:var(--card,#FFFFFF);border:1px solid var(--line,#DDE2D2);border-radius:12px;padding:11px 13px;font-size:14px;line-height:1.48;color:var(--ink,#111204)}",
      ".bl-cw-msg-prompt{font-size:13px;font-weight:600;color:var(--ink-2,#474C3C);margin:0}",
      ".bl-cw-chips{display:flex;flex-direction:column;gap:8px}",
      ".bl-cw-chip{width:100%;text-align:left;padding:10px 12px;min-height:42px;background:var(--card,#FFFFFF);color:var(--ink,#111204);border:1.5px solid var(--line-2,#C9CFBC);border-radius:10px;font-size:13.5px;font-weight:600;line-height:1.3;cursor:pointer;transition:border-color .12s ease,background-color .12s ease}",
      ".bl-cw-chip:hover{border-color:var(--ink,#111204);background:var(--paper-2,#F2F5EB)}",
      ".bl-cw-chip:focus-visible{outline:2px solid var(--signal,#3F6B00);outline-offset:1px}",
      ".bl-cw-chip.is-highlight{border-color:var(--signal,#3F6B00);box-shadow:inset 0 0 0 1px var(--lime-3,#A6E23A);background:color-mix(in srgb,var(--lime,#C7FB6D) 16%,var(--card,#FFFFFF))}",
      ".bl-cw-faq-wrap{margin-top:4px;padding-top:10px;border-top:1px solid var(--line,#DDE2D2);display:flex;flex-direction:column;gap:6px}",
      ".bl-cw-faq-label{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3,#6B7160);margin:0}",
      ".bl-cw-faq-list{display:flex;flex-wrap:wrap;gap:6px}",
      ".bl-cw-faq-chip{padding:6px 10px;background:var(--paper-2,#F2F5EB);color:var(--ink,#111204);border:1px solid var(--line-2,#C9CFBC);border-radius:999px;font-size:12.5px;font-weight:500;cursor:pointer;line-height:1.25;text-align:left}",
      ".bl-cw-faq-chip:hover{border-color:var(--ink,#111204);background:var(--card,#FFFFFF)}",
      ".bl-cw-field{display:flex;flex-direction:column;gap:5px}",
      ".bl-cw-label{font-size:13px;font-weight:600;color:var(--ink,#111204)}",
      ".bl-cw-input,.bl-cw-textarea{width:100%;padding:10px 12px;font-size:15px;line-height:1.35;color:var(--ink,#111204);background:var(--card,#FFFFFF);border:1.5px solid var(--line-2,#C9CFBC);border-radius:10px}",
      ".bl-cw-input:focus,.bl-cw-textarea:focus{outline:none;border-color:var(--ink,#111204);box-shadow:0 0 0 2px color-mix(in srgb,var(--lime,#C7FB6D) 60%,transparent)}",
      ".bl-cw-textarea{min-height:84px;resize:vertical}",
      ".bl-cw-help{font-size:12.5px;color:var(--ink-3,#6B7160);margin:0;line-height:1.4}",
      ".bl-cw-err{font-size:12.5px;color:#9A1F1F;margin:0;font-weight:500;line-height:1.35}",
      ".bl-cw-nudge{font-size:12.5px;color:var(--signal,#3F6B00);background:color-mix(in srgb,var(--lime,#C7FB6D) 22%,var(--card,#FFFFFF));border:1px solid var(--lime-3,#A6E23A);border-radius:8px;padding:8px 10px;margin:0;line-height:1.4}",
      ".bl-cw-primary{width:100%;min-height:44px;padding:11px 16px;background:var(--lime,#C7FB6D);color:var(--on-lime,#111204);border:1.5px solid var(--ink,#111204);border-radius:10px;font-size:14.5px;font-weight:700;line-height:1.2;cursor:pointer;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}",
      ".bl-cw-primary:hover{background:var(--lime-2,#B8F24F)}",
      ".bl-cw-link-btn{align-self:flex-start;border:0;background:transparent;padding:4px 0;color:var(--ink-2,#474C3C);font-size:13px;font-weight:600;text-decoration:underline;cursor:pointer}",
      ".bl-cw-link-btn:hover{color:var(--ink,#111204)}",
      ".bl-cw-text-link{color:var(--ink,#111204);font-size:13px;font-weight:600;text-decoration:underline}",
      ".bl-cw-privacy{font-size:12px;color:var(--ink-3,#6B7160);margin:0;line-height:1.4}",
      ".bl-cw-privacy a{color:var(--ink-2,#474C3C);text-decoration:underline}",
      ".bl-cw-secondary{font-size:12.5px;color:var(--ink-2,#474C3C);margin:0;text-align:center}",
      ".bl-cw-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none}",
      ".bl-cw-actions{display:flex;flex-direction:column;gap:8px}",
      "@media (max-width:480px){",
      ".bl-cw-root{right:12px;bottom:8px;max-width:calc(100vw - 24px)}",
      ".bl-cw-launcher{padding:7px 13px;font-size:13px;min-height:36px}",
      ".bl-cw-panel{left:0;right:0;bottom:0;width:100%;max-width:100%;max-height:88dvh;border-radius:18px 18px 0 0;border-left:0;border-right:0;border-bottom:0;padding-bottom:env(safe-area-inset-bottom,0)}",
      "}"
    ].join("");
    document.head.appendChild(style);
  }

  function init() {
    if (!document.body) return;
    injectStyles();

    var path = normalizePath(window.location.pathname);
    var pageSlug = getPageSlug(path);
    var opener = resolveOpener(path);
    var isToolPage = path.indexOf("/tools/") === 0;
    var firstTouch = readFirstTouch();
    var trafficClass = firstTouch.traffic_class || "unknown";

    var state = {
      open: false,
      step: 1,
      faqMode: false,
      activeFaqId: null,
      serviceChip: null,
      volumeChip: null,
      domain: null,
      questionText: null,
      name: "",
      workEmail: "",
      isWorkEmail: true,
      freeMailNudged: false,
      submitFailed: false,
      toolResultSeen: false,
      teaserShown: false,
      teaserClosed: false
    };

    try {
      if (sessionStorage.getItem(TEASER_KEY) === "1") state.teaserClosed = true;
    } catch (e) {}

    var root = el("div", "bl-cw-root");
    root.setAttribute("data-bl-chat-widget", "1");

    var teaser = el("div", "bl-cw-teaser");
    teaser.setAttribute("role", "button");
    teaser.setAttribute("tabindex", "0");
    teaser.setAttribute("aria-label", opener.label + ": " + opener.msg);
    teaser.hidden = true;
    var teaserText = el("span", null, opener.msg);
    var teaserClose = el("button", "bl-cw-teaser-close", "\u00d7");
    teaserClose.type = "button";
    teaserClose.setAttribute("aria-label", "Close message");
    teaser.appendChild(teaserText);
    teaser.appendChild(teaserClose);

    var launcher = el("button", "bl-cw-launcher");
    launcher.type = "button";
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-controls", "bl-cw-panel");
    launcher.appendChild(el("span", "bl-cw-dot"));
    launcher.appendChild(el("span", null, opener.label));

    root.appendChild(teaser);
    root.appendChild(launcher);

    var backdrop = el("div", "bl-cw-backdrop");
    backdrop.setAttribute("data-open", "false");

    var panel = el("section", "bl-cw-panel");
    panel.id = "bl-cw-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Be Leaded guided chat");
    panel.setAttribute("data-open", "false");

    var head = el("div", "bl-cw-head");
    var brand = el("div", "bl-cw-brand");
    var brandTitle = el("div", "bl-cw-title", "Be Leaded");
    var stepLabel = el("div", "bl-cw-step", "Step 1 of 4");
    brand.appendChild(brandTitle);
    brand.appendChild(stepLabel);

    var headActions = el("div", "bl-cw-head-actions");
    var backBtn = el("button", "bl-cw-head-btn", "Back");
    backBtn.type = "button";
    backBtn.hidden = true;
    var faqHeadBtn = el("button", "bl-cw-head-btn", "Questions");
    faqHeadBtn.type = "button";
    faqHeadBtn.hidden = true;
    var closeBtn = el("button", "bl-cw-close", "\u00d7");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close chat");
    headActions.appendChild(backBtn);
    headActions.appendChild(faqHeadBtn);
    headActions.appendChild(closeBtn);
    head.appendChild(brand);
    head.appendChild(headActions);

    var body = el("div", "bl-cw-body");
    body.setAttribute("aria-live", "polite");

    var hpInput = el("input", "bl-cw-hp");
    hpInput.type = "text";
    hpInput.name = "hp";
    hpInput.tabIndex = -1;
    hpInput.autocomplete = "off";
    hpInput.setAttribute("aria-hidden", "true");

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(hpInput);

    document.body.appendChild(backdrop);
    document.body.appendChild(root);
    document.body.appendChild(panel);

    function isBookBarVisible() {
      var bar = document.querySelector(".book-bar");
      if (!bar || bar.hidden) return false;
      var cs = window.getComputedStyle(bar);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      var rect = bar.getBoundingClientRect();
      return rect.height > 0 && rect.width > 0;
    }

    function updatePosition() {
      var navOpen = document.body.classList.contains("nav-open");
      var calOpen = document.documentElement.classList.contains("bl-cal-open");
      root.classList.toggle("bl-cw-suppressed", navOpen || calOpen || state.open);

      var bar = document.querySelector(".book-bar");
      var barVisible = isBookBarVisible();
      if (barVisible && bar) {
        var h = Math.ceil(bar.getBoundingClientRect().height);
        root.style.bottom = (h + 12) + "px";
        if (!teaser.hidden) teaser.hidden = true;
      } else {
        root.style.bottom = window.innerWidth <= 480 ? "8px" : "16px";
      }
    }

    function dismissTeaser() {
      state.teaserClosed = true;
      teaser.hidden = true;
      try { sessionStorage.setItem(TEASER_KEY, "1"); } catch (e) {}
    }

    function maybeShowTeaser() {
      if (state.open || state.teaserShown || state.teaserClosed) return;
      if (window.innerWidth <= 767 && isBookBarVisible()) return;
      state.teaserShown = true;
      teaser.hidden = false;
      try { sessionStorage.setItem(TEASER_KEY, "1"); } catch (e) {}
    }

    function fireStepEvent(stepNum) {
      sendGtag("chat_widget_step", {
        opener_id: opener.id,
        page_slug: pageSlug,
        step: stepNum,
        service_chip: state.serviceChip || "",
        volume_chip: state.volumeChip || ""
      });
    }

    function makeBookingLink(label, className) {
      var a = el("a", className, label);
      a.href = buildCalendlyUrl(pageSlug, state.name, state.workEmail);
      a.target = "_blank";
      a.rel = "noopener";
      a.setAttribute("data-cta", "chat_widget");
      a.addEventListener("click", function () {
        sendGtag("chat_widget_book_call_click", {
          opener_id: opener.id,
          page_slug: pageSlug,
          service_chip: state.serviceChip || "",
          traffic_class: trafficClass
        });
      });
      return a;
    }

    function renderFaqStrip() {
      var wrap = el("div", "bl-cw-faq-wrap");
      wrap.appendChild(el("p", "bl-cw-faq-label", "Common questions"));
      var list = el("div", "bl-cw-faq-list");
      for (var i = 0; i < FAQS.length; i++) {
        (function (faq) {
          var btn = el("button", "bl-cw-faq-chip", faq.q);
          btn.type = "button";
          btn.addEventListener("click", function () {
            state.faqMode = true;
            state.activeFaqId = faq.id;
            render();
          });
          list.appendChild(btn);
        })(FAQS[i]);
      }
      wrap.appendChild(list);
      return wrap;
    }

    function renderFaqView() {
      stepLabel.textContent = "Common questions";
      backBtn.hidden = false;
      faqHeadBtn.hidden = true;

      if (state.activeFaqId) {
        var found = null;
        for (var i = 0; i < FAQS.length; i++) {
          if (FAQS[i].id === state.activeFaqId) { found = FAQS[i]; break; }
        }
        if (found) {
          body.appendChild(el("p", "bl-cw-msg-prompt", found.q));
          body.appendChild(el("div", "bl-cw-msg", found.a));
          var actions = el("div", "bl-cw-actions");
          if (found.directBookLabel) {
            actions.appendChild(makeBookingLink(found.directBookLabel, "bl-cw-primary"));
          }
          var bridge = el("button", "bl-cw-chip", "Start my request");
          bridge.type = "button";
          bridge.addEventListener("click", function () {
            state.faqMode = false;
            state.activeFaqId = null;
            render();
          });
          actions.appendChild(bridge);
          if (!found.directBookLabel) {
            actions.appendChild(makeBookingLink("Or book 30 minutes with Ahmad", "bl-cw-text-link"));
          }
          body.appendChild(actions);
        }
      }
      body.appendChild(renderFaqStrip());
    }

    function getStep5Copy() {
      var first = (state.name || "").trim().split(/\s+/)[0] || "there";
      var dom = state.domain || "your site";
      if (state.serviceChip === "Cold Email & Deliverability") {
        return "Thanks, " + first + ". We will review " + dom + " and your sending setup before we talk. Book 30 minutes with Ahmad to walk through what is holding back your inbox placement and replies.";
      }
      if (state.serviceChip === "Ecommerce Email/SMS Flows") {
        return "Thanks, " + first + ". We will look at " + dom + " and your current flows before we talk. Book 30 minutes with Ahmad to map the email and SMS flows worth building first.";
      }
      if (state.serviceChip === "AI Voice Agent") {
        return "Thanks, " + first + ". We will review " + dom + " and how leads reach you today. Book 30 minutes with Ahmad to see how a voice agent would answer, qualify and book your callers.";
      }
      if (state.serviceChip === "AI SEO / ChatGPT Visibility") {
        return "Thanks, " + first + ". We will check how " + dom + " shows up in AI search and Google before we talk. Book 30 minutes with Ahmad to go over what to fix first.";
      }
      return "Thanks, " + first + ". We got your question and the team will follow up. If you want an answer faster, book 30 minutes with Ahmad.";
    }

    function buildPayload() {
      var pageUrl = window.location.href.split("#")[0].slice(0, 500);
      var ft = readFirstTouch();
      var utms = readUrlUtms();
      var payload = {
        page_url: pageUrl,
        page_slug: pageSlug,
        opener_id: opener.id,
        service_chip: state.serviceChip,
        volume_chip: state.volumeChip,
        question_text: state.questionText,
        domain: state.domain,
        name: state.name,
        work_email: state.workEmail,
        is_work_email: state.isWorkEmail,
        first_touch_source: ft,
        timestamp: new Date().toISOString(),
        lead_source: "chat_widget",
        hp: hpInput.value || ""
      };
      if (utms) payload.utm_params = utms;
      if (isToolPage) {
        payload.tool_context = {
          opener_id: opener.id,
          page_slug: pageSlug,
          tool_result_seen: state.toolResultSeen
        };
      }
      return payload;
    }

    function postLeadOnce(payload) {
      return fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload),
        credentials: "omit",
        keepalive: true
      }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res;
      });
    }

    function submitLead() {
      var payload = buildPayload();
      state.submitFailed = false;
      state.step = 5;
      sendGtag("chat_widget_lead_submit", {
        opener_id: opener.id,
        page_slug: pageSlug,
        service_chip: state.serviceChip || "",
        volume_chip: state.volumeChip || "",
        is_work_email: state.isWorkEmail,
        traffic_class: trafficClass
      });
      fireStepEvent(5);
      render();

      postLeadOnce(payload).catch(function () {
        setTimeout(function () {
          postLeadOnce(payload).catch(function () {
            state.submitFailed = true;
            if (state.open && state.step === 5 && !state.faqMode) render();
          });
        }, 2500);
      });
    }

    function render() {
      while (body.firstChild) body.removeChild(body.firstChild);

      if (state.faqMode) {
        renderFaqView();
        return;
      }

      if (state.step === 1) {
        stepLabel.textContent = "Step 1 of 4";
        backBtn.hidden = true;
        faqHeadBtn.hidden = true;

        body.appendChild(el("div", "bl-cw-msg", opener.msg));
        body.appendChild(el("p", "bl-cw-msg-prompt", "Pick what fits best."));

        var chips = el("div", "bl-cw-chips");
        for (var i = 0; i < SERVICE_CHIPS.length; i++) {
          (function (label) {
            var btn = el("button", "bl-cw-chip" + (opener.highlight === label ? " is-highlight" : ""), label);
            btn.type = "button";
            btn.addEventListener("click", function () {
              state.serviceChip = label;
              state.volumeChip = null;
              state.step = 2;
              fireStepEvent(2);
              render();
            });
            chips.appendChild(btn);
          })(SERVICE_CHIPS[i]);
        }
        body.appendChild(chips);
        body.appendChild(renderFaqStrip());
        return;
      }

      if (state.step === 2) {
        stepLabel.textContent = "Step 2 of 4";
        backBtn.hidden = false;
        faqHeadBtn.hidden = false;

        var cfg = STEP2_CONFIG[state.serviceChip] || STEP2_CONFIG["Quick Question"];
        body.appendChild(el("div", "bl-cw-msg", cfg.prompt));
        var list2 = el("div", "bl-cw-chips");
        for (var j = 0; j < cfg.chips.length; j++) {
          (function (label) {
            var btn = el("button", "bl-cw-chip", label);
            btn.type = "button";
            btn.addEventListener("click", function () {
              state.volumeChip = label;
              state.step = 3;
              fireStepEvent(3);
              render();
            });
            list2.appendChild(btn);
          })(cfg.chips[j]);
        }
        body.appendChild(list2);

        if (cfg.allowSkip) {
          var skipBtn = el("button", "bl-cw-link-btn", "Skip and type my question");
          skipBtn.type = "button";
          skipBtn.addEventListener("click", function () {
            state.volumeChip = null;
            state.step = 3;
            fireStepEvent(3);
            render();
          });
          body.appendChild(skipBtn);
        }
        return;
      }

      if (state.step === 3) {
        stepLabel.textContent = "Step 3 of 4";
        backBtn.hidden = false;
        faqHeadBtn.hidden = false;

        var isQuick = state.serviceChip === "Quick Question";
        body.appendChild(el("div", "bl-cw-msg", "What is your company website?"));

        var form3 = el("form", "bl-cw-actions");
        form3.noValidate = true;

        var fieldDom = el("div", "bl-cw-field");
        var domLabel = el("label", "bl-cw-label", "Website");
        domLabel.setAttribute("for", "bl-cw-domain");
        var domInput = el("input", "bl-cw-input");
        domInput.id = "bl-cw-domain";
        domInput.type = "text";
        domInput.placeholder = "yourcompany.com";
        domInput.autocomplete = "url";
        domInput.value = state.domain || "";
        var domHelp = el("p", "bl-cw-help", "We review it before the call so we can get straight to the point.");
        var domErr = el("p", "bl-cw-err");
        domErr.hidden = true;
        fieldDom.appendChild(domLabel);
        fieldDom.appendChild(domInput);
        fieldDom.appendChild(domHelp);
        fieldDom.appendChild(domErr);
        form3.appendChild(fieldDom);

        var qInput = null;
        if (isQuick) {
          var fieldQ = el("div", "bl-cw-field");
          var qLabel = el("label", "bl-cw-label", "Your question");
          qLabel.setAttribute("for", "bl-cw-question");
          qInput = el("textarea", "bl-cw-textarea");
          qInput.id = "bl-cw-question";
          qInput.placeholder = "Type your question here";
          qInput.maxLength = 500;
          qInput.value = state.questionText || "";
          fieldQ.appendChild(qLabel);
          fieldQ.appendChild(qInput);
          form3.appendChild(fieldQ);
        }

        var contBtn = el("button", "bl-cw-primary", "Continue");
        contBtn.type = "submit";
        form3.appendChild(contBtn);

        if (isQuick) {
          var skipDom = el("button", "bl-cw-link-btn", "Skip for now");
          skipDom.type = "button";
          skipDom.addEventListener("click", function () {
            state.domain = null;
            state.questionText = qInput && qInput.value.trim() ? qInput.value.trim().slice(0, 500) : null;
            state.step = 4;
            fireStepEvent(4);
            render();
          });
          form3.appendChild(skipDom);
        }

        form3.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var rawVal = domInput.value.trim();
          if (!rawVal && isQuick) {
            state.domain = null;
            state.questionText = qInput && qInput.value.trim() ? qInput.value.trim().slice(0, 500) : null;
            state.step = 4;
            fireStepEvent(4);
            render();
            return;
          }
          var norm = normalizeCompanyDomain(rawVal);
          if (!norm) {
            domErr.textContent = "Enter your company website, like yourcompany.com.";
            domErr.hidden = false;
            domInput.focus();
            return;
          }
          state.domain = norm;
          state.questionText = qInput && qInput.value.trim() ? qInput.value.trim().slice(0, 500) : null;
          state.step = 4;
          fireStepEvent(4);
          render();
        });

        body.appendChild(form3);
        domInput.focus();
        return;
      }

      if (state.step === 4) {
        stepLabel.textContent = "Step 4 of 4";
        backBtn.hidden = false;
        faqHeadBtn.hidden = false;

        body.appendChild(el("div", "bl-cw-msg", "Where should we send your next step?"));

        var form4 = el("form", "bl-cw-actions");
        form4.noValidate = true;

        var fName = el("div", "bl-cw-field");
        var nLabel = el("label", "bl-cw-label", "Name");
        nLabel.setAttribute("for", "bl-cw-name");
        var nInput = el("input", "bl-cw-input");
        nInput.id = "bl-cw-name";
        nInput.type = "text";
        nInput.placeholder = "Your name";
        nInput.autocomplete = "name";
        nInput.value = state.name || "";
        var nErr = el("p", "bl-cw-err");
        nErr.hidden = true;
        fName.appendChild(nLabel);
        fName.appendChild(nInput);
        fName.appendChild(nErr);
        form4.appendChild(fName);

        var fEmail = el("div", "bl-cw-field");
        var eLabel = el("label", "bl-cw-label", "Work email");
        eLabel.setAttribute("for", "bl-cw-email");
        var eInput = el("input", "bl-cw-input");
        eInput.id = "bl-cw-email";
        eInput.type = "email";
        eInput.placeholder = "you@yourcompany.com";
        eInput.autocomplete = "email";
        eInput.value = state.workEmail || "";
        var eErr = el("p", "bl-cw-err");
        eErr.hidden = true;
        var eNudge = el("p", "bl-cw-nudge", "A work email helps us prepare for your company. You can still continue.");
        eNudge.hidden = !state.freeMailNudged;
        fEmail.appendChild(eLabel);
        fEmail.appendChild(eInput);
        fEmail.appendChild(eErr);
        fEmail.appendChild(eNudge);
        form4.appendChild(fEmail);

        eInput.addEventListener("input", function () {
          state.freeMailNudged = false;
          eNudge.hidden = true;
        });

        var subBtn = el("button", "bl-cw-primary", "See my next step");
        subBtn.type = "submit";
        form4.appendChild(subBtn);

        var priv = el("p", "bl-cw-privacy", "We use this only to reply about your request. ");
        var privLink = el("a", null, "Privacy policy");
        privLink.href = "/privacy/";
        priv.appendChild(privLink);
        form4.appendChild(priv);

        form4.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var nm = nInput.value.trim();
          var em = eInput.value.trim().toLowerCase();
          nErr.hidden = true;
          eErr.hidden = true;

          if (nm.length < 2) {
            nErr.textContent = "Enter your name.";
            nErr.hidden = false;
            nInput.focus();
            return;
          }
          if (!isValidEmail(em)) {
            eErr.textContent = "Enter a valid email address.";
            eErr.hidden = false;
            eInput.focus();
            return;
          }

          var free = isFreeMailEmail(em);
          if (free && !state.freeMailNudged) {
            state.freeMailNudged = true;
            eNudge.hidden = false;
            eInput.focus();
            return;
          }

          state.name = nm;
          state.workEmail = em;
          state.isWorkEmail = !free;
          submitLead();
        });

        body.appendChild(form4);
        nInput.focus();
        return;
      }

      if (state.step === 5) {
        stepLabel.textContent = "Next step";
        backBtn.hidden = true;
        faqHeadBtn.hidden = false;

        body.appendChild(el("div", "bl-cw-msg", getStep5Copy()));
        if (state.submitFailed) {
          body.appendChild(el("p", "bl-cw-nudge", "We could not save your details right now, so use the button below to book directly with Ahmad."));
        }
        var actions5 = el("div", "bl-cw-actions");
        actions5.appendChild(makeBookingLink("Book a 30 minute call", "bl-cw-primary"));
        actions5.appendChild(el("p", "bl-cw-secondary", "Month to month, no long term contract."));
        body.appendChild(actions5);
      }
    }

    function openPanel(openSource) {
      if (state.open) return;
      state.open = true;
      dismissTeaser();
      panel.setAttribute("data-open", "true");
      backdrop.setAttribute("data-open", "true");
      launcher.setAttribute("aria-expanded", "true");
      updatePosition();
      render();
      sendGtag("chat_widget_open", {
        opener_id: opener.id,
        page_slug: pageSlug,
        open_source: openSource,
        traffic_class: trafficClass
      });
      fireStepEvent(state.step);
    }

    function closePanel() {
      if (!state.open) return;
      state.open = false;
      state.faqMode = false;
      state.activeFaqId = null;
      panel.setAttribute("data-open", "false");
      backdrop.setAttribute("data-open", "false");
      launcher.setAttribute("aria-expanded", "false");
      updatePosition();
      launcher.focus();
    }

    launcher.addEventListener("click", function () { openPanel("launcher"); });
    teaser.addEventListener("click", function (ev) {
      if (ev.target === teaserClose) return;
      openPanel("teaser");
    });
    teaser.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        openPanel("teaser");
      }
    });
    teaserClose.addEventListener("click", function (ev) {
      ev.stopPropagation();
      dismissTeaser();
    });
    closeBtn.addEventListener("click", closePanel);
    backdrop.addEventListener("click", closePanel);
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && state.open) closePanel();
    });

    backBtn.addEventListener("click", function () {
      if (state.faqMode) {
        state.faqMode = false;
        state.activeFaqId = null;
        render();
        return;
      }
      if (state.step > 1 && state.step <= 4) {
        state.step -= 1;
        fireStepEvent(state.step);
        render();
      }
    });

    faqHeadBtn.addEventListener("click", function () {
      state.faqMode = true;
      state.activeFaqId = null;
      render();
    });

    // Teaser triggers: 20s timer, 50% scroll, or tool result shown
    setTimeout(maybeShowTeaser, 20000);
    window.addEventListener("scroll", function () {
      updatePosition();
      if (!state.teaserShown && !state.teaserClosed) {
        var docH = document.documentElement.scrollHeight - window.innerHeight;
        if (docH > 0 && (window.scrollY || 0) >= docH * 0.5) {
          maybeShowTeaser();
        }
      }
    }, { passive: true });
    window.addEventListener("resize", updatePosition, { passive: true });

    // Watch .book-bar and body class changes so launcher always lifts cleanly
    var mo = new MutationObserver(function () {
      updatePosition();
      if (isToolPage && !state.toolResultSeen) {
        var resNode = document.querySelector("#results:not([hidden]), #out:not([hidden]), .t-res:not([hidden]), [data-tool-results]:not([hidden])");
        if (resNode && resNode.textContent && resNode.textContent.trim().length > 20) {
          state.toolResultSeen = true;
          maybeShowTeaser();
        }
      }
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ["class", "hidden"], subtree: true, childList: false });
    if (isToolPage) {
      var mainEl = document.querySelector("main") || document.body;
      var resObs = new MutationObserver(function () {
        if (state.toolResultSeen) return;
        var resNode = document.querySelector("#results:not([hidden]), #out:not([hidden]), .t-res:not([hidden]), [data-tool-results]:not([hidden])");
        if (resNode && resNode.textContent && resNode.textContent.trim().length > 20) {
          state.toolResultSeen = true;
          maybeShowTeaser();
        }
      });
      resObs.observe(mainEl, { attributes: true, attributeFilter: ["hidden", "class"], childList: true, subtree: true });
    }

    updatePosition();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
