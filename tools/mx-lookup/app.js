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

  const recent = T.createRecent('bl_recent_mx', recentEl, val => {
    input.value = val;
    run(val);
  });

  function showErr(msg){
    if (!msg) { errEl.hidden = true; errEl.textContent = ''; return; }
    errEl.hidden = false;
    errEl.textContent = msg;
  }

  function buildSummaryText(data){
    const recs = (data.records || []).map(r => r.priority + ' ' + r.exchange + (r.ips && r.ips.length ? ' [' + r.ips.join(', ') + ']' : '')).join('\n');
    return [
      'MX Lookup: ' + data.domain,
      'Provider: ' + (data.provider || 'Unknown'),
      'MX Records:\n' + (recs || 'None'),
      'SPF: ' + (data.spf && data.spf.present ? data.spf.record : 'Missing'),
      'DMARC: ' + (data.dmarc && data.dmarc.present ? (data.dmarc.record + ' (policy: ' + (data.dmarc.policy || 'none') + ')') : 'Missing')
    ].join('\n');
  }

  function renderResult(data){
    const records = Array.isArray(data.records) ? data.records : [];
    const spf = data.spf || { present: false, record: '' };
    const dmarc = data.dmarc || { present: false, record: '', policy: '' };
    const dmarcPolicy = String(dmarc.policy || '').toLowerCase();
    const policyClass = dmarcPolicy === 'reject' || dmarcPolicy === 'quarantine' ? 'pass' : (dmarc.present ? 'warn' : 'fail');

    out.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + (records.length ? 'pass' : 'fail') + '">' +
          '<div>' +
            '<strong>' + T.esc(data.domain) + ' &middot; ' + T.esc(data.provider || 'Custom / Unknown Provider') + '</strong>' +
            '<p>' + (records.length ? (records.length + ' MX record' + (records.length === 1 ? '' : 's') + ' found.') : 'No MX records were found for this domain.') + '</p>' +
          '</div>' +
          '<div class="lt-actions">' +
            '<button type="button" class="lt-btn-sm" id="mx-copy-res">Copy result</button>' +
            '<button type="button" class="lt-btn-sm" id="mx-copy-lnk">Copy link</button>' +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head">' +
            '<h2>MX Records</h2>' +
            '<span class="lt-badge neutral" data-provider>' + T.esc(data.provider || 'Unknown Provider') + '</span>' +
          '</div>' +
          '<div class="lt-table-wrap">' +
            '<table class="lt-table">' +
              '<thead><tr><th>Priority</th><th>Mail Exchange</th><th>Resolved IPs</th></tr></thead>' +
              '<tbody>' +
                (records.length ? records.map(r =>
                  '<tr>' +
                    '<td class="mono"><strong>' + T.esc(r.priority) + '</strong></td>' +
                    '<td class="mono">' + T.esc(r.exchange || '-') + '</td>' +
                    '<td class="mono">' + T.esc(Array.isArray(r.ips) && r.ips.length ? r.ips.join(', ') : '-') + '</td>' +
                  '</tr>'
                ).join('') : '<tr><td colspan="3">No MX records published.</td></tr>') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
        '<div class="lt-grid-2">' +
          '<div class="lt-card">' +
            '<div class="lt-head">' +
              '<h3>SPF Record</h3>' +
              '<span class="lt-badge ' + (spf.present ? 'pass' : 'fail') + '">' + (spf.present ? 'Present' : 'Missing') + '</span>' +
            '</div>' +
            (spf.present
              ? '<code class="lt-code">' + T.esc(spf.record) + '</code>'
              : '<p class="lt-note" style="margin-top:0">No SPF TXT record found on ' + T.esc(data.domain) + '. Publish a v=spf1 record before sending outbound mail.</p>') +
          '</div>' +
          '<div class="lt-card">' +
            '<div class="lt-head">' +
              '<h3>DMARC Record</h3>' +
              '<div class="lt-actions">' +
                '<span class="lt-badge ' + (dmarc.present ? 'pass' : 'fail') + '">' + (dmarc.present ? 'Present' : 'Missing') + '</span>' +
                (dmarc.present ? '<span class="lt-badge ' + policyClass + '">p=' + T.esc(dmarc.policy || 'none') + '</span>' : '') +
              '</div>' +
            '</div>' +
            (dmarc.present
              ? '<code class="lt-code">' + T.esc(dmarc.record) + '</code>'
              : '<p class="lt-note" style="margin-top:0">No DMARC TXT record found at _dmarc.' + T.esc(data.domain) + '. Add a DMARC record to align and monitor mail.</p>') +
          '</div>' +
        '</div>' +
      '</div>';

    d.getElementById('mx-copy-res').addEventListener('click', function(){ T.copyText(buildSummaryText(data), this, 'Copied'); });
    d.getElementById('mx-copy-lnk').addEventListener('click', function(){ T.copyText(w.location.href, this, 'Link copied'); });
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
    T.renderLoading(out, 'Looking up MX, SPF and DMARC records for ' + domain + '...');
    if (live) live.textContent = 'Looking up MX records for ' + domain + '.';

    try {
      const data = await T.fetchJson(API_BASE + '/api/mx?domain=' + encodeURIComponent(domain), { timeoutMs: 20000 });
      recent.save(domain);
      renderResult(data);
      if (live) live.textContent = 'MX lookup complete for ' + domain + '.';
    } catch (err) {
      T.renderError(out, err.message);
      if (live) live.textContent = 'MX lookup failed.';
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
