(function(w, d){
  'use strict';
  const LT = w.BeLeadedLiveTools;
  const SC = w.BeLeadedShareCard;
  const form = d.getElementById('sp-form');
  const dInput = d.getElementById('sp-domain');
  const errEl = d.getElementById('sp-err');
  const outEl = d.getElementById('sp-out');
  const liveEl = d.getElementById('sp-live');
  const recentEl = d.getElementById('sp-recent');

  const FLAG_LABELS = {
    missing: 'Missing SPF record',
    nxdomain: 'Domain not found (NXDOMAIN)',
    multipleRecords: 'Multiple SPF records (PermError)',
    permerror: 'SPF PermError',
    tooManyLookups: 'Exceeds 10 DNS lookup limit',
    plusAll: 'Dangerous +all (allows any sender)',
    questionAll: 'Neutral ?all policy',
    neutralAll: 'Neutral all qualifier',
    missingAll: 'Missing terminal all mechanism',
    ptrUsed: 'Deprecated ptr mechanism used',
    deprecatedSyntax: 'Deprecated SPF syntax',
    invalidSyntax: 'Invalid SPF syntax',
    lookupCapped: 'Lookup traversal capped'
  };

  function qualifierLabel(q){
    if (q === '-') return 'Fail (-)';
    if (q === '~') return 'SoftFail (~)';
    if (q === '?') return 'Neutral (?)';
    return 'Pass (+)';
  }

  function renderMechanismNode(m, depth){
    const cost = Number(m && m.lookupCost) || 0;
    const isErr = !!(m && (!m.valid || m.error));
    const badgeCls = isErr ? 'warn' : cost > 0 ? 'neutral' : 'pass';
    const costText = cost > 0 ? '+' + cost + ' DNS lookup' : '0 lookups';
    const parts = [];
    if (m && m.name) parts.push('type: ' + m.name);
    if (m && m.qualifier) parts.push(qualifierLabel(m.qualifier));
    if (m && m.error) parts.push('note: ' + String(m.error).replace(/_/g, ' '));
    if (m && Array.isArray(m.resolved) && m.resolved.length) parts.push('resolved: ' + m.resolved.slice(0, 4).join(', '));

    const recLine = (m && m.record)
      ? '<div class="w2-tree-meta" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace">' + LT.esc(m.record) + '</div>'
      : '';

    const children = (m && Array.isArray(m.children) && m.children.length && depth < 6)
      ? '<div class="w2-tree-children">' + m.children.map(function(ch){ return renderMechanismNode(ch, depth + 1); }).join('') + '</div>'
      : '';

    return '<div class="w2-tree-node">' +
      '<div class="w2-tree-row">' +
        '<span class="w2-tree-raw">' + LT.esc((m && m.raw) || '') + '</span>' +
        '<span class="lt-badge ' + badgeCls + '">' + LT.esc(costText) + '</span>' +
      '</div>' +
      (parts.length ? '<div class="w2-tree-meta">' + LT.esc(parts.join(' · ')) + '</div>' : '') +
      recLine +
      children +
    '</div>';
  }

  function buildSlackSummary(data, permalink){
    const count = Number(data.lookupCount) || 0;
    const limit = Number(data.lookupLimit) || 10;
    const voids = Number(data.voidLookups) || 0;
    const lines = [
      'SPF Lookup: ' + data.domain,
      'Status: ' + (data.found ? (String(data.verdict || 'checked').replace(/_/g, ' ') + ' · ' + count + '/' + limit + ' DNS lookups (' + voids + ' void)') : 'No SPF record found')
    ];
    if (data.found && data.record) lines.push('Record: ' + data.record);
    const recs = Array.isArray(data.recommendations) ? data.recommendations : [];
    if (recs.length) lines.push('Assessment: ' + recs[0]);
    lines.push('Result link: ' + permalink);
    return lines.join('\n');
  }

  function renderOutput(data){
    const count = Number(data.lookupCount) || 0;
    const limit = Number(data.lookupLimit) || 10;
    const voids = Number(data.voidLookups) || 0;
    const recordCount = Number(data.recordCount) || 0;
    const flags = data.flags || {};
    const mechs = Array.isArray(data.mechanisms) ? data.mechanisms : [];
    const recs = Array.isArray(data.recommendations) ? data.recommendations : [];
    const permalink = 'https://www.beleaded.com/tools/spf-lookup/?d=' + encodeURIComponent(data.domain);

    const statusCls = (!data.found || flags.tooManyLookups || flags.permerror || flags.plusAll || flags.multipleRecords || flags.invalidSyntax)
      ? 'fail'
      : (count >= 8 || voids > 2 || flags.questionAll || flags.neutralAll || flags.missingAll || flags.ptrUsed)
        ? 'warn'
        : 'pass';

    const pct = Math.min(100, Math.round((count / Math.max(1, limit)) * 100));
    const verdictLabel = String(data.verdict || (data.found ? 'checked' : 'missing')).replace(/_/g, ' ');
    const canvas = SC.renderSpfCard(data);
    w.__lastSpfCanvas = canvas;

    const activeFlags = Object.keys(FLAG_LABELS).filter(function(k){ return !!flags[k]; });
    const flagHtml = activeFlags.length
      ? '<div class="w2-flag-row">' + activeFlags.map(function(k){ return '<span class="lt-badge fail">' + LT.esc(FLAG_LABELS[k]) + '</span>'; }).join('') + '</div>'
      : '<div class="w2-flag-row"><span class="lt-badge pass">Within RFC 7208 limits</span></div>';

    const allMech = mechs.find(function(m){ return m && m.name === 'all'; });
    const allDisplay = allMech ? String(allMech.raw || '~all') : (data.found ? 'Missing' : 'N/A');

    const treeHtml = mechs.length
      ? '<div class="w2-tree">' + mechs.map(function(m){ return renderMechanismNode(m, 0); }).join('') + '</div>'
      : '<p class="lt-note">No SPF mechanisms to expand.</p>';

    const recHtml = recs.length
      ? '<ul class="lt-list">' + recs.map(function(r){ return '<li>' + LT.esc(r) + '</li>'; }).join('') + '</ul>'
      : '<p class="lt-note">No SPF issues reported.</p>';

    const bannerTitle = !data.found
      ? 'No SPF record found for ' + data.domain
      : count > limit
        ? 'SPF exceeds the ' + limit + '-lookup RFC 7208 limit (' + count + '/' + limit + ')'
        : 'SPF record found (' + count + '/' + limit + ' DNS lookups used)';
    const bannerSub = !data.found
      ? 'Publish a single v=spf1 TXT record listing your authorized sending services and ending with ~all or -all.'
      : 'DNS status: ' + String(data.dnsStatus || 'ok') + ' · ' + recordCount + ' record' + (recordCount === 1 ? '' : 's') + ' · ' + voids + ' void lookup' + (voids === 1 ? '' : 's') + (data.truncated ? ' · tree truncated' : '');

    outEl.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + statusCls + '">' +
          '<div><strong>' + LT.esc(bannerTitle) + '</strong><p>' + LT.esc(bannerSub) + '</p></div>' +
          '<span class="lt-badge ' + statusCls + '">' + LT.esc(verdictLabel.toUpperCase()) + '</span>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-stats">' +
            '<div class="lt-stat is-' + statusCls + '"><p class="lt-stat-lbl">DNS lookups</p><p class="lt-stat-val">' + count + '/' + limit + '</p></div>' +
            '<div class="lt-stat' + (voids > 2 ? ' is-warn' : '') + '"><p class="lt-stat-lbl">Void lookups</p><p class="lt-stat-val">' + voids + '</p></div>' +
            '<div class="lt-stat"><p class="lt-stat-lbl">Terminal all</p><p class="lt-stat-val" style="font-size:1.25rem">' + LT.esc(allDisplay) + '</p></div>' +
            '<div class="lt-stat"><p class="lt-stat-lbl">SPF records</p><p class="lt-stat-val">' + recordCount + '</p></div>' +
          '</div>' +
          '<div style="margin-top:14px">' +
            '<div class="w2-sig-head"><strong>RFC 7208 DNS lookup budget</strong><span>' + count + ' of ' + limit + ' used</span></div>' +
            '<div class="w2-bar-track"><div class="w2-bar-fill ' + statusCls + '" style="width:' + pct + '%"></div></div>' +
          '</div>' +
          flagHtml +
          '<div style="margin-top:14px">' +
            '<div class="lt-head" style="margin-bottom:6px"><h3>Published SPF TXT record</h3>' +
              (data.found && data.record ? '<button type="button" class="lt-btn-sm" id="sp-copy-rec">Copy record</button>' : '') +
            '</div>' +
            '<code class="lt-code">' + LT.esc(data.found && data.record ? data.record : 'No v=spf1 TXT record published for ' + data.domain) + '</code>' +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Parsed mechanisms and recursive include tree</h3><span class="lt-badge neutral">' + mechs.length + ' top-level</span></div>' +
          treeHtml +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Recommendations</h3></div>' +
          recHtml +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Share or save this SPF check</h3></div>' +
          '<div class="w2-share-bar" style="border-top:0;margin-top:0;padding-top:0">' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="sp-dl">Download SPF Card (PNG)</button>' +
            '<button type="button" class="lt-btn-sm" id="sp-copy-img">Copy Image</button>' +
            '<button type="button" class="lt-btn-sm" id="sp-copy-slack">Copy for Slack</button>' +
            '<button type="button" class="lt-btn-sm" id="sp-copy-link">Copy Share Link</button>' +
          '</div>' +
          '<div class="w2-cta-inline" style="margin-top:14px">' +
            '<p>Over 10 DNS lookups or fighting SPF PermErrors across sending tools? See our <a href="/cold-email-deliverability/">cold email deliverability service</a> or rebuild a clean record with our <a href="/tools/dmarc-spf-dkim-generator/">SPF generator</a>.</p>' +
            '<a class="lt-btn-sm lt-btn-primary" href="https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-spf-lookup" target="_blank" rel="noopener">Book a 30-minute call</a>' +
          '</div>' +
        '</div>' +
      '</div>';

    const copyRecBtn = d.getElementById('sp-copy-rec');
    if (copyRecBtn && data.record) {
      copyRecBtn.addEventListener('click', function(){ LT.copyText(data.record, copyRecBtn, 'Record copied'); });
    }
    d.getElementById('sp-dl').addEventListener('click', function(){
      SC.downloadCanvasPng(canvas, 'spf-' + data.domain.replace(/[^a-z0-9.-]/gi, '-') + '.png');
    });
    d.getElementById('sp-copy-img').addEventListener('click', function(e){
      SC.copyCanvasImage(canvas, e.currentTarget);
    });
    d.getElementById('sp-copy-slack').addEventListener('click', function(e){
      LT.copyText(buildSlackSummary(data, permalink), e.currentTarget, 'Copied for Slack');
    });
    d.getElementById('sp-copy-link').addEventListener('click', function(e){
      LT.copyText(permalink, e.currentTarget, 'Link copied');
    });

    liveEl.textContent = 'SPF lookup complete for ' + data.domain + '. ' + count + ' of ' + limit + ' DNS lookups used.';
    SC.fireToolCheck('spf-lookup', { found: !!data.found, lookups: count });
  }

  async function runCheck(rawDomain, pushQuery){
    errEl.hidden = true;
    errEl.textContent = '';
    const domain = LT.cleanTarget(rawDomain);
    if (!domain || !LT.isDomain(domain)) {
      errEl.textContent = 'Enter a valid domain name such as beleaded.com.';
      errEl.hidden = false;
      return;
    }
    dInput.value = domain;
    if (pushQuery !== false) LT.updateQuery('d', domain);
    recent.save(domain);
    LT.renderLoading(outEl, 'Resolving SPF record and recursive includes for ' + domain + '...');

    try {
      const url = LT.API_BASE + '/api/spf?domain=' + encodeURIComponent(domain);
      const data = await LT.fetchJson(url, { timeoutMs: 12000 });
      renderOutput(data);
    } catch (err) {
      const msg = (err && err.message) ? err.message : 'Could not complete the SPF lookup.';
      const friendly = /rate_limited|too many|429/i.test(msg)
        ? 'Rate limit reached. Wait a minute and try again.'
        : /busy|503/i.test(msg)
          ? 'The lookup server is busy right now. Wait a few seconds and try again.'
          : msg;
      LT.renderError(outEl, friendly);
      liveEl.textContent = 'Check failed: ' + friendly;
    }
  }

  const recent = LT.createRecent('bl_recent_spf_lookup', recentEl, function(val){
    runCheck(val);
  });

  form.addEventListener('submit', function(e){
    e.preventDefault();
    runCheck(dInput.value);
  });

  d.querySelectorAll('[data-try]').forEach(function(btn){
    btn.addEventListener('click', function(){
      runCheck(btn.getAttribute('data-try'));
    });
  });

  const initD = LT.readQuery(['d', 'domain']);
  if (initD) runCheck(initD, false);
})(window, document);
