(function(w, d){
  'use strict';
  const LT = w.BeLeadedLiveTools;
  const SC = w.BeLeadedShareCard;
  const form = d.getElementById('stack-form');
  const dInput = d.getElementById('stack-domain');
  const vsInput = d.getElementById('stack-vs');
  const errEl = d.getElementById('lt-err');
  const outEl = d.getElementById('lt-out');
  const liveEl = d.getElementById('lt-live');
  const recentEl = d.getElementById('lt-recent');

  const CATEGORY_ORDER = [
    'Email & Deliverability',
    'Cold Outbound / Sending',
    'CRM & Marketing Automation',
    'Scheduling & Conversion',
    'Analytics & Ads',
    'Hosting & CMS'
  ];

  function normalizeOne(raw, fallbackDomain){
    const domain = raw.domain || fallbackDomain;
    const mx = raw.mx || { hosts: [], provider: 'Not detected' };
    const spf = raw.spf || { found: false, record: null, includes: [], lookupCount: 0 };
    const dmarc = raw.dmarc || { found: false, record: null, policy: null, score: 0 };
    const categories = raw.categories || {};
    const detected = Array.isArray(raw.detected) ? raw.detected : [];
    const riskRaw = raw.deliverabilityRisk || { level: 'medium', signals: [] };

    const mapItems = function(arr){
      return (Array.isArray(arr) ? arr : []).map(function(it){
        return {
          name: it.tool || it.name || '',
          confidence: it.confidence || '',
          evidence: Array.isArray(it.evidence) ? it.evidence.join(', ') : String(it.evidence || '')
        };
      });
    };

    const groups = {
      email: mapItems(categories['Email & Deliverability']),
      crm: mapItems([].concat(categories['Cold Outbound / Sending'] || [], categories['CRM & Marketing Automation'] || [])),
      marketing: mapItems([].concat(categories['Scheduling & Conversion'] || [], categories['Analytics & Ads'] || [])),
      infra: mapItems(categories['Hosting & CMS'])
    };

    const level = String(riskRaw.level || 'medium').toLowerCase();
    const labelMap = { low: 'Low DNS risk', medium: 'Moderate DNS risk', high: 'High DNS risk' };

    return {
      domain: domain,
      label: raw.label || 'detected from public DNS and homepage signals',
      mx: mx,
      spf: spf,
      dmarc: dmarc,
      cnames: Array.isArray(raw.cnames) ? raw.cnames : [],
      homepage: raw.homepage || {},
      categories: categories,
      detected: detected,
      groups: groups,
      risk: {
        level: level,
        label: labelMap[level] || ('DNS risk: ' + level),
        signals: Array.isArray(riskRaw.signals) ? riskRaw.signals : []
      },
      prospectBrief: raw.prospectBrief || ''
    };
  }

  function buildProspectBrief(st){
    if (st.prospectBrief) {
      return st.prospectBrief + '\nPermalink: https://www.beleaded.com/tools/outbound-stack-spy/?d=' + encodeURIComponent(st.domain);
    }
    const lines = [
      '*Prospect Stack Brief: ' + st.domain + '*',
      'Detected from public DNS and homepage signals; undetected does not mean unused.',
      'Mail provider (MX): ' + (st.mx.provider || 'Not detected'),
      'SPF: ' + (st.spf.found ? st.spf.record + ' (' + (st.spf.lookupCount || 0) + '/10 lookups)' : 'Missing'),
      'DMARC: ' + (st.dmarc.found ? (st.dmarc.policy || 'Present') : 'Missing'),
      'Deliverability risk: ' + st.risk.label,
      'Permalink: https://www.beleaded.com/tools/outbound-stack-spy/?d=' + encodeURIComponent(st.domain)
    ];
    return lines.join('\n');
  }

  function renderCategoryCard(title, items){
    const list = Array.isArray(items) ? items : [];
    const body = list.length
      ? '<ul class="w2-stack-list">' + list.map(function(it){
          const ev = Array.isArray(it.evidence) ? it.evidence.join(' · ') : String(it.evidence || '');
          const conf = it.confidence ? '<span class="lt-badge neutral" style="font-size:11px">' + LT.esc(it.confidence) + '</span>' : '';
          return '<li class="w2-stack-item"><div><strong>' + LT.esc(it.tool || it.name) + '</strong>' + (ev ? '<div class="w2-stack-ev">' + LT.esc(ev) + '</div>' : '') + '</div>' + conf + '</li>';
        }).join('') + '</ul>'
      : '<p class="lt-note">None detected in public DNS or homepage signals.</p>';
    return '<div class="lt-card"><div class="lt-head"><h3>' + LT.esc(title) + '</h3><span class="lt-badge neutral">' + list.length + '</span></div>' + body + '</div>';
  }

  function renderDomainPanel(st){
    const badgeCls = st.risk.level === 'low' ? 'pass' : st.risk.level === 'high' ? 'fail' : 'warn';
    const catKeys = CATEGORY_ORDER.filter(function(k){ return k in st.categories; });
    Object.keys(st.categories).forEach(function(k){ if (!catKeys.includes(k)) catKeys.push(k); });
    const finalKeys = catKeys.length ? catKeys : CATEGORY_ORDER;

    return '<div class="lt-card">' +
        '<div class="lt-head">' +
          '<div><h2 style="margin:0">' + LT.esc(st.domain) + '</h2><p class="lt-note" style="margin-top:4px">Detected from public DNS and homepage signals. Undetected does not mean unused.</p></div>' +
          '<span class="lt-badge ' + badgeCls + '">' + LT.esc(st.risk.label) + '</span>' +
        '</div>' +
        '<div class="lt-stats">' +
          '<div class="lt-stat"><p class="lt-stat-lbl">Mail host (MX)</p><p class="lt-stat-val" style="font-size:1.1rem">' + LT.esc(st.mx.provider || 'Not detected') + '</p></div>' +
          '<div class="lt-stat"><p class="lt-stat-lbl">Tools detected</p><p class="lt-stat-val">' + st.detected.length + '</p></div>' +
          '<div class="lt-stat"><p class="lt-stat-lbl">SPF lookups</p><p class="lt-stat-val" style="font-size:1.1rem">' + (st.spf.found ? (Number(st.spf.lookupCount) || 0) + '/10' : 'Missing') + '</p></div>' +
          '<div class="lt-stat"><p class="lt-stat-lbl">DMARC policy</p><p class="lt-stat-val" style="font-size:1.1rem">' + LT.esc(st.dmarc.found ? (st.dmarc.policy || 'Present') : 'Missing') + '</p></div>' +
        '</div>' +
        (st.risk.signals.length ? '<div class="lt-banner ' + badgeCls + '" style="margin-top:14px"><div><strong>DNS risk signals</strong><p>' + LT.esc(st.risk.signals.join(' · ')) + '</p></div></div>' : '') +
      '</div>' +
      '<div class="lt-grid-2">' +
        finalKeys.map(function(k){ return renderCategoryCard(k, st.categories[k]); }).join('') +
      '</div>';
  }

  function renderOutput(primary, rival){
    const canvas = SC.renderStackXrayCard(primary);
    w.__lastStackCanvas = canvas;
    const permalink = 'https://www.beleaded.com/tools/outbound-stack-spy/?d=' + encodeURIComponent(primary.domain) + (rival ? '&vs=' + encodeURIComponent(rival.domain) : '');

    outEl.innerHTML =
      '<div class="lt-wrap">' +
        renderDomainPanel(primary) +
        (rival ? '<div class="lt-card"><div class="lt-head"><h2>Comparison: ' + LT.esc(rival.domain) + '</h2></div></div>' + renderDomainPanel(rival) : '') +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Share Stack X-Ray or paste into Slack/CRM</h3></div>' +
          '<div class="w2-share-bar" style="border-top:0;margin-top:0;padding-top:0">' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="btn-dl-png">Download Stack X-Ray (1200x630 PNG)</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-img">Copy Image</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-brief">Copy Prospect Brief for Slack</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-link">Copy Permalink</button>' +
          '</div>' +
        '</div>' +
        '<div class="w2-cta-inline">' +
          '<p>Building lifecycle email, SMS or cold outbound on this stack? See our <a href="/ecommerce-email-sms-marketing/">email &amp; SMS marketing</a>, <a href="/mailerlite-agency/">MailerLite agency</a> and <a href="/cold-email-agency/">cold email agency</a> programs.</p>' +
          '<a class="lt-btn-sm lt-btn-primary" href="https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&amp;utm_medium=site&amp;utm_campaign=inline&amp;utm_content=tools-outbound-stack-spy" target="_blank" rel="noopener" data-cta="inline">Book a 30-minute call</a>' +
        '</div>' +
      '</div>';

    d.getElementById('btn-dl-png').addEventListener('click', function(){
      SC.downloadCanvasPng(canvas, 'stack-xray-' + primary.domain + '.png');
    });
    d.getElementById('btn-copy-img').addEventListener('click', function(){
      SC.copyCanvasImage(canvas, this);
    });
    d.getElementById('btn-copy-brief').addEventListener('click', function(){
      LT.copyText(buildProspectBrief(primary), this, 'Brief copied');
    });
    d.getElementById('btn-copy-link').addEventListener('click', function(){
      LT.copyText(permalink, this, 'Link copied');
    });

    liveEl.textContent = 'Stack X-Ray complete for ' + primary.domain + '.';
    SC.fireToolCheck('outbound-stack-spy', { mode: rival ? 'compare' : 'single' });
  }

  async function runCheck(domainRaw, vsRaw, pushQuery){
    errEl.hidden = true;
    const domain = LT.cleanTarget(domainRaw);
    const vs = LT.cleanTarget(vsRaw);
    if (!domain || !LT.isDomain(domain)) {
      errEl.textContent = 'Enter a valid public domain name, like shopify.com.';
      errEl.hidden = false;
      return;
    }
    if (vs && !LT.isDomain(vs)) {
      errEl.textContent = 'Enter a valid comparison domain name, or leave the second field blank.';
      errEl.hidden = false;
      return;
    }
    dInput.value = domain;
    vsInput.value = vs;
    if (pushQuery !== false) {
      LT.updateQuery('d', domain);
      LT.updateQuery('vs', vs || '');
    }
    recent.save(vs ? domain + ' vs ' + vs : domain);
    LT.renderLoading(outEl, vs ? 'Inspecting public DNS and homepage signals for ' + domain + ' and ' + vs + '...' : 'Inspecting public DNS and homepage signals for ' + domain + '...');

    try {
      const url = LT.API_BASE + '/api/stack?domain=' + encodeURIComponent(domain) + (vs ? '&vs=' + encodeURIComponent(vs) : '');
      const data = await LT.fetchJson(url, { timeoutMs: 14000 });
      const primary = normalizeOne(data, domain);
      const rival = vs && data.vs ? normalizeOne(data.vs, vs) : null;
      renderOutput(primary, rival);
    } catch (err) {
      const msg = (err && err.message) ? err.message : 'Could not inspect this domain right now.';
      const friendly = /rate_limited|too many|429/i.test(msg) ? 'Rate limit reached. Wait a minute and try again.' : /busy|503/i.test(msg) ? 'The lookup server is busy right now. Wait a few seconds and try again.' : msg;
      LT.renderError(outEl, friendly);
      liveEl.textContent = 'Check failed: ' + msg;
    }
  }

  const recent = LT.createRecent('bl_recent_stack_spy', recentEl, function(val){
    const parts = val.split(' vs ');
    runCheck(parts[0], parts[1] || '');
  });

  form.addEventListener('submit', function(e){
    e.preventDefault();
    runCheck(dInput.value, vsInput.value);
  });

  d.querySelectorAll('[data-try]').forEach(function(btn){
    btn.addEventListener('click', function(){
      runCheck(btn.getAttribute('data-try'), btn.getAttribute('data-vs') || '');
    });
  });

  const initD = LT.readQuery(['d', 'domain']);
  const initVs = LT.readQuery(['vs', 'compare']);
  if (initD) runCheck(initD, initVs, false);
})(window, document);
