(function(w, d){
  'use strict';
  const LT = w.BeLeadedLiveTools;
  const SC = w.BeLeadedShareCard;
  const form = d.getElementById('dm-form');
  const dInput = d.getElementById('dm-domain');
  const errEl = d.getElementById('dm-err');
  const outEl = d.getElementById('dm-out');
  const liveEl = d.getElementById('dm-live');
  const recentEl = d.getElementById('dm-recent');

  const TAG_META = [
    { key: 'v', label: 'Version (v)', desc: 'Must be DMARC1 as the first tag.' },
    { key: 'p', label: 'Domain policy (p)', desc: 'Action for failing mail: none (monitor), quarantine (spam) or reject (block).' },
    { key: 'sp', label: 'Subdomain policy (sp)', desc: 'Optional policy override for subdomains. Defaults to p when omitted.' },
    { key: 'pct', label: 'Percentage (pct)', desc: 'Percentage of failing messages subject to the policy. Defaults to 100.' },
    { key: 'rua', label: 'Aggregate reports (rua)', desc: 'Destination URI(s) for daily XML aggregate DMARC reports.' },
    { key: 'ruf', label: 'Forensic reports (ruf)', desc: 'Destination URI(s) for per-message failure reports.' },
    { key: 'adkim', label: 'DKIM alignment (adkim)', desc: 'r = relaxed (organizational domain match, default), s = strict (exact match).' },
    { key: 'aspf', label: 'SPF alignment (aspf)', desc: 'r = relaxed (organizational domain match, default), s = strict (exact match).' },
    { key: 'fo', label: 'Failure options (fo)', desc: 'Controls when forensic failure reports are generated (0, 1, d or s).' },
    { key: 'ri', label: 'Report interval (ri)', desc: 'Seconds between aggregate reports. Defaults to 86400 (24 hours).' },
    { key: 'rf', label: 'Report format (rf)', desc: 'Format for failure reports. Defaults to afrf.' }
  ];

  const FLAG_LABELS = {
    missing: 'Missing DMARC record',
    multipleRecords: 'Multiple DMARC records found',
    syntaxErrors: 'Syntax errors detected',
    monitoringOnly: 'Monitoring only (p=none)',
    externalRuaUnauthorized: 'External rua domain unauthorized',
    partialPct: 'Partial enforcement (pct < 100)'
  };

  function policyBadge(found, policy){
    if (!found) return { cls: 'fail', label: 'MISSING' };
    const p = String(policy || '').toLowerCase();
    if (p === 'reject') return { cls: 'pass', label: 'p=reject' };
    if (p === 'quarantine') return { cls: 'warn', label: 'p=quarantine' };
    if (p === 'none') return { cls: 'warn', label: 'p=none (monitor)' };
    return { cls: 'fail', label: p || 'INVALID' };
  }

  function formatAlignment(val){
    if (val === 's') return 'Strict (s)';
    if (val === 'r') return 'Relaxed (r)';
    return 'Relaxed (default)';
  }

  function buildSlackSummary(data, permalink){
    const tags = data.tags || {};
    const score = Number(data.score) || 0;
    const lines = [
      'DMARC Lookup: ' + data.domain,
      'Queried: ' + (data.queriedName || ('_dmarc.' + data.domain)),
      'Status: ' + (data.found ? ('Found (' + (tags.p ? 'p=' + tags.p : 'no policy') + ') · Score ' + score + '/100') : 'No DMARC record found'),
      'Alignment: DKIM ' + formatAlignment(tags.adkim) + ' | SPF ' + formatAlignment(tags.aspf),
      'Reporting (rua): ' + (tags.rua || 'Not configured')
    ];
    if (data.found && data.record) lines.push('Record: ' + data.record);
    const recs = Array.isArray(data.recommendations) ? data.recommendations : [];
    if (recs.length) lines.push('Next step: ' + recs[0]);
    lines.push('Result link: ' + permalink);
    return lines.join('\n');
  }

  function renderOutput(data){
    const tags = data.tags || {};
    const flags = data.flags || {};
    const score = Number(data.score) || 0;
    const recordCount = Number(data.recordCount) || 0;
    const pb = policyBadge(!!data.found, tags.p);
    const scoreCls = !data.found ? 'fail' : score >= 85 ? 'pass' : score >= 60 ? 'warn' : 'fail';
    const permalink = 'https://www.beleaded.com/tools/dmarc-lookup/?d=' + encodeURIComponent(data.domain);
    const canvas = SC.renderDmarcCard(data);
    w.__lastDmarcCanvas = canvas;

    const activeFlags = Object.keys(FLAG_LABELS).filter(function(k){ return !!flags[k]; });
    const flagHtml = activeFlags.length
      ? '<div class="w2-flag-row">' + activeFlags.map(function(k){ return '<span class="lt-badge fail">' + LT.esc(FLAG_LABELS[k]) + '</span>'; }).join('') + '</div>'
      : '<div class="w2-flag-row"><span class="lt-badge pass">No critical DMARC flags</span></div>';

    const fallbackHtml = data.organizationalDomainFallback
      ? '<div class="lt-banner warn" style="margin-top:12px"><div><strong>Organizational domain fallback</strong><p>No record existed at the queried subdomain, so DMARC fell back to the organizational domain record.</p></div></div>'
      : '';

    const syntaxErrors = Array.isArray(data.syntaxErrors) ? data.syntaxErrors : [];
    const syntaxHtml = syntaxErrors.length
      ? '<div class="lt-card"><div class="lt-head"><h3>Syntax errors</h3><span class="lt-badge fail">' + syntaxErrors.length + ' issue' + (syntaxErrors.length === 1 ? '' : 's') + '</span></div>' +
        '<ul class="lt-list">' + syntaxErrors.map(function(e){ return '<li>' + LT.esc(typeof e === 'string' ? e : JSON.stringify(e)) + '</li>'; }).join('') + '</ul></div>'
      : '';

    const extChecks = Array.isArray(data.externalReportChecks) ? data.externalReportChecks : [];
    const extHtml = extChecks.length
      ? '<div class="lt-card"><div class="lt-head"><h3>External reporting authorization</h3><span class="lt-badge neutral">' + extChecks.length + ' checked</span></div>' +
        '<ul class="lt-list">' + extChecks.map(function(c){
          const ok = !!(c && c.authorized);
          const lbl = (c && (c.reportDomain || c.uri || c.target)) ? String(c.reportDomain || c.uri || c.target) : JSON.stringify(c);
          return '<li><strong>' + LT.esc(lbl) + '</strong> <span class="lt-badge ' + (ok ? 'pass' : 'fail') + '">' + (ok ? 'Authorized' : 'Unauthorized') + '</span></li>';
        }).join('') + '</ul></div>'
      : '';

    const tagRows = TAG_META.map(function(t){
      const rawVal = tags[t.key];
      const shown = (rawVal === null || rawVal === undefined || rawVal === '') ? 'Not set (default)' : String(rawVal);
      return '<tr>' +
        '<td class="mono"><strong>' + LT.esc(t.key) + '</strong></td>' +
        '<td class="mono">' + LT.esc(shown) + '</td>' +
        '<td>' + LT.esc(t.desc) + '</td>' +
      '</tr>';
    }).join('');

    const recs = Array.isArray(data.recommendations) ? data.recommendations : [];
    const recHtml = recs.length
      ? '<ul class="lt-list">' + recs.map(function(r){ return '<li>' + LT.esc(r) + '</li>'; }).join('') + '</ul>'
      : '<p class="lt-note">No DMARC recommendations reported.</p>';

    const bannerTitle = !data.found
      ? 'No DMARC record found at ' + (data.queriedName || ('_dmarc.' + data.domain))
      : 'DMARC record found (' + (tags.p ? 'p=' + tags.p : 'policy unset') + ')';
    const bannerSub = !data.found
      ? 'Publish a v=DMARC1 TXT record at _dmarc.' + data.domain + ' to protect your domain from spoofing and satisfy bulk-sender rules.'
      : 'Queried ' + (data.queriedName || ('_dmarc.' + data.domain)) + ' · ' + recordCount + ' record' + (recordCount === 1 ? '' : 's') + ' returned · Verdict: ' + String(data.verdict || 'checked').replace(/_/g, ' ');

    outEl.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + scoreCls + '">' +
          '<div><strong>' + LT.esc(bannerTitle) + '</strong><p>' + LT.esc(bannerSub) + '</p></div>' +
          '<span class="lt-badge ' + pb.cls + '">' + LT.esc(pb.label) + '</span>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-stats">' +
            '<div class="lt-stat is-' + scoreCls + '"><p class="lt-stat-lbl">DMARC score</p><p class="lt-stat-val">' + score + '/100</p></div>' +
            '<div class="lt-stat"><p class="lt-stat-lbl">Policy (p)</p><p class="lt-stat-val" style="font-size:1.15rem">' + LT.esc(data.found ? (tags.p || 'Unset') : 'Missing') + '</p></div>' +
            '<div class="lt-stat"><p class="lt-stat-lbl">Subdomain (sp)</p><p class="lt-stat-val" style="font-size:1.15rem">' + LT.esc(tags.sp || (tags.p ? tags.p + ' (inherited)' : 'Default')) + '</p></div>' +
            '<div class="lt-stat"><p class="lt-stat-lbl">Enforced (pct)</p><p class="lt-stat-val" style="font-size:1.15rem">' + LT.esc(data.found ? ((tags.pct != null ? tags.pct : 100) + '%') : 'N/A') + '</p></div>' +
          '</div>' +
          flagHtml +
          fallbackHtml +
          '<div style="margin-top:14px">' +
            '<div class="lt-head" style="margin-bottom:6px"><h3>Published TXT record</h3>' +
              (data.found && data.record ? '<button type="button" class="lt-btn-sm" id="dm-copy-rec">Copy record</button>' : '') +
            '</div>' +
            '<code class="lt-code">' + LT.esc(data.found && data.record ? data.record : 'No DMARC TXT record published at ' + (data.queriedName || ('_dmarc.' + data.domain))) + '</code>' +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Alignment and reporting</h3></div>' +
          '<div class="lt-kv-grid">' +
            '<div class="lt-kv"><p class="lt-kv-k">DKIM alignment (adkim)</p><p class="lt-kv-v">' + LT.esc(formatAlignment(tags.adkim)) + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">SPF alignment (aspf)</p><p class="lt-kv-v">' + LT.esc(formatAlignment(tags.aspf)) + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Aggregate reports (rua)</p><p class="lt-kv-v">' + LT.esc(tags.rua || 'Not configured') + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Forensic reports (ruf)</p><p class="lt-kv-v">' + LT.esc(tags.ruf || 'Not configured') + '</p></div>' +
          '</div>' +
        '</div>' +
        syntaxHtml +
        extHtml +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Tag-by-tag breakdown</h3><span class="lt-badge neutral">11 DMARC tags</span></div>' +
          '<div class="lt-table-wrap"><table class="lt-table"><thead><tr><th>Tag</th><th>Value</th><th>Meaning</th></tr></thead><tbody>' + tagRows + '</tbody></table></div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Recommendations</h3></div>' +
          recHtml +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Share or save this DMARC check</h3></div>' +
          '<div class="w2-share-bar" style="border-top:0;margin-top:0;padding-top:0">' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="dm-dl">Download DMARC Card (PNG)</button>' +
            '<button type="button" class="lt-btn-sm" id="dm-copy-img">Copy Image</button>' +
            '<button type="button" class="lt-btn-sm" id="dm-copy-slack">Copy for Slack</button>' +
            '<button type="button" class="lt-btn-sm" id="dm-copy-link">Copy Share Link</button>' +
          '</div>' +
          '<div class="w2-cta-inline" style="margin-top:14px">' +
            '<p>Need help moving from p=none to p=reject without breaking outbound or newsletters? See our <a href="/cold-email-deliverability/">cold email deliverability service</a> or generate a clean record in our <a href="/tools/dmarc-spf-dkim-generator/">DMARC generator</a>.</p>' +
            '<a class="lt-btn-sm lt-btn-primary" href="https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=site&utm_campaign=inline&utm_content=tools-dmarc-lookup" target="_blank" rel="noopener">Book a 30-minute call</a>' +
          '</div>' +
        '</div>' +
      '</div>';

    const copyRecBtn = d.getElementById('dm-copy-rec');
    if (copyRecBtn && data.record) {
      copyRecBtn.addEventListener('click', function(){ LT.copyText(data.record, copyRecBtn, 'Record copied'); });
    }
    d.getElementById('dm-dl').addEventListener('click', function(){
      SC.downloadCanvasPng(canvas, 'dmarc-' + data.domain.replace(/[^a-z0-9.-]/gi, '-') + '.png');
    });
    d.getElementById('dm-copy-img').addEventListener('click', function(e){
      SC.copyCanvasImage(canvas, e.currentTarget);
    });
    d.getElementById('dm-copy-slack').addEventListener('click', function(e){
      LT.copyText(buildSlackSummary(data, permalink), e.currentTarget, 'Copied for Slack');
    });
    d.getElementById('dm-copy-link').addEventListener('click', function(e){
      LT.copyText(permalink, e.currentTarget, 'Link copied');
    });

    liveEl.textContent = 'DMARC lookup complete for ' + data.domain + '. Score ' + score + ' out of 100.';
    SC.fireToolCheck('dmarc-lookup', { found: !!data.found, score: score });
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
    LT.renderLoading(outEl, 'Querying _dmarc.' + domain + ' in live DNS...');

    try {
      const url = LT.API_BASE + '/api/dmarc?domain=' + encodeURIComponent(domain);
      const data = await LT.fetchJson(url, { timeoutMs: 12000 });
      renderOutput(data);
    } catch (err) {
      const msg = (err && err.message) ? err.message : 'Could not complete the DMARC lookup.';
      const friendly = /rate_limited|too many|429/i.test(msg)
        ? 'Rate limit reached. Wait a minute and try again.'
        : /busy|503/i.test(msg)
          ? 'The lookup server is busy right now. Wait a few seconds and try again.'
          : msg;
      LT.renderError(outEl, friendly);
      liveEl.textContent = 'Check failed: ' + friendly;
    }
  }

  const recent = LT.createRecent('bl_recent_dmarc_lookup', recentEl, function(val){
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
