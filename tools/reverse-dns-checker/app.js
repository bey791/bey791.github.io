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

  const recent = T.createRecent('bl_recent_rdns', recentEl, val => {
    input.value = val;
    run(val);
  });

  function showErr(msg){
    if (!msg) { errEl.hidden = true; errEl.textContent = ''; return; }
    errEl.hidden = false;
    errEl.textContent = msg;
  }

  function buildSummaryText(data){
    return [
      'Reverse DNS / FCrDNS Check: ' + data.target,
      'Resolved IP: ' + (data.ip || 'None'),
      'FCrDNS Valid: ' + (data.fcrdnsValid ? 'Yes' : 'No'),
      'PTR Records: ' + ((data.ptrRecords || []).join(', ') || 'None'),
      'Forward IPs: ' + ((data.forwardIps || []).join(', ') || 'None'),
      'Assessment: ' + (data.assessment || '')
    ].join('\n');
  }

  function renderResult(data){
    const ptrs = Array.isArray(data.ptrRecords) ? data.ptrRecords : [];
    const fwds = Array.isArray(data.forwardIps) ? data.forwardIps : [];
    const valid = Boolean(data.fcrdnsValid);

    out.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + (valid ? 'pass' : 'fail') + '">' +
          '<div>' +
            '<strong>' + (valid ? 'FCrDNS Valid (Forward-Confirmed Reverse DNS)' : 'FCrDNS Invalid or Missing PTR') + '</strong>' +
            '<p>' + T.esc(data.assessment || (valid ? 'PTR hostname resolves back to the checked IP.' : 'Reverse DNS and forward DNS do not match.')) + '</p>' +
          '</div>' +
          '<div class="lt-actions">' +
            '<button type="button" class="lt-btn-sm" id="rdns-copy-res">Copy result</button>' +
            '<button type="button" class="lt-btn-sm" id="rdns-copy-lnk">Copy link</button>' +
          '</div>' +
        '</div>' +
        '<div class="lt-kv-grid">' +
          '<div class="lt-kv"><p class="lt-kv-k">Target</p><p class="lt-kv-v">' + T.esc(data.target || '-') + '</p></div>' +
          '<div class="lt-kv"><p class="lt-kv-k">Resolved IP</p><p class="lt-kv-v" data-ip>' + T.esc(data.ip || 'Not resolved') + '</p></div>' +
          '<div class="lt-kv"><p class="lt-kv-k">FCrDNS Status</p><p class="lt-kv-v"><span class="lt-badge ' + (valid ? 'pass' : 'fail') + '">' + (valid ? 'Valid' : 'Invalid') + '</span></p></div>' +
        '</div>' +
        '<div class="lt-grid-2">' +
          '<div class="lt-card">' +
            '<div class="lt-head"><h3>PTR Records (Reverse DNS)</h3><span class="lt-badge neutral">' + ptrs.length + ' found</span></div>' +
            (ptrs.length
              ? '<ul class="lt-list">' + ptrs.map(p => '<li class="mono">' + T.esc(p) + '</li>').join('') + '</ul>'
              : '<p class="lt-note" style="margin-top:0">No PTR records were returned for this IP address.</p>') +
          '</div>' +
          '<div class="lt-card">' +
            '<div class="lt-head"><h3>Forward-Confirmed IPs</h3><span class="lt-badge neutral">' + fwds.length + ' found</span></div>' +
            (fwds.length
              ? '<ul class="lt-list">' + fwds.map(ip => '<li class="mono">' + T.esc(ip) + '</li>').join('') + '</ul>'
              : '<p class="lt-note" style="margin-top:0">No forward A or AAAA records resolved from the PTR hostnames.</p>') +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Deliverability Assessment</h3></div>' +
          '<p style="margin:0;font-size:15px;line-height:1.6;color:var(--ink-2)">' + T.esc(data.assessment || 'No additional notes returned.') + '</p>' +
        '</div>' +
      '</div>';

    d.getElementById('rdns-copy-res').addEventListener('click', function(){ T.copyText(buildSummaryText(data), this, 'Copied'); });
    d.getElementById('rdns-copy-lnk').addEventListener('click', function(){ T.copyText(w.location.href, this, 'Link copied'); });
  }

  async function run(raw){
    const target = T.cleanTarget(raw);
    if (!target || (!T.isDomain(target) && !T.isIPv4(target))) {
      showErr('Enter a valid IPv4 address (such as 8.8.8.8) or domain name.');
      return;
    }
    showErr('');
    input.value = target;
    T.updateQuery('target', target);
    btn.disabled = true;
    T.renderLoading(out, 'Checking reverse DNS and FCrDNS for ' + target + '...');
    if (live) live.textContent = 'Checking reverse DNS for ' + target + '.';

    try {
      const data = await T.fetchJson(API_BASE + '/api/rdns?target=' + encodeURIComponent(target), { timeoutMs: 20000 });
      recent.save(target);
      renderResult(data);
      if (live) live.textContent = 'Reverse DNS check complete for ' + target + '.';
    } catch (err) {
      T.renderError(out, err.message);
      if (live) live.textContent = 'Reverse DNS check failed.';
    } finally {
      btn.disabled = false;
    }
  }

  form.addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  d.querySelectorAll('[data-try]').forEach(el => {
    el.addEventListener('click', () => { input.value = el.getAttribute('data-try'); run(input.value); });
  });

  const initial = T.readQuery(['target', 'd', 'domain']);
  if (initial) { input.value = initial; run(initial); }
})(window, document);
