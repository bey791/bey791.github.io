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

  let state = { data: null, status: 'all', category: 'all', query: '', sortKey: 'status', sortDir: 'asc' };

  const recent = T.createRecent('bl_recent_blacklist', recentEl, val => {
    input.value = val;
    run(val);
  });

  function showErr(msg){
    if (!msg) { errEl.hidden = true; errEl.textContent = ''; return; }
    errEl.hidden = false;
    errEl.textContent = msg;
  }

  function statusOrder(s){
    const k = String(s || '').toLowerCase();
    if (k === 'listed') return 0;
    if (k === 'timeout' || k === 'error') return 1;
    return 2;
  }

  function badgeClass(s){
    const k = String(s || '').toLowerCase();
    if (k === 'listed') return 'fail';
    if (k === 'clean') return 'pass';
    return 'warn';
  }

  function ipCaption(data){
    const ip = data && data.ip ? String(data.ip) : '';
    const label = data && data.ipLabel ? String(data.ipLabel).trim() : '';
    if (label && ip) return label + ': ' + ip;
    if (label) return label;
    if (ip) return 'resolved IP: ' + ip;
    return '';
  }

  function buildSummaryText(data){
    const listed = (data.lists || []).filter(r => String(r.status || '').toLowerCase() === 'listed');
    const caption = ipCaption(data);
    const lines = [
      'Blacklist Check: ' + data.target + (caption ? ' (' + caption + ')' : ''),
      'Checked: ' + data.totalChecked + ' | Listed: ' + data.listedCount + ' | Clean: ' + data.cleanCount + ' | Timeout: ' + data.timeoutCount
    ];
    if (data.websiteHostNote) lines.push(String(data.websiteHostNote));
    if (listed.length) {
      lines.push('Listed on: ' + listed.map(r => r.name + ' (' + r.zone + ')').join(', '));
    } else {
      lines.push('Status: Not listed on any checked DNSBL.');
    }
    return lines.join('\n');
  }

  function renderTable(){
    const data = state.data;
    if (!data) return;
    const tbody = d.getElementById('bl-tbody');
    const countEl = d.getElementById('bl-showing');
    if (!tbody) return;

    const q = state.query.trim().toLowerCase();
    let rows = (data.lists || []).filter(r => {
      const st = String(r.status || '').toLowerCase();
      if (state.status !== 'all' && st !== state.status) return false;
      if (state.category !== 'all' && String(r.category || '').toLowerCase() !== state.category) return false;
      if (q) {
        const hay = [r.name, r.zone, r.category, r.status, r.returnCode, r.reason].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = state.sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (state.sortKey === 'status') {
        const diff = statusOrder(a.status) - statusOrder(b.status);
        if (diff !== 0) return diff * dir;
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      const av = String(a[state.sortKey] || '').toLowerCase();
      const bv = String(b[state.sortKey] || '').toLowerCase();
      return av.localeCompare(bv) * dir;
    });

    if (countEl) {
      countEl.textContent = 'Showing ' + rows.length + ' of ' + (data.lists || []).length + ' DNSBLs checked';
    }

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6">No DNSBL rows match the current filter.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(r => {
      const st = String(r.status || 'unknown').toLowerCase();
      return '<tr>' +
        '<td><strong>' + T.esc(r.name || '-') + '</strong></td>' +
        '<td class="mono">' + T.esc(r.zone || '-') + '</td>' +
        '<td>' + T.esc(r.category || '-') + '</td>' +
        '<td><span class="lt-badge ' + badgeClass(st) + '">' + T.esc(st.toUpperCase()) + '</span></td>' +
        '<td class="mono">' + T.esc(r.returnCode || '-') + '</td>' +
        '<td>' + T.esc(r.reason || '-') + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderResult(data){
    state.data = data;
    state.status = 'all';
    state.category = 'all';
    state.query = '';
    state.sortKey = 'status';
    state.sortDir = 'asc';

    const lists = Array.isArray(data.lists) ? data.lists : [];
    const categories = Array.from(new Set(lists.map(r => String(r.category || '').trim()).filter(Boolean))).sort();
    if (window.BeLeadedChat && typeof window.BeLeadedChat.setContext === 'function') {
      const listed = Number(data.listedCount) || 0;
      const total = Number(data.totalChecked) || 0;
      window.BeLeadedChat.setContext({
        tool: 'blacklist-checker',
        target: data.target || '',
        result: listed > 0 ? ('Listed on ' + listed + ' of ' + total) : ('Clean on ' + total + ' DNSBLs'),
        needsHelp: listed > 0
      });
    }
    const bannerClass = data.listedCount > 0 ? 'fail' : (data.timeoutCount > 0 ? 'warn' : 'pass');
    const bannerTitle = data.listedCount > 0
      ? ('Listed on ' + data.listedCount + ' DNSBL' + (data.listedCount === 1 ? '' : 's'))
      : ('Clean across ' + data.cleanCount + ' responding DNSBLs');
    const caption = ipCaption(data);
    const bannerSub = 'Target: ' + (data.target || '-') + (caption ? ' (' + caption + ')' : '') + '. Spamhaus is excluded because of their public query policy.';
    const hostNote = data.websiteHostNote ? String(data.websiteHostNote).trim() : '';

    out.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + bannerClass + '">' +
          '<div><strong>' + T.esc(bannerTitle) + '</strong><p>' + T.esc(bannerSub) + '</p>' +
            (hostNote ? '<p class="lt-host-note">' + T.esc(hostNote) + '</p>' : '') +
          '</div>' +
          '<div class="lt-actions">' +
            '<button type="button" class="lt-btn-sm" id="bl-copy-res">Copy result</button>' +
            '<button type="button" class="lt-btn-sm" id="bl-copy-lnk">Copy link</button>' +
          '</div>' +
        '</div>' +
        '<div class="lt-stats">' +
          '<div class="lt-stat"><p class="lt-stat-lbl">Total Checked</p><p class="lt-stat-val" data-stat="total">' + T.esc(data.totalChecked) + '</p></div>' +
          '<div class="lt-stat ' + (data.listedCount > 0 ? 'is-fail' : 'is-pass') + '"><p class="lt-stat-lbl">Listed</p><p class="lt-stat-val" data-stat="listed">' + T.esc(data.listedCount) + '</p></div>' +
          '<div class="lt-stat is-pass"><p class="lt-stat-lbl">Clean</p><p class="lt-stat-val" data-stat="clean">' + T.esc(data.cleanCount) + '</p></div>' +
          '<div class="lt-stat ' + (data.timeoutCount > 0 ? 'is-warn' : '') + '"><p class="lt-stat-lbl">Timeout</p><p class="lt-stat-val" data-stat="timeout">' + T.esc(data.timeoutCount) + '</p></div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head">' +
            '<h2>All DNSBLs Checked by Name</h2>' +
            '<span class="lt-note" id="bl-showing" style="margin:0"></span>' +
          '</div>' +
          '<div class="lt-controls">' +
            '<div class="lt-tabs" role="tablist" aria-label="Filter by status">' +
              '<button type="button" class="lt-tab is-active" data-st="all">All (' + T.esc(lists.length) + ')</button>' +
              '<button type="button" class="lt-tab" data-st="listed">Listed (' + T.esc(data.listedCount) + ')</button>' +
              '<button type="button" class="lt-tab" data-st="clean">Clean (' + T.esc(data.cleanCount) + ')</button>' +
              '<button type="button" class="lt-tab" data-st="timeout">Timeout (' + T.esc(data.timeoutCount) + ')</button>' +
            '</div>' +
            '<div class="lt-filters">' +
              '<select id="bl-cat" class="lt-select" aria-label="Filter by category">' +
                '<option value="all">All categories</option>' +
                categories.map(c => '<option value="' + T.esc(c.toLowerCase()) + '">' + T.esc(c) + '</option>').join('') +
              '</select>' +
              '<input id="bl-q" class="lt-input" type="search" placeholder="Search DNSBL name or zone" aria-label="Search DNSBLs">' +
            '</div>' +
          '</div>' +
          '<div class="lt-table-wrap">' +
            '<table class="lt-table" id="bl-table">' +
              '<thead><tr>' +
                '<th class="is-sort" data-sort="name">Name</th>' +
                '<th class="is-sort" data-sort="zone">Zone</th>' +
                '<th class="is-sort" data-sort="category">Category</th>' +
                '<th class="is-sort" data-sort="status">Status</th>' +
                '<th class="is-sort" data-sort="returnCode">Return Code</th>' +
                '<th class="is-sort" data-sort="reason">Reason</th>' +
              '</tr></thead>' +
              '<tbody id="bl-tbody"></tbody>' +
            '</table>' +
          '</div>' +
          '<p class="lt-note">Every DNSBL queried by our API is listed above by name. Spamhaus zones are excluded due to Spamhaus query policy restrictions on shared resolvers.</p>' +
        '</div>' +
        '<aside class="t-cta" aria-label="Get help with these results"><p>' + (data.listedCount > 0 ? 'Want this fixed for you? Thirty minutes with the founder. Bring this report and leave with a fix plan.' : 'Want outbound that stays off these lists? Book a 30-minute call.') + '</p><a class="t-btn t-btn-sm" href="https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&amp;utm_medium=tool&amp;utm_campaign=results&amp;utm_content=tools-blacklist-checker" target="_blank" rel="noopener noreferrer" data-cta="results" data-tool="blacklist-checker" data-cta-position="results">Book a 30-minute call</a></aside>' +
      '</div>';

    d.getElementById('bl-copy-res').addEventListener('click', function(){ T.copyText(buildSummaryText(data), this, 'Copied'); });
    d.getElementById('bl-copy-lnk').addEventListener('click', function(){ T.copyText(w.location.href, this, 'Link copied'); });

    out.querySelectorAll('.lt-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        out.querySelectorAll('.lt-tab').forEach(t => t.classList.remove('is-active'));
        tab.classList.add('is-active');
        state.status = tab.getAttribute('data-st');
        renderTable();
      });
    });

    d.getElementById('bl-cat').addEventListener('change', function(){
      state.category = this.value;
      renderTable();
    });

    d.getElementById('bl-q').addEventListener('input', function(){
      state.query = this.value;
      renderTable();
    });

    out.querySelectorAll('th.is-sort').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.getAttribute('data-sort');
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else { state.sortKey = key; state.sortDir = 'asc'; }
        renderTable();
      });
    });

    renderTable();
  }

  async function run(raw){
    const target = T.cleanTarget(raw);
    if (!target || (!T.isDomain(target) && !T.isIPv4(target))) {
      showErr('Enter a valid domain name (such as yourcompany.com) or IPv4 address.');
      return;
    }
    showErr('');
    input.value = target;
    T.updateQuery('target', target);
    btn.disabled = true;
    T.renderLoading(out, 'Checking ' + target + ' across 100+ DNSBLs...');
    if (live) live.textContent = 'Checking ' + target + ' across DNSBLs.';

    try {
      const data = await T.fetchJson(API_BASE + '/api/blacklist?target=' + encodeURIComponent(target), { timeoutMs: 45000 });
      recent.save(target);
      renderResult(data);
      if (live) live.textContent = 'Blacklist check complete for ' + target + '. ' + data.listedCount + ' listed out of ' + data.totalChecked + ' checked.';
    } catch (err) {
      T.renderError(out, err.message);
      if (live) live.textContent = 'Blacklist check failed.';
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
