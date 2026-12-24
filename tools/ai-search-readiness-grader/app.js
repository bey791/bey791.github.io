(function(w, d){
  'use strict';
  const LT = w.BeLeadedLiveTools;
  const SC = w.BeLeadedShareCard;
  const form = d.getElementById('ai-form');
  const dInput = d.getElementById('ai-domain');
  const vsInput = d.getElementById('ai-vs');
  const errEl = d.getElementById('lt-err');
  const outEl = d.getElementById('lt-out');
  const liveEl = d.getElementById('lt-live');
  const recentEl = d.getElementById('lt-recent');

  function normBotStatus(val){
    const s = String(val || '').toLowerCase().trim();
    if (s === 'allowed' || s === 'allow' || s === 'pass' || s === 'open' || s === 'true') return 'allowed';
    if (s === 'blocked' || s === 'disallow' || s === 'disallowed' || s === 'fail' || s === 'false') return 'blocked';
    return 'no_rule';
  }

  function normalizeOne(raw, fallbackDomain){
    const domain = raw.domain || fallbackDomain;
    const weights = raw.weights || { aiBotAccess: 40, llmsTxt: 15, jsonLd: 20, crawlHygiene: 25 };
    const breakdown = raw.breakdown || { aiBotAccess: 0, llmsTxt: 0, jsonLd: 0, crawlHygiene: 0 };

    const categories = [
      { label: 'AI bot access', score: Number(breakdown.aiBotAccess || 0), max: Number(weights.aiBotAccess || 40) },
      { label: 'llms.txt', score: Number(breakdown.llmsTxt || 0), max: Number(weights.llmsTxt || 15) },
      { label: 'JSON-LD schema', score: Number(breakdown.jsonLd || 0), max: Number(weights.jsonLd || 20) },
      { label: 'Crawl hygiene', score: Number(breakdown.crawlHygiene || 0), max: Number(weights.crawlHygiene || 25) }
    ];

    const allCrawlers = [].concat(raw.aiCrawlers || [], raw.otherCrawlers || []);
    const bots = allCrawlers.map(function(b){
      return {
        name: b.bot || b.name || 'Bot',
        status: normBotStatus(b.status),
        rule: b.rule || '',
        group: b.group || ''
      };
    });

    const llms = raw.llmsTxt || {};
    const jsonLd = raw.jsonLd || { count: 0, types: [], valid: false };
    const hygiene = raw.crawlHygiene || {};
    const checklist = Array.isArray(raw.checklist) ? raw.checklist : [];

    const unreachable = raw.reachable === false || raw.status === 'site_unreachable' || (raw.score === null && raw.grade === 'N/A');
    return {
      domain: domain,
      unreachable: unreachable,
      unreachableReason: raw.unreachableReason || '',
      score: unreachable ? null : Math.max(0, Math.min(100, Math.round(Number(raw.score || 0)))),
      grade: unreachable ? (raw.grade || 'N/A') : (raw.grade || 'F'),
      categories: categories,
      bots: bots,
      robotsTxt: raw.robotsTxt || {},
      llmsTxt: llms,
      jsonLd: jsonLd,
      crawlHygiene: hygiene,
      checklist: checklist,
      checklistText: raw.checklistText || '',
      summary: raw.summary || ''
    };
  }

  function buildDevChecklist(item){
    if (item.unreachable) {
      return '# AI Search Readiness: ' + item.domain + ' (not scored: site unreachable)\n\n' +
        (item.checklistText || 'Site blocked or did not answer automated checks, so it could not be scored.') +
        '\n\nChecked at https://www.beleaded.com/tools/ai-search-readiness-grader/?d=' + encodeURIComponent(item.domain);
    }
    if (item.checklistText) {
      return '# AI Search Readiness Dev Fix Checklist: ' + item.domain + ' (Grade ' + item.grade + ', ' + item.score + '/100)\n\n' +
        item.checklistText +
        '\n\nChecked at https://www.beleaded.com/tools/ai-search-readiness-grader/?d=' + encodeURIComponent(item.domain);
    }
    const lines = ['# AI Search Readiness Dev Fix Checklist: ' + item.domain + ' (Grade ' + item.grade + ', ' + item.score + '/100)', ''];
    if (!item.checklist.length) {
      lines.push('- [x] No fixes needed from the public signals checked.');
    } else {
      item.checklist.forEach(function(fx){
        lines.push('- [ ] [' + (fx.area || 'fix') + '] ' + (fx.item || fx));
      });
    }
    lines.push('', 'Checked at https://www.beleaded.com/tools/ai-search-readiness-grader/?d=' + encodeURIComponent(item.domain));
    return lines.join('\n');
  }

  function resolveHeadToHeadWinner(primary, rival, headToHead){
    if (primary.unreachable || rival.unreachable) return null;
    if (headToHead && headToHead.winner) {
      return headToHead.winner === 'tie' ? 'Tie' : headToHead.winner;
    }
    return primary.score > rival.score ? primary.domain : rival.score > primary.score ? rival.domain : 'Tie';
  }

  function buildSlackSummary(primary, rival, headToHead){
    const lines = [];
    const label = function(it){ return it.unreachable ? '*not scored (site unreachable)*' : '*' + it.score + '/100 (Grade ' + it.grade + ')*'; };
    if (rival) {
      const resolved = resolveHeadToHeadWinner(primary, rival, headToHead);
      const winner = resolved == null ? 'none (a site could not be checked)' : resolved;
      lines.push('*AI Search Readiness Head-to-Head: ' + primary.domain + ' vs ' + rival.domain + '*');
      lines.push(primary.domain + ': ' + label(primary));
      lines.push(rival.domain + ': ' + label(rival));
      lines.push('Winner: *' + winner + '*');
      lines.push('Permalink: https://www.beleaded.com/tools/ai-search-readiness-grader/?d=' + encodeURIComponent(primary.domain) + '&vs=' + encodeURIComponent(rival.domain));
    } else {
      const blocked = primary.bots.filter(function(b){ return b.status === 'blocked'; }).map(function(b){ return b.name; });
      lines.push(primary.unreachable ? '*AI Search Readiness: ' + primary.domain + ' -> not scored (site unreachable)*' : '*AI Search Readiness: ' + primary.domain + ' -> ' + primary.score + '/100 (Grade ' + primary.grade + ')*');
      if (primary.summary) lines.push(primary.summary);
      else {
        lines.push('Blocked AI crawlers: ' + (blocked.length ? blocked.join(', ') : 'None'));
        lines.push('llms.txt: ' + (primary.llmsTxt.present ? 'Present' : 'Missing') + ' | JSON-LD: ' + (primary.jsonLd.count ? primary.jsonLd.types.join(', ') : 'None'));
      }
      lines.push('Permalink: https://www.beleaded.com/tools/ai-search-readiness-grader/?d=' + encodeURIComponent(primary.domain));
    }
    return lines.join('\n');
  }

  function reasonText(item){
    const r = String(item.unreachableReason || '');
    const httpMatch = r.match(/^http[_-]?(\d{3})\b/i);
    if (httpMatch) return 'HTTP ' + httpMatch[1];
    if (/timeout|abort/i.test(r)) return 'the request timed out';
    if (r) return r.replace(/_/g, ' ');
    return 'blocked or timed out';
  }

  function unreachableNote(item){
    return LT.esc(item.domain) + ' blocked or did not answer our automated checks (' + LT.esc(reasonText(item)) + '), so it could not be scored. This is not a grade: the site may work normally for real visitors and AI crawlers.';
  }

  function renderUnreachableSingle(item){
    const fixHtml = item.checklist.length
      ? '<ul class="lt-list">' + item.checklist.map(function(fx){
          const area = fx.area ? '<span class="lt-badge warn" style="margin-right:8px">' + LT.esc(fx.area) + '</span>' : '';
          return '<li>' + area + LT.esc(fx.item || fx) + '</li>';
        }).join('') + '</ul>'
      : '';
    return '<div class="lt-card">' +
        '<div class="lt-score-hero">' +
          '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">' +
            '<span class="w2-grade" style="background:#ECEEE3;color:#3F4436">N/A</span>' +
            '<div><h2 style="margin:0">' + LT.esc(item.domain) + '</h2><div class="lt-score-sub"><strong>Not scored: site unreachable</strong></div></div>' +
          '</div>' +
        '</div>' +
        '<div class="lt-banner warn" style="margin-top:16px"><div><strong>This site blocked our automated checks</strong><p>' + unreachableNote(item) + ' Try again in a few minutes, or check the site\'s robots.txt and homepage directly.</p></div></div>' +
      '</div>' +
      (fixHtml ? '<div class="lt-card"><div class="lt-head"><h3>What happened</h3></div>' + fixHtml + '</div>' : '');
  }

  function renderBotBadge(status){
    if (status === 'allowed') return '<span class="lt-badge pass">Allowed</span>';
    if (status === 'blocked') return '<span class="lt-badge fail">Blocked</span>';
    return '<span class="lt-badge neutral">No rule</span>';
  }

  function renderSingleCard(item){
    if (item.unreachable) return renderUnreachableSingle(item);
    const st = item.score >= 80 ? 'pass' : item.score >= 55 ? 'warn' : 'fail';
    const catHtml = item.categories.map(function(c){
      const pct = c.max > 0 ? Math.round((c.score / c.max) * 100) : 0;
      const cst = pct >= 80 ? 'pass' : pct >= 50 ? 'warn' : 'fail';
      return '<div class="w2-sig">' +
        '<div class="w2-sig-head"><strong>' + LT.esc(c.label) + '</strong><span class="lt-badge ' + cst + '">' + c.score + '/' + c.max + '</span></div>' +
        '<div class="w2-bar-track"><div class="w2-bar-fill ' + cst + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('');

    const botHtml = item.bots.map(function(b){
      return '<div class="w2-bot"><span class="w2-bot-name">' + LT.esc(b.name) + '</span>' + renderBotBadge(b.status) + '</div>';
    }).join('');

    const fixHtml = item.checklist.length
      ? '<ul class="lt-list">' + item.checklist.map(function(fx){
          const area = fx.area ? '<span class="lt-badge warn" style="margin-right:8px">' + LT.esc(fx.area) + '</span>' : '';
          return '<li>' + area + LT.esc(fx.item || fx) + '</li>';
        }).join('') + '</ul>'
      : '<div class="lt-banner pass"><div><strong>All checked public signals passed</strong><p>No fixes needed from the public files checked.</p></div></div>';

    const llmsDetail = item.llmsTxt.present
      ? 'Present (' + (item.llmsTxt.headings || 0) + ' headings, ' + (item.llmsTxt.links || 0) + ' links)'
      : 'Not found (HTTP ' + (item.llmsTxt.status || 404) + ')';
    const jsonLdDetail = item.jsonLd.count
      ? item.jsonLd.count + ' block(s): ' + (item.jsonLd.types || []).slice(0, 6).join(', ')
      : 'None found';
    const hyg = item.crawlHygiene;

    return '<div class="lt-card">' +
        '<div class="lt-score-hero">' +
          '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">' +
            '<span class="w2-grade ' + st + '">' + LT.esc(item.grade) + '</span>' +
            '<div><h2 style="margin:0">' + LT.esc(item.domain) + '</h2><div class="lt-score-sub">Score: <strong>' + item.score + '/100</strong> · ' + LT.esc(item.summary || 'Based only on public files.') + '</div></div>' +
          '</div>' +
        '</div>' +
        '<div class="w2-sig-grid" style="margin-top:16px">' + catHtml + '</div>' +
      '</div>' +
      '<div class="lt-card">' +
        '<div class="lt-head"><h3>AI crawler access matrix (robots.txt)</h3><span class="lt-badge neutral">' + item.bots.length + ' crawlers checked</span></div>' +
        '<div class="w2-bot-grid">' + botHtml + '</div>' +
      '</div>' +
      '<div class="lt-card">' +
        '<div class="lt-head"><h3>Public file and schema signals</h3></div>' +
        '<div class="lt-kv-grid">' +
          '<div class="lt-kv"><p class="lt-kv-k">/llms.txt</p><p class="lt-kv-v">' + LT.esc(llmsDetail) + '</p></div>' +
          '<div class="lt-kv"><p class="lt-kv-k">JSON-LD schema</p><p class="lt-kv-v">' + LT.esc(jsonLdDetail) + '</p></div>' +
          '<div class="lt-kv"><p class="lt-kv-k">HTTPS &amp; canonical</p><p class="lt-kv-v">' + (hyg.https ? 'HTTPS OK' : 'No HTTPS') + ' · ' + (hyg.canonicalPresent ? 'Canonical OK' : 'Missing canonical') + '</p></div>' +
          '<div class="lt-kv"><p class="lt-kv-k">Sitemap &amp; H1</p><p class="lt-kv-v">' + (hyg.sitemapReachable ? 'Sitemap OK' : 'No sitemap') + ' · ' + (hyg.h1Present ? 'H1 (' + (Number(hyg.h1Count) || 0) + ')' : 'Missing H1') + '</p></div>' +
        '</div>' +
      '</div>' +
      '<div class="lt-card">' +
        '<div class="lt-head"><h3>Dev fix checklist</h3><span class="lt-badge ' + (item.checklist.length ? 'warn' : 'pass') + '">' + item.checklist.length + ' item' + (item.checklist.length === 1 ? '' : 's') + '</span></div>' +
        fixHtml +
      '</div>';
  }

  function renderHeadToHead(a, b, headToHead){
    const anyUnreachable = a.unreachable || b.unreachable;
    const winner = resolveHeadToHeadWinner(a, b, headToHead);

    const allBotNames = Array.from(new Set(a.bots.map(function(x){ return x.name; }).concat(b.bots.map(function(x){ return x.name; }))));
    const mapA = {}; a.bots.forEach(function(x){ mapA[x.name] = x.status; });
    const mapB = {}; b.bots.forEach(function(x){ mapB[x.name] = x.status; });

    const rows = allBotNames.map(function(name){
      return '<tr><td class="mono">' + LT.esc(name) + '</td><td>' + renderBotBadge(mapA[name] || 'no_rule') + '</td><td>' + renderBotBadge(mapB[name] || 'no_rule') + '</td></tr>';
    }).join('');

    const col = function(item){
      if (item.unreachable) {
        return '<div class="lt-card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">' +
            '<h3 style="margin:0;word-break:break-word">' + LT.esc(item.domain) + '</h3>' +
            '<span class="w2-grade" style="background:#ECEEE3;color:#3F4436">N/A</span>' +
          '</div>' +
          '<p class="lt-stat-val" style="margin-bottom:12px">Not scored</p>' +
          '<div class="lt-banner warn"><div><strong>Site unreachable</strong><p>' + unreachableNote(item) + '</p></div></div>' +
        '</div>';
      }
      const st = item.score >= 80 ? 'pass' : item.score >= 55 ? 'warn' : 'fail';
      return '<div class="lt-card">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">' +
          '<h3 style="margin:0;word-break:break-word">' + LT.esc(item.domain) + '</h3>' +
          '<span class="w2-grade ' + st + '">' + LT.esc(item.grade) + '</span>' +
        '</div>' +
        '<p class="lt-stat-val" style="margin-bottom:12px">' + item.score + '<span style="font-size:1rem;color:var(--ink-3)">/100</span></p>' +
        item.categories.map(function(c){
          const pct = c.max > 0 ? Math.round((c.score / c.max) * 100) : 0;
          const cst = pct >= 80 ? 'pass' : pct >= 50 ? 'warn' : 'fail';
          return '<div style="margin-bottom:10px"><div class="w2-sig-head"><strong>' + LT.esc(c.label) + '</strong><span>' + c.score + '/' + c.max + '</span></div>' +
            '<div class="w2-bar-track"><div class="w2-bar-fill ' + cst + '" style="width:' + pct + '%"></div></div></div>';
        }).join('') +
      '</div>';
    };

    return '<div class="lt-card">' +
        '<div class="lt-head">' +
          '<h2>Head-to-head: ' + LT.esc(a.domain) + ' vs ' + LT.esc(b.domain) + '</h2>' +
          '<span class="w2-h2h-winner"' + (anyUnreachable ? ' style="background:#ECEEE3;color:#3F4436;white-space:normal;text-align:center"' : '') + '>' + (anyUnreachable ? 'No winner: a site could not be checked' : winner === 'Tie' ? 'Tie' : 'Winner: ' + LT.esc(winner)) + '</span>' +
        '</div>' +
        '<div class="lt-grid-2">' + col(a) + col(b) + '</div>' +
      '</div>' +
      (anyUnreachable ? '' : '<div class="lt-card">' +
        '<div class="lt-head"><h3>Side-by-side AI crawler matrix</h3></div>' +
        '<div class="lt-table-wrap"><table class="lt-table"><thead><tr><th>Crawler</th><th>' + LT.esc(a.domain) + '</th><th>' + LT.esc(b.domain) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '</div>') +
      '<div class="lt-card">' +
        '<div class="lt-head"><h3>' + (a.unreachable ? 'What happened with ' : 'Dev fix checklist for ') + LT.esc(a.domain) + '</h3></div>' +
        (a.checklist.length
          ? '<ul class="lt-list">' + a.checklist.map(function(fx){ return '<li>' + LT.esc(fx.item || fx) + '</li>'; }).join('') + '</ul>'
          : '<p class="lt-note">' + (a.unreachable ? LT.esc(a.domain) + ' could not be checked, so there is no scored checklist.' : 'No fixes needed on ' + LT.esc(a.domain) + ' from the public signals checked.') + '</p>') +
      '</div>';
  }

  function renderOutput(primary, rival, headToHead){
    const canvas = SC.renderAiReadinessCard(primary, rival);
    w.__lastAiCanvas = canvas;
    const permalink = 'https://www.beleaded.com/tools/ai-search-readiness-grader/?d=' + encodeURIComponent(primary.domain) + (rival ? '&vs=' + encodeURIComponent(rival.domain) : '');

    outEl.innerHTML =
      '<div class="lt-wrap">' +
        (rival ? renderHeadToHead(primary, rival, headToHead) : renderSingleCard(primary)) +
        '<div class="lt-card">' +
          '<div class="lt-head"><h3>Share or hand off to engineering</h3></div>' +
          '<div class="w2-share-bar" style="border-top:0;margin-top:0;padding-top:0">' +
            '<button type="button" class="lt-btn-sm lt-btn-primary" id="btn-dl-png">Download Scorecard (1200x630 PNG)</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-img">Copy Image</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-checklist">Copy Dev Fix Checklist</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-slack">Copy for Slack</button>' +
            '<button type="button" class="lt-btn-sm" id="btn-copy-link">Copy Permalink</button>' +
          '</div>' +
          '<p class="lt-note">Reports only what public files show right now. A high grade does not guarantee ranking or citation in ChatGPT, Perplexity or Claude.</p>' +
        '</div>' +
        '<div class="w2-cta-inline">' +
          '<p>Need help fixing AI crawler access, llms.txt and structured data across your site? See our <a href="/ai-seo-agency/">AI SEO agency</a> service.</p>' +
          '<a class="lt-btn-sm lt-btn-primary" href="https://calendly.com/ahmad-beleaded/30min?utm_source=beleaded&amp;utm_medium=site&amp;utm_campaign=inline&amp;utm_content=tools-ai-search-readiness-grader" target="_blank" rel="noopener" data-cta="inline">Book a 30-minute call</a>' +
        '</div>' +
      '</div>';

    d.getElementById('btn-dl-png').addEventListener('click', function(){
      SC.downloadCanvasPng(canvas, 'ai-readiness-' + primary.domain + (rival ? '-vs-' + rival.domain : '') + '.png');
    });
    d.getElementById('btn-copy-img').addEventListener('click', function(){
      SC.copyCanvasImage(canvas, this);
    });
    d.getElementById('btn-copy-checklist').addEventListener('click', function(){
      LT.copyText(buildDevChecklist(primary), this, 'Checklist copied');
    });
    d.getElementById('btn-copy-slack').addEventListener('click', function(){
      LT.copyText(buildSlackSummary(primary, rival, headToHead), this, 'Copied for Slack');
    });
    d.getElementById('btn-copy-link').addEventListener('click', function(){
      LT.copyText(permalink, this, 'Link copied');
    });

    liveEl.textContent = rival
      ? 'Compared ' + primary.domain + ' (' + (primary.unreachable ? 'not scored' : primary.score) + ') vs ' + rival.domain + ' (' + (rival.unreachable ? 'not scored' : rival.score) + ').'
      : primary.unreachable ? 'Checked ' + primary.domain + '. Not scored: the site blocked or did not answer automated checks.'
      : 'Checked ' + primary.domain + '. Score ' + primary.score + ' out of 100, grade ' + primary.grade + '.';
    SC.fireToolCheck('ai-search-readiness-grader', { mode: rival ? 'head-to-head' : 'single' });
  }

  async function runCheck(domainRaw, vsRaw, pushQuery){
    errEl.hidden = true;
    const domain = LT.cleanTarget(domainRaw);
    const vs = LT.cleanTarget(vsRaw);
    if (!domain || !LT.isDomain(domain)) {
      errEl.textContent = 'Enter a valid public domain name, like beleaded.com.';
      errEl.hidden = false;
      return;
    }
    if (vs && !LT.isDomain(vs)) {
      errEl.textContent = 'Enter a valid competitor domain name, or leave the second field blank.';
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
    LT.renderLoading(outEl, vs ? 'Checking ' + domain + ' vs ' + vs + ' (robots.txt, llms.txt, JSON-LD)...' : 'Checking ' + domain + ' (robots.txt, llms.txt, JSON-LD)...');

    try {
      const url = LT.API_BASE + '/api/ai-readiness?domain=' + encodeURIComponent(domain) + (vs ? '&vs=' + encodeURIComponent(vs) : '');
      const data = await LT.fetchJson(url, { timeoutMs: 14000 });
      const primary = normalizeOne(data, domain);
      const rival = vs && data.vs ? normalizeOne(data.vs, vs) : null;
      renderOutput(primary, rival, data.headToHead || null);
    } catch (err) {
      const msg = (err && err.message) ? err.message : 'Could not complete the AI readiness check.';
      const friendly = /rate_limited|too many|429/i.test(msg) ? 'Rate limit reached. Wait a minute and try again.' : /busy|503/i.test(msg) ? 'The lookup server is busy right now. Wait a few seconds and try again.' : msg;
      LT.renderError(outEl, friendly);
      liveEl.textContent = 'Check failed: ' + msg;
    }
  }

  const recent = LT.createRecent('bl_recent_ai_readiness', recentEl, function(val){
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
