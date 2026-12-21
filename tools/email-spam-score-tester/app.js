(function(w,d){
  'use strict';
  const T = w.BeLeadedLiveTools;
  const API_BASE = 'https://tools-api.beleaded.com';
  const PAGE_URL = 'https://www.beleaded.com/tools/email-spam-score-tester/';
  const INLINE_CTA_URL = 'https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&utm_medium=tool_inline&utm_campaign=inline&utm_content=tools-email-spam-score-tester';
  const REPORT_ID_RE = /^[0-9a-f]{16}$/i;
  const MAX_POLL_MS = 5 * 60 * 1000;

  const startBtn = d.getElementById('st-start');
  const out = d.getElementById('lt-out');
  const live = d.getElementById('lt-live');

  let session = null;
  let pollTimer = null;
  let tickTimer = null;
  let isChecking = false;
  let pollStartedAt = 0;
  let pollCount = 0;
  let lastNormalized = null;

  function num(val, fallback){
    const n = Number(val);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function safeHttpUrl(raw){
    try {
      const u = new URL(String(raw || ''));
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch(_) {}
    return '';
  }

  function clearTimers(){
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function nextPollDelayMs(count){
    if (count < 15) return 4000;
    if (count < 30) return 8000;
    return 15000;
  }

  function resolvePollUrl(sess){
    if (sess.pollUrl) {
      if (/^https?:\/\//i.test(sess.pollUrl)) return sess.pollUrl;
      if (sess.pollUrl.startsWith('/')) return API_BASE + sess.pollUrl;
    }
    return API_BASE + '/api/spam-test/result/' + encodeURIComponent(sess.token);
  }

  async function apiFetch(url, opts){
    const o = opts || {};
    const timeoutMs = o.timeoutMs || 25000;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        method: o.method || 'GET',
        headers: Object.assign({ 'Accept': 'application/json' }, o.headers || {}),
        body: o.body,
        mode: 'cors',
        signal: ctrl ? ctrl.signal : undefined
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch(_) {}
      if (!res.ok) {
        const err = new Error((data && (data.error || data.message)) || ('Request failed with HTTP ' + res.status));
        err.status = res.status;
        err.retryAfter = num(res.headers.get('Retry-After') || (data && data.retryAfter), 0);
        throw err;
      }
      if (!data || typeof data !== 'object') {
        const err = new Error('The API returned an empty or invalid JSON response.');
        err.status = 502;
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const e = new Error('The request timed out. Please try again in a few seconds.');
        e.status = 408;
        throw e;
      }
      if (err instanceof TypeError) {
        const e = new Error('Could not reach the live mail test API. Please check your connection and try again.');
        e.status = 0;
        throw e;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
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

  function formatBytesKb(bytes){
    const b = num(bytes, 0);
    return (b / 1024).toFixed(1) + ' KB';
  }

  function statusClass(val){
    const s = String(val || '').toLowerCase();
    if (s === 'pass' || s === 'clean' || s === 'present') return 'pass';
    if (s === 'fail' || s === 'permerror' || s === 'listed' || s === 'none' || s === 'missing') return 'fail';
    return 'warn';
  }

  function gradeTileClass(grade, score){
    const g = String(grade || '').toUpperCase();
    if (g === 'A+' || g === 'A' || score >= 90) return 'g-pass';
    if (g === 'B' || score >= 80) return 'g-good';
    if (g === 'C' || score >= 70) return 'g-warn';
    return 'g-fail';
  }

  function subBarClass(val){
    const v = num(val, 0);
    if (v >= 85) return 'pass';
    if (v >= 65) return 'warn';
    return 'fail';
  }

  function deriveGrade(score){
    if (score >= 95) return 'A+';
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 55) return 'D';
    return 'F';
  }

  function normalizeReport(raw, isShared){
    const src = (raw && raw.result && typeof raw.result === 'object') ? raw.result : (raw || {});
    const rawAuth = src.auth || {};
    const spfDetail = rawAuth.spfDetail || { status: rawAuth.spf || 'none', domain: rawAuth.envelopeDomain || null, record: null, lookupCount: 0 };
    const dkimDetail = rawAuth.dkimDetail || { status: rawAuth.dkim || 'none', selector: null, domain: rawAuth.fromDomain || null, present: rawAuth.dkim === 'pass' };
    const dmarcDetail = rawAuth.dmarcDetail || { status: rawAuth.dmarc || 'none', policy: null, record: null, rua: null, aligned: rawAuth.dmarc === 'pass' };
    const bimi = rawAuth.bimi || { present: false, record: null };
    const mtaSts = rawAuth.mtaSts || { present: false, record: null };
    const tlsRpt = rawAuth.tlsRpt || { present: false, record: null };

    const rawSpam = src.spam || {};
    const saScore = rawSpam.score != null ? num(rawSpam.score, 0) : (src.spamScore != null ? num(src.spamScore, 0) : null);
    const saThreshold = num(rawSpam.threshold != null ? rawSpam.threshold : src.threshold, 5);
    const saRules = Array.isArray(rawSpam.rules) ? rawSpam.rules : (Array.isArray(src.rules) ? src.rules : []);
    const saBusy = Boolean(rawSpam.busy);
    let saVerdict = rawSpam.verdict || src.verdict || 'pass';
    if (saScore == null) saVerdict = 'warn';
    else if (saScore >= saThreshold) saVerdict = 'fail';
    else if (saScore >= Math.min(3, saThreshold * 0.6)) saVerdict = 'warn';

    const rawDnsbl = src.dnsbl || {};
    const dnsbl = {
      checkedIp: rawDnsbl.checkedIp || rawAuth.sendingIp || null,
      checkedDomains: Array.isArray(rawDnsbl.checkedDomains) ? rawDnsbl.checkedDomains : [],
      totalChecked: num(rawDnsbl.totalChecked, 0),
      listedCount: num(rawDnsbl.listedCount, 0),
      cleanCount: num(rawDnsbl.cleanCount, 0),
      timeoutCount: num(rawDnsbl.timeoutCount, 0),
      listed: Array.isArray(rawDnsbl.listed) ? rawDnsbl.listed : []
    };

    const rawHtml = src.htmlCheck || {};
    const htmlBytes = num(rawHtml.htmlBytes, 0);
    const gmailLimitBytes = num(rawHtml.gmailLimitBytes, 104448);
    const htmlCheck = {
      htmlBytes: htmlBytes,
      gmailLimitBytes: gmailLimitBytes,
      clipped: Boolean(rawHtml.clipped || htmlBytes > gmailLimitBytes),
      percentOfLimit: num(rawHtml.percentOfLimit, gmailLimitBytes > 0 ? Math.round((htmlBytes / gmailLimitBytes) * 1000) / 10 : 0),
      bytesOverLimit: num(rawHtml.bytesOverLimit, Math.max(0, htmlBytes - gmailLimitBytes)),
      hasPlainText: Boolean(rawHtml.hasPlainText),
      textBytes: num(rawHtml.textBytes, 0),
      textToHtmlRatio: num(rawHtml.textToHtmlRatio, 0)
    };

    const rawLinks = src.links || {};
    const links = {
      totalFound: num(rawLinks.totalFound, 0),
      uniqueExternal: num(rawLinks.uniqueExternal, 0),
      checkedCount: num(rawLinks.checkedCount, 0),
      brokenCount: num(rawLinks.brokenCount, 0),
      insecureCount: num(rawLinks.insecureCount, 0),
      shortenerCount: num(rawLinks.shortenerCount, 0),
      utmIssues: Array.isArray(rawLinks.utmIssues) ? rawLinks.utmIssues : [],
      checked: Array.isArray(rawLinks.checked) ? rawLinks.checked : []
    };

    const hasSubScores = src.subScores && typeof src.subScores === 'object';
    const subScores = {
      auth: num(hasSubScores ? src.subScores.auth : 0, 0),
      spam: num(hasSubScores ? src.subScores.spam : 0, 0),
      reputation: num(hasSubScores ? src.subScores.reputation : 0, 0),
      content: num(hasSubScores ? src.subScores.content : 0, 0),
      links: num(hasSubScores ? src.subScores.links : 0, 0)
    };

    const overallScore = src.score != null && src.maxScore === 100 || src.grade
      ? Math.max(0, Math.min(100, Math.round(num(src.score, 0))))
      : (saScore != null ? Math.max(0, Math.min(100, Math.round(100 - Math.max(0, saScore) * 10))) : 75);
    const grade = src.grade || deriveGrade(overallScore);

    const reportId = src.reportId && REPORT_ID_RE.test(String(src.reportId)) ? String(src.reportId).toLowerCase() : '';
    const shareUrl = reportId ? (PAGE_URL + '?report=' + reportId) : PAGE_URL;

    const dnsFixes = Array.isArray(src.dnsFixes) ? src.dnsFixes : [];
    const ctas = Array.isArray(src.ctas) ? src.ctas : [];

    return {
      isShared: Boolean(isShared),
      reportId: reportId,
      shareUrl: shareUrl,
      createdAt: src.createdAt || src.receivedAt || null,
      expiresAt: src.expiresAt || null,
      from: src.from || null,
      subject: src.subject || null,
      fromDomain: src.fromDomain || rawAuth.fromDomain || null,
      score: overallScore,
      grade: grade,
      subScores: subScores,
      hasSubScores: Boolean(hasSubScores),
      auth: {
        spf: String(rawAuth.spf || spfDetail.status || 'none'),
        dkim: String(rawAuth.dkim || dkimDetail.status || 'none'),
        dmarc: String(rawAuth.dmarc || dmarcDetail.status || 'none'),
        sendingIp: rawAuth.sendingIp || dnsbl.checkedIp || null,
        fromDomain: rawAuth.fromDomain || src.fromDomain || null,
        envelopeDomain: rawAuth.envelopeDomain || null,
        spfDetail: spfDetail,
        dkimDetail: dkimDetail,
        dmarcDetail: dmarcDetail,
        bimi: bimi,
        mtaSts: mtaSts,
        tlsRpt: tlsRpt
      },
      dnsFixes: dnsFixes,
      spam: {
        score: saScore,
        threshold: saThreshold,
        verdict: saVerdict,
        busy: saBusy,
        rules: saRules
      },
      dnsbl: dnsbl,
      htmlCheck: htmlCheck,
      links: links,
      ctas: ctas,
      recommendations: Array.isArray(src.recommendations) ? src.recommendations : []
    };
  }

  function buildSummaryText(r){
    const lines = [
      'Be Leaded Email Deliverability and Inbox Readiness Report',
      'Grade: ' + r.grade + ' (' + r.score + '/100)',
      'Share URL: ' + r.shareUrl,
      r.fromDomain ? ('Domain: ' + r.fromDomain) : '',
      r.subject ? ('Subject: ' + r.subject) : '',
      'Authentication: SPF=' + r.auth.spf + ', DKIM=' + r.auth.dkim + ', DMARC=' + r.auth.dmarc + ', BIMI=' + (r.auth.bimi.present ? 'present' : 'missing') + ', MTA-STS=' + (r.auth.mtaSts.present ? 'present' : 'missing'),
      'SpamAssassin: ' + (r.spam.score != null ? (r.spam.score + ' / ' + r.spam.threshold) : 'busy') + ' (' + r.spam.rules.length + ' rules)',
      'Blacklists: ' + r.dnsbl.listedCount + ' listed out of ' + r.dnsbl.totalChecked + ' checked',
      'Gmail 102 KB Clipping: ' + formatBytesKb(r.htmlCheck.htmlBytes) + ' (' + r.htmlCheck.percentOfLimit + '% of 102 KB limit)' + (r.htmlCheck.clipped ? ' - CLIPPED' : ' - OK'),
      'Links and UTMs: ' + r.links.brokenCount + ' broken, ' + r.links.utmIssues.length + ' UTM issues (' + r.links.checkedCount + ' checked)'
    ].filter(Boolean);
    if (r.dnsFixes.length) {
      lines.push('DNS Fixes:');
      r.dnsFixes.forEach(function(f){
        lines.push('- [' + String(f.check || 'dns').toUpperCase() + '] ' + (f.type || 'TXT') + ' ' + (f.host || '') + ' -> ' + (f.value || ''));
      });
    }
    return lines.join('\n');
  }

  function downloadScoreCardPng(r){
    const c = d.createElement('canvas');
    c.width = 1200;
    c.height = 630;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FBFCF8';
    ctx.fillRect(0, 0, 1200, 630);

    ctx.fillStyle = '#111204';
    ctx.fillRect(0, 0, 1200, 88);
    ctx.fillStyle = '#B9F35B';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('Be Leaded', 56, 54);
    ctx.fillStyle = '#FBFCF8';
    ctx.font = '500 20px sans-serif';
    ctx.fillText('Email Deliverability and Inbox Readiness Grader', 220, 53);

    // Grade tile
    const tileColor = r.score >= 90 ? '#B9F35B' : (r.score >= 80 ? '#dcfce7' : (r.score >= 70 ? '#fef3c7' : '#fee2e2'));
    ctx.fillStyle = tileColor;
    ctx.strokeStyle = '#111204';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(56, 132, 180, 180, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111204';
    ctx.font = 'bold 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(r.grade), 146, 236);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(r.score + ' / 100', 146, 282);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#111204';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText('Inbox Readiness: ' + r.grade + ' (' + r.score + '/100)', 272, 185);
    ctx.fillStyle = '#4d503f';
    ctx.font = '500 22px sans-serif';
    ctx.fillText('Domain: ' + (r.fromDomain || 'Test email'), 272, 228);
    ctx.fillText(
      'SPF: ' + r.auth.spf.toUpperCase() + '   DKIM: ' + r.auth.dkim.toUpperCase() + '   DMARC: ' + r.auth.dmarc.toUpperCase(),
      272, 268
    );
    ctx.fillText(
      'SpamAssassin: ' + (r.spam.score != null ? (r.spam.score + ' / ' + r.spam.threshold) : 'Queued') +
      '   |   DNSBLs: ' + r.dnsbl.listedCount + ' / ' + r.dnsbl.totalChecked + ' listed',
      272, 304
    );

    // 5 sub-score cards
    const subs = [
      ['Auth', r.subScores.auth],
      ['Spam', r.subScores.spam],
      ['Reputation', r.subScores.reputation],
      ['HTML Size', r.subScores.content],
      ['Links', r.subScores.links]
    ];
    subs.forEach(function(item, i){
      const x = 56 + i * 222;
      const y = 360;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d9ded0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, 204, 118, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#5f6250';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(item[0], x + 18, y + 36);
      ctx.fillStyle = '#111204';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(String(item[1]) + '/100', x + 18, y + 84);
    });

    ctx.fillStyle = '#5f6250';
    ctx.font = '500 18px sans-serif';
    ctx.fillText('Free, unlimited, no-signup test at beleaded.com/tools/email-spam-score-tester/', 56, 560);
    if (r.reportId) {
      ctx.fillText('Report ID: ' + r.reportId, 56, 590);
    }

    const link = d.createElement('a');
    link.download = 'beleaded-deliverability-report-' + (r.reportId || 'score') + '.png';
    link.href = c.toDataURL('image/png');
    d.body.appendChild(link);
    link.click();
    link.remove();
  }

  function renderErrorBanner(err, retryFn){
    const st = err && err.status;
    let cls = 'fail';
    let title = 'Could not complete the request';
    let detail = (err && err.message) || 'Please try again in a moment.';
    if (st === 503) {
      cls = 'warn';
      title = 'Live mail server is temporarily busy';
      detail = 'High traffic on tools-api.beleaded.com right now. Wait a few seconds and click Retry.';
    } else if (st === 429) {
      cls = 'warn';
      title = 'Rate limit reached';
      detail = err.retryAfter > 0
        ? ('Too many requests from this IP. Please wait ' + err.retryAfter + ' seconds and try again.')
        : 'Too many requests from this IP. Please wait a moment and try again.';
    } else if (st === 404) {
      cls = 'info';
      title = 'Report not found or expired';
      detail = 'Shareable reports stay live for 30 days. Start a fresh free test below.';
    } else if (st === 410) {
      cls = 'warn';
      title = 'Test session expired';
      detail = 'One-time test addresses expire after 24 hours. Generate a fresh address to run a new test.';
    }
    out.innerHTML =
      '<div class="gr-stack">' +
        '<div class="gr-banner ' + cls + '" role="alert">' +
          '<strong>' + T.esc(title) + '</strong>' +
          '<span>' + T.esc(detail) + '</span>' +
          '<div class="lt-actions" style="margin-top:12px">' +
            (retryFn ? '<button type="button" class="lt-btn-sm lt-btn-primary" id="gr-retry-btn">Retry</button>' : '') +
            '<button type="button" class="lt-btn-sm" id="gr-new-btn">Start new test</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    if (retryFn) {
      const rb = d.getElementById('gr-retry-btn');
      if (rb) rb.addEventListener('click', retryFn);
    }
    const nb = d.getElementById('gr-new-btn');
    if (nb) nb.addEventListener('click', startSession);
    if (live) live.textContent = title + '. ' + detail;
  }

  function renderWaiting(sess){
    out.innerHTML =
      '<div class="gr-stack">' +
        '<div class="lt-card">' +
          '<div class="lt-head">' +
            '<h2>Send your test email to this one-time address</h2>' +
            '<span class="lt-badge warn" id="st-countdown">Active</span>' +
          '</div>' +
          '<div class="lt-addr-box">' +
            '<span class="lt-addr" id="st-addr">' + T.esc(sess.address) + '</span>' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="st-copy-addr">Copy address</button>' +
          '</div>' +
          '<p class="lt-note" style="margin-top:0">Send a real message from the inbox or sending platform you want to test. Keep this tab open while our server listens for it.</p>' +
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

    const copyBtn = d.getElementById('st-copy-addr');
    if (copyBtn) copyBtn.addEventListener('click', function(){ T.copyText(sess.address, copyBtn, 'Copied'); });
    const checkBtn = d.getElementById('st-check-now');
    if (checkBtn) checkBtn.addEventListener('click', function(){
      pollStartedAt = Date.now();
      pollCount = 0;
      checkResult(true);
    });
    const resetBtn = d.getElementById('st-reset');
    if (resetBtn) resetBtn.addEventListener('click', startSession);

    updateCountdown();
    tickTimer = setInterval(updateCountdown, 1000);
  }

  function updateCountdown(){
    if (!session || !session.expiresAt) return;
    const el = d.getElementById('st-countdown');
    if (!el) return;
    const ms = new Date(session.expiresAt).getTime() - Date.now();
    el.textContent = ms > 0 ? ('Expires in ' + formatRemaining(ms)) : 'Expired';
    if (ms <= 0) {
      clearTimers();
      el.className = 'lt-badge fail';
      const st = d.getElementById('st-status-text');
      if (st) st.textContent = 'This test address expired. Click Start new test to generate a fresh one.';
    }
  }

  function renderAuthSection(r){
    const a = r.auth;
    const authFail = a.spf !== 'pass' || a.dkim !== 'pass' || a.dmarc !== 'pass';
    const badgeCls = authFail ? 'fail' : (r.dnsFixes.length ? 'warn' : 'pass');
    const badgeTxt = authFail ? 'Action needed' : (r.dnsFixes.length ? 'Optional improvements' : 'Aligned');

    const protos = [
      {
        name: 'SPF',
        status: a.spf,
        detail: (a.spfDetail.matchedMechanism ? ('Matched ' + a.spfDetail.matchedMechanism + '. ') : '') +
          'Lookups: ' + num(a.spfDetail.lookupCount, 0) + '/10' +
          (a.envelopeDomain ? (' (' + a.envelopeDomain + ')') : '')
      },
      {
        name: 'DKIM',
        status: a.dkim,
        detail: a.dkimDetail.present
          ? ('Selector: ' + (a.dkimDetail.selector || 'detected') + (a.dkimDetail.domain ? (' on ' + a.dkimDetail.domain) : ''))
          : 'No valid DKIM signature verified'
      },
      {
        name: 'DMARC',
        status: a.dmarc,
        detail: a.dmarcDetail.policy
          ? ('Policy: p=' + a.dmarcDetail.policy + (a.dmarcDetail.aligned ? ', aligned' : ', not aligned'))
          : 'No DMARC TXT record found'
      },
      {
        name: 'BIMI',
        status: a.bimi.present ? 'present' : 'missing',
        detail: a.bimi.present ? 'BIMI record published' : 'Optional brand logo record not published'
      },
      {
        name: 'MTA-STS',
        status: a.mtaSts.present ? 'present' : 'missing',
        detail: a.mtaSts.present ? 'Inbound TLS policy record found' : 'No _mta-sts TXT record found'
      },
      {
        name: 'TLS-RPT',
        status: a.tlsRpt.present ? 'present' : 'missing',
        detail: a.tlsRpt.present ? 'TLS reporting record found' : 'No _smtp._tls reporting record found'
      }
    ];

    const protoHtml = protos.map(function(p){
      const cls = (p.name === 'BIMI' || p.name === 'MTA-STS' || p.name === 'TLS-RPT')
        ? (p.status === 'present' ? 'pass' : 'neutral')
        : statusClass(p.status);
      return '<div class="gr-proto">' +
        '<div class="gr-proto-head">' +
          '<strong>' + T.esc(p.name) + '</strong>' +
          '<span class="lt-badge ' + cls + '">' + T.esc(p.status) + '</span>' +
        '</div>' +
        '<div class="gr-proto-detail">' + T.esc(p.detail) + '</div>' +
      '</div>';
    }).join('');

    let fixesHtml = '';
    if (r.dnsFixes.length) {
      fixesHtml = '<div class="gr-fixes-wrap">' +
        '<h3 style="margin:6px 0 0;font-size:15px">Copy-paste DNS fix generator</h3>' +
        r.dnsFixes.map(function(f, idx){
          const sev = String(f.severity || 'medium').toLowerCase();
          const sevCls = sev === 'high' ? 'fail' : (sev === 'medium' ? 'warn' : 'neutral');
          return '<div class="gr-fix-card sev-' + T.esc(sev) + '">' +
            '<div class="gr-fix-head">' +
              '<strong>' + T.esc(String(f.check || 'DNS').toUpperCase().replace(/_/g, '-')) + ' (' + T.esc(f.type || 'TXT') + ')</strong>' +
              '<span class="lt-badge ' + sevCls + '">' + T.esc(sev) + ' priority</span>' +
            '</div>' +
            '<p class="gr-fix-reason">' + T.esc(f.reason || '') + '</p>' +
            '<div class="gr-dns-row">' +
              '<div class="gr-dns-code"><span class="gr-dns-label">Host</span>' + T.esc(f.host || '') + '</div>' +
              '<button type="button" class="lt-btn-sm" data-copy-dns-host="' + idx + '">Copy host</button>' +
            '</div>' +
            '<div class="gr-dns-row">' +
              '<div class="gr-dns-code"><span class="gr-dns-label">Value</span>' + T.esc(f.value || '') + '</div>' +
              '<button type="button" class="lt-btn-sm lt-btn-primary" data-copy-dns-val="' + idx + '">Copy value</button>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    return '<details class="gr-acc"' + (authFail || r.dnsFixes.length ? ' open' : '') + '>' +
      '<summary>' +
        '<span class="gr-acc-title"><span class="gr-acc-num">1</span><span>Authentication and Alignment (SPF, DKIM, DMARC, BIMI, MTA-STS)</span></span>' +
        '<span class="gr-acc-right"><span class="lt-badge ' + badgeCls + '">' + T.esc(badgeTxt) + '</span><span class="gr-acc-chev" aria-hidden="true"></span></span>' +
      '</summary>' +
      '<div class="gr-acc-body">' +
        (a.sendingIp ? '<p class="lt-note">Sending IP: <strong class="gr-mono">' + T.esc(a.sendingIp) + '</strong>' + (a.fromDomain ? (' | From domain: <strong class="gr-mono">' + T.esc(a.fromDomain) + '</strong>') : '') + '</p>' : '') +
        '<div class="gr-auth-grid">' + protoHtml + '</div>' +
        fixesHtml +
      '</div>' +
    '</details>';
  }

  function renderSpamSection(r){
    const s = r.spam;
    const isFail = s.verdict === 'fail';
    const badgeCls = s.verdict === 'pass' ? 'pass' : (isFail ? 'fail' : 'warn');
    const scoreTxt = s.score != null ? (num(s.score, 0).toFixed(1) + ' / ' + num(s.threshold, 5).toFixed(1)) : 'Busy';

    let body = '';
    if (s.busy) {
      body += '<div class="gr-banner warn" style="margin-top:12px"><strong>SpamAssassin worker was busy</strong><span>Our queued SpamAssassin worker was handling another message. Authentication, DNSBL, HTML clipping and link checks still completed. Click Start new test or wait a moment to re-score.</span></div>';
    }
    if (s.rules.length) {
      body += '<div class="gr-table-scroll"><table class="gr-table">' +
        '<thead><tr><th>Points</th><th>Rule</th><th>Plain-English explanation</th></tr></thead><tbody>' +
        s.rules.map(function(rule){
          const pts = num(rule.points, 0);
          const cls = pts > 0 ? 'bad' : (pts < 0 ? 'good' : '');
          return '<tr>' +
            '<td class="gr-pts ' + cls + '">' + (pts >= 0 ? '+' : '') + pts.toFixed(1) + '</td>' +
            '<td class="gr-mono">' + T.esc(rule.rule || '') + '</td>' +
            '<td>' + T.esc(rule.description || '') + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';
    } else if (!s.busy) {
      body += '<p class="lt-note">No positive spam rules were triggered on this message.</p>';
    }

    return '<details class="gr-acc"' + (s.verdict !== 'pass' || s.rules.length ? ' open' : '') + '>' +
      '<summary>' +
        '<span class="gr-acc-title"><span class="gr-acc-num">2</span><span>SpamAssassin Rule Breakdown</span></span>' +
        '<span class="gr-acc-right"><span class="lt-badge ' + badgeCls + '">' + T.esc(scoreTxt) + '</span><span class="gr-acc-chev" aria-hidden="true"></span></span>' +
      '</summary>' +
      '<div class="gr-acc-body">' +
        '<p class="lt-note">Lower scores are better. Most mail servers filter messages at ' + T.esc(num(s.threshold, 5).toFixed(1)) + ' or higher.</p>' +
        body +
      '</div>' +
    '</details>';
  }

  function renderDnsblSection(r){
    const b = r.dnsbl;
    const isListed = b.listedCount > 0;
    const badgeCls = isListed ? 'fail' : (b.totalChecked > 0 ? 'pass' : 'warn');
    const badgeTxt = isListed ? (b.listedCount + ' listed') : (b.totalChecked + ' clean');

    let tableHtml = '';
    if (b.listed.length) {
      tableHtml = '<div class="gr-table-scroll"><table class="gr-table">' +
        '<thead><tr><th>Blocklist</th><th>Zone</th><th>Category</th><th>Code</th><th>Matched</th></tr></thead><tbody>' +
        b.listed.map(function(item){
          return '<tr>' +
            '<td><strong>' + T.esc(item.name || '') + '</strong></td>' +
            '<td class="gr-mono">' + T.esc(item.zone || '') + '</td>' +
            '<td>' + T.esc(item.category || 'blocklist') + '</td>' +
            '<td class="gr-mono">' + T.esc(item.returnCode || '') + '</td>' +
            '<td class="gr-mono">' + T.esc(item.subject || '') + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';
    } else if (b.totalChecked > 0) {
      tableHtml = '<div class="gr-banner info" style="margin-top:12px"><strong>Clean across ' + T.esc(b.totalChecked) + ' live DNSBLs</strong><span>Neither your sending IP nor your From domain appeared on any checked IP or domain blocklist.</span></div>';
    } else {
      tableHtml = '<p class="lt-note">No public sending IP or domain was available to query against DNSBLs.</p>';
    }

    return '<details class="gr-acc"' + (isListed ? ' open' : '') + '>' +
      '<summary>' +
        '<span class="gr-acc-title"><span class="gr-acc-num">3</span><span>Blacklist Check (' + T.esc(b.totalChecked || 102) + ' Live DNSBLs)</span></span>' +
        '<span class="gr-acc-right"><span class="lt-badge ' + badgeCls + '">' + T.esc(badgeTxt) + '</span><span class="gr-acc-chev" aria-hidden="true"></span></span>' +
      '</summary>' +
      '<div class="gr-acc-body">' +
        '<div class="gr-clip-meta">' +
          '<div class="gr-mini-stat"><span>Checked IP</span><strong class="gr-mono">' + T.esc(b.checkedIp || 'None') + '</strong></div>' +
          '<div class="gr-mini-stat"><span>Clean / Listed</span><strong>' + T.esc(b.cleanCount) + ' clean / ' + T.esc(b.listedCount) + ' listed</strong></div>' +
          '<div class="gr-mini-stat"><span>Domains checked</span><strong class="gr-mono">' + T.esc(b.checkedDomains.join(', ') || 'None') + '</strong></div>' +
        '</div>' +
        tableHtml +
      '</div>' +
    '</details>';
  }

  function renderHtmlClipSection(r){
    const h = r.htmlCheck;
    const pct = Math.min(100, Math.max(0, num(h.percentOfLimit, 0)));
    const cls = h.clipped ? 'fail' : (h.percentOfLimit >= 85 ? 'warn' : 'pass');
    const badgeTxt = h.clipped ? 'Clipped in Gmail' : (formatBytesKb(h.htmlBytes) + ' / 102 KB');

    return '<details class="gr-acc"' + (h.clipped || h.percentOfLimit >= 85 ? ' open' : '') + '>' +
      '<summary>' +
        '<span class="gr-acc-title"><span class="gr-acc-num">4</span><span>Gmail 102 KB HTML Clipping Check</span></span>' +
        '<span class="gr-acc-right"><span class="lt-badge ' + cls + '">' + T.esc(badgeTxt) + '</span><span class="gr-acc-chev" aria-hidden="true"></span></span>' +
      '</summary>' +
      '<div class="gr-acc-body">' +
        '<div class="gr-clip-box">' +
          '<div class="gr-clip-head">' +
            '<span class="gr-clip-size">' + T.esc(formatBytesKb(h.htmlBytes)) + ' <small style="font-size:13px;font-weight:600;color:#5f6250">(' + T.esc(h.htmlBytes.toLocaleString()) + ' bytes)</small></span>' +
            '<span class="lt-badge ' + cls + '">' + T.esc(num(h.percentOfLimit, 0).toFixed(1)) + '% of 102 KB limit</span>' +
          '</div>' +
          '<div class="gr-clip-track" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100">' +
            '<div class="gr-clip-fill ' + cls + '" style="width:' + pct + '%"></div>' +
          '</div>' +
          (h.clipped ? '<p class="lt-note" style="color:#991b1b;font-weight:600">Your HTML exceeds Gmail\x27s 102 KB limit by ' + T.esc(h.bytesOverLimit.toLocaleString()) + ' bytes. Gmail will hide the bottom of your message, including unsubscribe links and tracking pixels.</p>' : '') +
          '<div class="gr-clip-meta">' +
            '<div class="gr-mini-stat"><span>Plain-text part</span><strong>' + (h.hasPlainText ? ('Present (' + T.esc(formatBytesKb(h.textBytes)) + ')') : 'Missing') + '</strong></div>' +
            '<div class="gr-mini-stat"><span>Text-to-HTML ratio</span><strong>' + T.esc(num(h.textToHtmlRatio, 0).toFixed(2)) + '</strong></div>' +
            '<div class="gr-mini-stat"><span>Gmail threshold</span><strong>102.0 KB (104,448 B)</strong></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</details>';
  }

  function renderLinksSection(r){
    const l = r.links;
    const hasIssues = l.brokenCount > 0 || l.insecureCount > 0 || l.shortenerCount > 0 || l.utmIssues.length > 0;
    const cls = l.brokenCount > 0 ? 'fail' : (hasIssues ? 'warn' : 'pass');
    const badgeTxt = l.brokenCount > 0
      ? (l.brokenCount + ' broken')
      : (l.utmIssues.length > 0 ? (l.utmIssues.length + ' UTM issues') : (l.checkedCount + ' checked'));

    let checkedHtml = '';
    if (l.checked.length) {
      checkedHtml = '<div class="gr-table-scroll"><table class="gr-table">' +
        '<thead><tr><th>Status</th><th>HTTP</th><th>URL</th></tr></thead><tbody>' +
        l.checked.map(function(item){
          const ok = Boolean(item.ok);
          const href = safeHttpUrl(item.url);
          const urlCell = href
            ? '<a href="' + T.esc(href) + '" target="_blank" rel="noopener nofollow" class="gr-mono">' + T.esc(item.url) + '</a>'
            : '<span class="gr-mono">' + T.esc(item.url || '') + '</span>';
          return '<tr>' +
            '<td><span class="lt-badge ' + (ok ? 'pass' : 'fail') + '">' + (ok ? 'OK' : 'Broken') + '</span></td>' +
            '<td class="gr-mono">' + T.esc(item.status || item.error || '-') + '</td>' +
            '<td>' + urlCell + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';
    } else {
      checkedHtml = '<p class="lt-note">No external HTTP/HTTPS links were found in the HTML body.</p>';
    }

    let utmHtml = '';
    if (l.utmIssues.length) {
      utmHtml = '<h3 style="margin:16px 0 6px;font-size:15px">UTM parameter issues</h3>' +
        '<div class="gr-table-scroll"><table class="gr-table">' +
        '<thead><tr><th>Parameter</th><th>Issue</th><th>URL</th></tr></thead><tbody>' +
        l.utmIssues.map(function(u){
          return '<tr>' +
            '<td class="gr-mono">' + T.esc(u.param || '') + '</td>' +
            '<td>' + T.esc(u.detail || u.issue || '') + '</td>' +
            '<td class="gr-mono">' + T.esc(u.url || '') + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';
    }

    return '<details class="gr-acc"' + (hasIssues ? ' open' : '') + '>' +
      '<summary>' +
        '<span class="gr-acc-title"><span class="gr-acc-num">5</span><span>Links and UTM Pre-Flight Check</span></span>' +
        '<span class="gr-acc-right"><span class="lt-badge ' + cls + '">' + T.esc(badgeTxt) + '</span><span class="gr-acc-chev" aria-hidden="true"></span></span>' +
      '</summary>' +
      '<div class="gr-acc-body">' +
        '<div class="gr-clip-meta">' +
          '<div class="gr-mini-stat"><span>Links checked</span><strong>' + T.esc(l.checkedCount) + ' / ' + T.esc(l.totalFound) + ' found</strong></div>' +
          '<div class="gr-mini-stat"><span>Broken / Insecure</span><strong>' + T.esc(l.brokenCount) + ' broken / ' + T.esc(l.insecureCount) + ' HTTP</strong></div>' +
          '<div class="gr-mini-stat"><span>Shorteners / UTM issues</span><strong>' + T.esc(l.shortenerCount) + ' / ' + T.esc(l.utmIssues.length) + '</strong></div>' +
        '</div>' +
        checkedHtml +
        utmHtml +
      '</div>' +
    '</details>';
  }

  function renderContextualCta(r){
    const items = r.ctas.slice(0, 4);
    if (!items.length) {
      return '<div class="gr-cta-box">' +
        '<h3>Your test message passed our core deliverability checks</h3>' +
        '<p class="gr-cta-sub">Want help scaling outbound volume while keeping SPF, DKIM, DMARC and inbox placement clean?</p>' +
        '<div class="gr-cta-actions">' +
          '<a class="gr-cta-btn" href="' + INLINE_CTA_URL + '" target="_blank" rel="noopener" data-cta="inline">Book a 30-minute call</a>' +
          '<span class="gr-cta-sub">Thirty minutes with the founder, no pitch deck.</span>' +
        '</div>' +
      '</div>';
    }
    return '<div class="gr-cta-box">' +
      '<h3>Fix these failing checks before your next campaign</h3>' +
      '<ul class="gr-cta-list">' +
        items.map(function(c){
          return '<li><strong>' + T.esc(c.headline || '') + '</strong>' + T.esc(c.reason || '') + '</li>';
        }).join('') +
      '</ul>' +
      '<div class="gr-cta-actions">' +
        '<a class="gr-cta-btn" href="' + INLINE_CTA_URL + '" target="_blank" rel="noopener" data-cta="inline">Book a 30-minute fix call</a>' +
        '<span class="gr-cta-sub">Live review of your DNS, sending setup and campaign readiness.</span>' +
      '</div>' +
    '</div>';
  }

  function renderReport(r){
    lastNormalized = r;
    const subItems = [
      { label: 'Auth', val: r.subScores.auth },
      { label: 'Spam', val: r.subScores.spam },
      { label: 'Reputation', val: r.subScores.reputation },
      { label: 'HTML Size', val: r.subScores.content },
      { label: 'Links', val: r.subScores.links }
    ];

    const sharedBanner = r.isShared
      ? '<div class="gr-report-bar">' +
          '<span><strong>Shared deliverability report</strong>' + (r.reportId ? (' (ID: ' + T.esc(r.reportId) + ')') : '') + '</span>' +
          '<button type="button" class="lt-btn-sm lt-btn-primary" id="gr-run-own">Run your own free test</button>' +
        '</div>'
      : '';

    const metaParts = [];
    if (r.from) metaParts.push('From: ' + r.from);
    else if (r.fromDomain) metaParts.push('Domain: ' + r.fromDomain);
    if (r.subject) metaParts.push('Subject: ' + r.subject);
    if (r.createdAt) {
      const dt = new Date(r.createdAt);
      if (!Number.isNaN(dt.getTime())) metaParts.push('Checked: ' + dt.toLocaleString());
    }

    const heroHtml =
      '<div class="gr-hero-card">' +
        '<div class="gr-hero-top">' +
          '<div class="gr-grade-tile ' + gradeTileClass(r.grade, r.score) + '" aria-label="Grade ' + T.esc(r.grade) + '">' +
            '<span class="gr-grade-letter">' + T.esc(r.grade) + '</span>' +
            '<span class="gr-grade-sub">Grade</span>' +
          '</div>' +
          '<div class="gr-hero-meta">' +
            '<div class="gr-hero-title-row">' +
              '<span class="gr-hero-score">' + T.esc(r.score) + ' <small>/ 100 Inbox Readiness</small></span>' +
              '<span class="lt-badge ' + subBarClass(r.score) + '">' + (r.score >= 85 ? 'Inbox ready' : (r.score >= 65 ? 'Needs fixes' : 'High spam risk')) + '</span>' +
            '</div>' +
            (metaParts.length ? '<p class="gr-meta-line">' + T.esc(metaParts.join(' | ')) + '</p>' : '') +
          '</div>' +
        '</div>' +
        (r.hasSubScores ? (
          '<div class="gr-subscores">' +
            subItems.map(function(s){
              const v = Math.max(0, Math.min(100, num(s.val, 0)));
              return '<div class="gr-sub">' +
                '<div class="gr-sub-label"><span>' + T.esc(s.label) + '</span><span class="gr-sub-val">' + T.esc(v) + '</span></div>' +
                '<div class="gr-bar"><div class="gr-bar-fill ' + subBarClass(v) + '" style="width:' + v + '%"></div></div>' +
              '</div>';
            }).join('') +
          '</div>'
        ) : '') +
        '<div class="gr-share-row">' +
          '<div class="gr-share-url" id="gr-share-url">' + T.esc(r.shareUrl) + '</div>' +
          '<div class="gr-btn-group">' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="gr-copy-link">Copy share link</button>' +
            '<button type="button" class="lt-btn-sm" id="gr-copy-summary">Copy summary</button>' +
            '<button type="button" class="lt-btn-sm" id="gr-dl-png">Download PNG</button>' +
            '<button type="button" class="lt-btn-sm" id="gr-start-again">Start new test</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    out.innerHTML =
      '<div class="gr-stack">' +
        sharedBanner +
        heroHtml +
        renderAuthSection(r) +
        renderSpamSection(r) +
        renderDnsblSection(r) +
        renderHtmlClipSection(r) +
        renderLinksSection(r) +
        renderContextualCta(r) +
      '</div>';

    const copyLinkBtn = d.getElementById('gr-copy-link');
    if (copyLinkBtn) copyLinkBtn.addEventListener('click', function(){ T.copyText(r.shareUrl, copyLinkBtn, 'Link copied'); });
    const copySumBtn = d.getElementById('gr-copy-summary');
    if (copySumBtn) copySumBtn.addEventListener('click', function(){ T.copyText(buildSummaryText(r), copySumBtn, 'Summary copied'); });
    const dlPngBtn = d.getElementById('gr-dl-png');
    if (dlPngBtn) dlPngBtn.addEventListener('click', function(){ downloadScoreCardPng(r); });
    const againBtn = d.getElementById('gr-start-again');
    if (againBtn) againBtn.addEventListener('click', startSession);
    const runOwnBtn = d.getElementById('gr-run-own');
    if (runOwnBtn) runOwnBtn.addEventListener('click', startSession);

    out.querySelectorAll('[data-copy-dns-host]').forEach(function(btn){
      btn.addEventListener('click', function(){
        const idx = num(btn.getAttribute('data-copy-dns-host'), -1);
        const fix = r.dnsFixes[idx];
        if (fix && fix.host) T.copyText(fix.host, btn, 'Host copied');
      });
    });
    out.querySelectorAll('[data-copy-dns-val]').forEach(function(btn){
      btn.addEventListener('click', function(){
        const idx = num(btn.getAttribute('data-copy-dns-val'), -1);
        const fix = r.dnsFixes[idx];
        if (fix && fix.value) T.copyText(fix.value, btn, 'Value copied');
      });
    });

    if (live) live.textContent = 'Deliverability report ready. Grade ' + r.grade + ', score ' + r.score + ' out of 100.';
  }

  function scheduleNextPoll(){
    if (!session) return;
    if (Date.now() - pollStartedAt >= MAX_POLL_MS) {
      if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
      const st = d.getElementById('st-status-text');
      if (st) st.textContent = 'Auto-polling paused after 5 minutes. Click Check now if you just sent your email.';
      const spinner = out.querySelector('.lt-spinner');
      if (spinner) spinner.style.display = 'none';
      return;
    }
    const delay = nextPollDelayMs(pollCount);
    const st = d.getElementById('st-status-text');
    if (st && pollCount > 0) {
      st.textContent = 'Waiting for your test email... Checking every ' + Math.round(delay / 1000) + ' seconds.';
    }
    pollTimer = setTimeout(function(){ checkResult(false); }, delay);
  }

  async function checkResult(manual){
    if (!session || isChecking) return;
    isChecking = true;
    const st = d.getElementById('st-status-text');
    if (manual && st) st.textContent = 'Checking server now...';
    try {
      const data = await apiFetch(resolvePollUrl(session), { timeoutMs: 20000 });
      pollCount++;
      const status = String(data.status || '').toLowerCase();
      if (status === 'completed' || status === 'ready' || data.grade || data.score != null || data.spamScore != null) {
        clearTimers();
        const normalized = normalizeReport(data, false);
        if (normalized.reportId && w.history && w.history.replaceState) {
          try { w.history.replaceState(null, '', '?report=' + encodeURIComponent(normalized.reportId)); } catch(_) {}
        }
        renderReport(normalized);
        return;
      }
      if (status === 'expired') {
        clearTimers();
        renderErrorBanner({ status: 410, message: 'This test session expired.' }, null);
        return;
      }
      scheduleNextPoll();
    } catch (err) {
      if (err && (err.status === 404 || err.status === 410)) {
        clearTimers();
        renderErrorBanner(err, null);
        return;
      }
      if (st) {
        st.textContent = err && err.status === 503
          ? 'Server busy right now. Retrying automatically...'
          : ('Check error: ' + ((err && err.message) || 'retrying...'));
      }
      pollCount++;
      scheduleNextPoll();
    } finally {
      isChecking = false;
    }
  }

  async function startSession(){
    clearTimers();
    if (w.history && w.history.replaceState && w.location.search.indexOf('report=') >= 0) {
      try { w.history.replaceState(null, '', w.location.pathname); } catch(_) {}
    }
    if (startBtn) {
      startBtn.disabled = true;
      startBtn.textContent = 'Generating...';
    }
    out.innerHTML = '<div class="lt-card"><div class="lt-loading"><span class="lt-spinner" aria-hidden="true"></span><span>Generating a fresh one-time test address...</span></div></div>';
    try {
      const data = await apiFetch(API_BASE + '/api/spam-test/session', { method: 'POST', timeoutMs: 20000 });
      session = data;
      pollStartedAt = Date.now();
      pollCount = 0;
      renderWaiting(session);
      scheduleNextPoll();
      if (live) live.textContent = 'Test email address generated: ' + session.address;
    } catch (err) {
      renderErrorBanner(err, startSession);
    } finally {
      if (startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = 'Generate test email address';
      }
    }
  }

  async function loadSharedReport(reportId){
    clearTimers();
    out.innerHTML = '<div class="lt-card"><div class="lt-loading"><span class="lt-spinner" aria-hidden="true"></span><span>Loading shared deliverability report...</span></div></div>';
    try {
      const data = await apiFetch(API_BASE + '/api/spam-test/report/' + encodeURIComponent(reportId.toLowerCase()), { timeoutMs: 20000 });
      renderReport(normalizeReport(data, true));
    } catch (err) {
      renderErrorBanner(err, function(){ loadSharedReport(reportId); });
    }
  }

  if (startBtn) {
    startBtn.addEventListener('click', startSession);
  }

  // Auto-load ?report=<id> if present
  try {
    const params = new URLSearchParams(w.location.search || '');
    const repId = (params.get('report') || '').trim();
    if (repId) {
      if (REPORT_ID_RE.test(repId)) {
        loadSharedReport(repId);
      } else {
        renderErrorBanner({ status: 404, message: 'Invalid report ID format.' }, null);
      }
    }
  } catch(_) {}
})(window, document);
