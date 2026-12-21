(function(w,d){
  'use strict';
  const T = w.BeLeadedLiveTools;
  const API_BASE = 'https://tools-api.beleaded.com';
  const form = d.getElementById('lt-form');
  const input = d.getElementById('lt-input');
  const btn = d.getElementById('lt-go');
  const errEl = d.getElementById('lt-err');
  const out = d.getElementById('lt-out');
  const live = d.getElementById('lt-live');
  const recentEl = d.getElementById('lt-recent');

  const recent = T.createRecent('bl_recent_domain_age', recentEl, val => {
    input.value = val;
    run(val);
  });

  function showErr(msg){
    if (!msg) { errEl.hidden = true; errEl.textContent = ''; return; }
    errEl.hidden = false;
    errEl.textContent = msg;
  }

  function readinessClass(val){
    const s = String(val || '').toLowerCase();
    if (s.includes('ready') || s.includes('mature') || s.includes('good') || s.includes('established')) return 'pass';
    if (s.includes('warm') || s.includes('caution') || s.includes('moderate') || s.includes('new')) return 'warn';
    if (s.includes('not') || s.includes('high risk') || s.includes('fresh') || s.includes('too new')) return 'fail';
    return 'neutral';
  }

  function fmtDate(val){
    if (!val) return 'Not available';
    const dt = new Date(val);
    if (isNaN(dt.getTime())) return String(val);
    return dt.toISOString().slice(0, 10);
  }

  function buildSummaryText(data){
    return [
      'Domain Age Check: ' + data.domain,
      'Age: ' + (data.ageYears != null ? data.ageYears + ' years' : '-') + ' (' + (data.ageDays != null ? data.ageDays + ' days' : '-') + ')',
      'Cold Email Readiness: ' + (data.coldEmailReadiness || '-'),
      'Note: ' + (data.readinessNote || '-'),
      'Registrar: ' + (data.registrar || '-'),
      'Created: ' + fmtDate(data.createdDate) + ' | Updated: ' + fmtDate(data.updatedDate) + ' | Expiry: ' + fmtDate(data.expiryDate),
      'Source: ' + (data.source || '-'),
      'Nameservers: ' + ((data.nameservers || []).join(', ') || '-')
    ].join('\n');
  }

  function renderResult(data){
    const ns = Array.isArray(data.nameservers) ? data.nameservers : [];
    const rCls = readinessClass(data.coldEmailReadiness);
    const yearsText = data.ageYears != null ? (Number(data.ageYears).toFixed(1) + ' years') : 'Unknown';
    const daysText = data.ageDays != null ? (Number(data.ageDays).toLocaleString('en-US') + ' days') : '-';

    out.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + rCls + '">' +
          '<div>' +
            '<strong>' + T.esc(data.domain) + ': ' + T.esc(yearsText) + ' (' + T.esc(daysText) + ')</strong>' +
            '<p>' + T.esc(data.readinessNote || 'Domain registration age checked via public registry data.') + '</p>' +
          '</div>' +
          '<div class="lt-actions">' +
            '<span class="lt-badge ' + rCls + '" data-readiness>' + T.esc(data.coldEmailReadiness || 'Checked') + '</span>' +
            '<button type="button" class="lt-btn-sm" id="age-copy-res">Copy result</button>' +
            '<button type="button" class="lt-btn-sm" id="age-copy-lnk">Copy link</button>' +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h2>Registration Details</h2><span class="lt-badge neutral">Source: ' + T.esc(data.source || 'RDAP/WHOIS') + '</span></div>' +
          '<div class="lt-kv-grid">' +
            '<div class="lt-kv"><p class="lt-kv-k">Domain Age</p><p class="lt-kv-v">' + T.esc(yearsText) + ' (' + T.esc(daysText) + ')</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Registrar</p><p class="lt-kv-v">' + T.esc(data.registrar || 'Not disclosed') + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Created Date</p><p class="lt-kv-v">' + T.esc(fmtDate(data.createdDate)) + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Updated Date</p><p class="lt-kv-v">' + T.esc(fmtDate(data.updatedDate)) + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Expiry Date</p><p class="lt-kv-v">' + T.esc(fmtDate(data.expiryDate)) + '</p></div>' +
            '<div class="lt-kv"><p class="lt-kv-k">Lookup Source</p><p class="lt-kv-v">' + T.esc(data.source || 'RDAP') + '</p></div>' +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Nameservers</h3><span class="lt-badge neutral">' + ns.length + ' listed</span></div>' +
          (ns.length
            ? '<ul class="lt-list">' + ns.map(n => '<li class="mono">' + T.esc(n) + '</li>').join('') + '</ul>'
            : '<p class="lt-note" style="margin-top:0">No nameservers were returned by the registry.</p>') +
        '</div>' +
      '</div>';

    d.getElementById('age-copy-res').addEventListener('click', function(){ T.copyText(buildSummaryText(data), this, 'Copied'); });
    d.getElementById('age-copy-lnk').addEventListener('click', function(){ T.copyText(w.location.href, this, 'Link copied'); });
  }

  async function run(raw){
    const domain = T.cleanTarget(raw);
    if (!domain || !T.isDomain(domain)) {
      showErr('Enter a valid domain name, such as yourcompany.com.');
      return;
    }
    showErr('');
    input.value = domain;
    T.updateQuery('domain', domain);
    btn.disabled = true;
    T.renderLoading(out, 'Checking registration dates and cold email readiness for ' + domain + '...');
    if (live) live.textContent = 'Checking domain age for ' + domain + '.';

    try {
      const data = await T.fetchJson(API_BASE + '/api/domain-age?domain=' + encodeURIComponent(domain), { timeoutMs: 20000 });
      recent.save(domain);
      renderResult(data);
      if (live) live.textContent = 'Domain age check complete for ' + domain + '.';
    } catch (err) {
      T.renderError(out, err.message);
      if (live) live.textContent = 'Domain age check failed.';
    } finally {
      btn.disabled = false;
    }
  }

  form.addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  d.querySelectorAll('[data-try]').forEach(el => {
    el.addEventListener('click', () => { input.value = el.getAttribute('data-try'); run(input.value); });
  });

  const initial = T.readQuery(['domain', 'd', 'target']);
  if (initial) { input.value = initial; run(initial); }
})(window, document);
