(function(w,d){
  'use strict';
  const T = w.BeLeadedLiveTools;
  const API_BASE = 'https://tools-api.beleaded.com';
  const startBtn = d.getElementById('st-start');
  const out = d.getElementById('lt-out');
  const live = d.getElementById('lt-live');

  let session = null;
  let pollTimer = null;
  let tickTimer = null;
  let isChecking = false;

  function clearTimers(){
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function resolvePollUrl(sess){
    if (sess.pollUrl) {
      if (/^https?:\/\//i.test(sess.pollUrl)) return sess.pollUrl;
      if (sess.pollUrl.startsWith('/')) return API_BASE + sess.pollUrl;
    }
    return API_BASE + '/api/spam-test/result/' + encodeURIComponent(sess.token);
  }

  function verdictClass(verdict, score, threshold){
    const v = String(verdict || '').toLowerCase();
    if (v.includes('pass') || v.includes('clean') || v.includes('good') || v.includes('low')) return 'pass';
    if (v.includes('spam') || v.includes('fail') || v.includes('high')) return 'fail';
    if (typeof score === 'number' && typeof threshold === 'number') {
      if (score >= threshold) return 'fail';
      if (score >= threshold * 0.6) return 'warn';
      return 'pass';
    }
    return 'warn';
  }

  function authClass(val){
    const s = String(val || '').toLowerCase();
    if (s.includes('pass')) return 'pass';
    if (s.includes('fail') || s.includes('none') || s.includes('missing')) return 'fail';
    return 'warn';
  }

  function formatRemaining(ms){
    if (ms <= 0) return 'Expired';
    const sec = Math.floor(ms / 1000);
    const totalMin = Math.floor(sec / 60);
    if (totalMin >= 60) {
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      return h + 'h ' + m + 'm';
    }
    const s = sec % 60;
    return totalMin + ':' + String(s).padStart(2, '0');
  }

  function buildSummaryText(data){
    const rules = (data.rules || []).map(r => (r.points >= 0 ? '+' : '') + r.points + ' ' + r.rule + ': ' + r.description).join('\n');
    const recs = (data.recommendations || []).map(r => '- ' + r).join('\n');
    return [
      'Email Spam Score Result',
      'Score: ' + data.score + ' / ' + data.threshold + ' (' + (data.verdict || '') + ')',
      'From: ' + (data.from || '-') + ' | Subject: ' + (data.subject || '-'),
      'Auth: SPF=' + ((data.auth && data.auth.spf) || '-') + ', DKIM=' + ((data.auth && data.auth.dkim) || '-') + ', DMARC=' + ((data.auth && data.auth.dmarc) || '-'),
      'Rules:\n' + (rules || 'None'),
      'Recommendations:\n' + (recs || 'None')
    ].join('\n');
  }

  function renderWaiting(sess){
    out.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-card">' +
          '<div class="lt-head">' +
            '<h2>Step 1: Send your test email to this address</h2>' +
            '<span class="lt-badge warn" id="st-countdown">Active</span>' +
          '</div>' +
          '<div class="lt-addr-box">' +
            '<span class="lt-addr" id="st-addr">' + T.esc(sess.address) + '</span>' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="st-copy-addr">Copy address</button>' +
          '</div>' +
          '<p class="lt-note" style="margin-top:0">Send a normal email from the inbox you want to test to the address above. Keep this tab open while we listen for it.</p>' +
          '<div class="lt-loading" style="margin-top:14px" id="st-status-box">' +
            '<span class="lt-spinner" aria-hidden="true"></span>' +
            '<span id="st-status-text">Waiting for your test email... Checking every 4 seconds.</span>' +
          '</div>' +
          '<div class="lt-actions" style="margin-top:14px">' +
            '<button type="button" class="lt-btn-sm" id="st-check-now">Check now</button>' +
            '<button type="button" class="lt-btn-sm" id="st-reset">Start new test</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    d.getElementById('st-copy-addr').addEventListener('click', function(){ T.copyText(sess.address, this, 'Address copied'); });
    d.getElementById('st-check-now').addEventListener('click', () => pollOnce(true));
    d.getElementById('st-reset').addEventListener('click', () => startSession());

    updateCountdown();
  }

  function updateCountdown(){
    if (!session || !session.expiresAt) return;
    const el = d.getElementById('st-countdown');
    const rem = new Date(session.expiresAt).getTime() - Date.now();
    if (el) {
      el.textContent = rem > 0 ? ('Expires in ' + formatRemaining(rem)) : 'Session expired';
    }
    if (rem <= 0) {
      clearTimers();
      const box = d.getElementById('st-status-box');
      if (box) {
        box.innerHTML = '<span>This test address expired before an email arrived. Click Start new test to generate a fresh address.</span>';
      }
      if (live) live.textContent = 'Spam test session expired.';
    }
  }

  function renderCompleted(data){
    clearTimers();
    const vCls = verdictClass(data.verdict, data.score, data.threshold);
    const auth = data.auth || {};
    const rules = Array.isArray(data.rules) ? data.rules : [];
    const recs = Array.isArray(data.recommendations) ? data.recommendations : [];

    out.innerHTML =
      '<div class="lt-wrap">' +
        '<div class="lt-banner ' + vCls + '">' +
          '<div class="lt-score-hero">' +
            '<div>' +
              '<div class="lt-score-num" data-score>' + T.esc(data.score) + ' / ' + T.esc(data.threshold) + '</div>' +
              '<div class="lt-score-sub">SpamAssassin score vs threshold (lower is better)</div>' +
            '</div>' +
            '<div>' +
              '<span class="lt-badge ' + vCls + '" data-verdict>' + T.esc(data.verdict || 'Completed') + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="lt-actions">' +
            '<button type="button" class="lt-btn-sm" id="st-copy-res">Copy result</button>' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="st-new">Start new test</button>' +
          '</div>' +
        '</div>' +
        '<div class="lt-kv-grid">' +
          '<div class="lt-kv"><p class="lt-kv-k">From</p><p class="lt-kv-v">' + T.esc(data.from || '-') + '</p></div>' +
          '<div class="lt-kv"><p class="lt-kv-k">Subject</p><p class="lt-kv-v">' + T.esc(data.subject || '-') + '</p></div>' +
        '</div>' +
        '<div class="lt-grid-3">' +
          '<div class="lt-card"><div class="lt-head"><h3>SPF</h3><span class="lt-badge ' + authClass(auth.spf) + '">' + T.esc(auth.spf || 'Unknown') + '</span></div></div>' +
          '<div class="lt-card"><div class="lt-head"><h3>DKIM</h3><span class="lt-badge ' + authClass(auth.dkim) + '">' + T.esc(auth.dkim || 'Unknown') + '</span></div></div>' +
          '<div class="lt-card"><div class="lt-head"><h3>DMARC</h3><span class="lt-badge ' + authClass(auth.dmarc) + '">' + T.esc(auth.dmarc || 'Unknown') + '</span></div></div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h2>SpamAssassin Rule Breakdown</h2><span class="lt-badge neutral">' + rules.length + ' rules</span></div>' +
          '<div class="lt-table-wrap">' +
            '<table class="lt-table">' +
              '<thead><tr><th>Points</th><th>Rule</th><th>Description</th></tr></thead>' +
              '<tbody>' +
                (rules.length ? rules.map(r => {
                  const pts = Number(r.points);
                  const cls = pts > 0 ? 'fail' : (pts < 0 ? 'pass' : 'neutral');
                  return '<tr>' +
                    '<td><span class="lt-badge ' + cls + '">' + T.esc((pts > 0 ? '+' : '') + r.points) + '</span></td>' +
                    '<td class="mono"><strong>' + T.esc(r.rule || '-') + '</strong></td>' +
                    '<td>' + T.esc(r.description || '-') + '</td>' +
                  '</tr>';
                }).join('') : '<tr><td colspan="3">No individual rules were triggered.</td></tr>') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Recommendations</h3></div>' +
          (recs.length
            ? '<ul class="lt-list">' + recs.map(r => '<li>' + T.esc(r) + '</li>').join('') + '</ul>'
            : '<p class="lt-note" style="margin-top:0">No fixes flagged for this test message.</p>') +
        '</div>' +
      '</div>';

    d.getElementById('st-copy-res').addEventListener('click', function(){ T.copyText(buildSummaryText(data), this, 'Copied'); });
    d.getElementById('st-new').addEventListener('click', () => startSession());
    if (live) live.textContent = 'Spam score result received. Score ' + data.score + ' of ' + data.threshold + '.';
  }

  async function pollOnce(manual){
    if (!session || isChecking) return;
    isChecking = true;
    const statusText = d.getElementById('st-status-text');
    if (manual && statusText) statusText.textContent = 'Checking for your email now...';
    try {
      const data = await T.fetchJson(resolvePollUrl(session), { timeoutMs: 15000 });
      if (data.status === 'completed') {
        renderCompleted(data);
      } else if (statusText) {
        statusText.textContent = 'Waiting for your test email... Last checked at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.';
      }
    } catch (err) {
      if (statusText) statusText.textContent = 'Temporary check error: ' + err.message + ' Retrying in 4 seconds...';
    } finally {
      isChecking = false;
    }
  }

  async function startSession(){
    clearTimers();
    session = null;
    if (startBtn) startBtn.disabled = true;
    T.renderLoading(out, 'Generating a unique test email address...');
    if (live) live.textContent = 'Creating spam test session.';
    try {
      const sess = await T.fetchJson(API_BASE + '/api/spam-test/session', { method: 'POST', timeoutMs: 20000 });
      if (!sess.token || !sess.address) throw new Error('Invalid session response from API.');
      session = sess;
      renderWaiting(sess);
      if (live) live.textContent = 'Test address ready: ' + sess.address;
      pollTimer = setInterval(() => pollOnce(false), 4000);
      tickTimer = setInterval(updateCountdown, 1000);
    } catch (err) {
      T.renderError(out, err.message);
      if (live) live.textContent = 'Could not create spam test session.';
    } finally {
      if (startBtn) startBtn.disabled = false;
    }
  }

  if (startBtn) startBtn.addEventListener('click', startSession);
  w.addEventListener('beforeunload', clearTimers);
})(window, document);
