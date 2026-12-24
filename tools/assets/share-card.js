(function(w, d){
  'use strict';

  const W = 1200;
  const H = 630;
  const FONT_SANS = 'Outfit, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const FONT_HEAD = '"Bricolage Grotesque", Outfit, -apple-system, sans-serif';
  const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  const C = {
    bg: '#FBFCF8',
    card: '#FFFFFF',
    subtle: '#F5F7EE',
    line: '#E2E4D8',
    ink: '#111204',
    ink2: '#3D4030',
    ink3: '#5F6250',
    lime: '#C9F269',
    passBg: '#E6F7CC',
    passInk: '#2B4A00',
    warnBg: '#FFF0C2',
    warnInk: '#5C4300',
    failBg: '#FCE3DA',
    failInk: '#8A2E16',
    neutralBg: '#EEF0E6',
    neutralInk: '#3D4030'
  };

  function statusColors(status){
    if (status === 'pass' || status === 'allowed' || status === 'low') return { bg: C.passBg, ink: C.passInk, bar: '#4E8C00' };
    if (status === 'warn' || status === 'medium' || status === 'no_rule') return { bg: C.warnBg, ink: C.warnInk, bar: '#B88200' };
    if (status === 'fail' || status === 'blocked' || status === 'high') return { bg: C.failBg, ink: C.failInk, bar: '#C84422' };
    return { bg: C.neutralBg, ink: C.neutralInk, bar: '#7D826E' };
  }

  function roundRect(ctx, x, y, w, h, r){
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawPill(ctx, x, y, text, bg, fg, fontSize){
    const fs = fontSize || 15;
    ctx.font = '700 ' + fs + 'px ' + FONT_SANS;
    const tw = ctx.measureText(text).width;
    const pw = tw + 24;
    const ph = fs + 14;
    roundRect(ctx, x, y, pw, ph, ph / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 12, y + ph / 2 + 0.5);
    return pw;
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines){
    const words = String(text || '').split(/\s+/);
    let line = '';
    let lines = [];
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      let last = lines[maxLines - 1];
      while (last.length > 3 && ctx.measureText(last + '...').width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = last.replace(/[.,;:\s]+$/, '') + '...';
    }
    lines.forEach(function(l, idx){
      ctx.fillText(l, x, y + idx * lineHeight);
    });
    return y + lines.length * lineHeight;
  }

  function createFrame(toolLabel, watermarkPath){
    const canvas = d.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle lime corner accent
    ctx.fillStyle = C.lime;
    ctx.fillRect(0, 0, W, 10);

    // Main outer card
    roundRect(ctx, 32, 30, W - 64, H - 60, 20);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header row
    drawPill(ctx, 60, 52, 'BE LEADED', C.ink, C.lime, 14);
    ctx.font = '700 18px ' + FONT_SANS;
    ctx.fillStyle = C.ink2;
    ctx.textBaseline = 'middle';
    ctx.fillText(toolLabel, 184, 66);

    const today = new Date().toISOString().slice(0, 10);
    ctx.font = '600 14px ' + FONT_MONO;
    ctx.fillStyle = C.ink3;
    ctx.textAlign = 'right';
    ctx.fillText(today, W - 60, 66);
    ctx.textAlign = 'left';

    // Divider
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(60, 96);
    ctx.lineTo(W - 60, 96);
    ctx.stroke();

    // Footer divider and watermark
    ctx.beginPath();
    ctx.moveTo(60, H - 76);
    ctx.lineTo(W - 60, H - 76);
    ctx.stroke();

    ctx.font = '700 15px ' + FONT_MONO;
    ctx.fillStyle = C.ink2;
    ctx.textBaseline = 'middle';
    ctx.fillText(watermarkPath, 60, H - 52);

    ctx.font = '600 14px ' + FONT_SANS;
    ctx.fillStyle = C.ink3;
    ctx.textAlign = 'right';
    ctx.fillText('Free B2B tool · No signup', W - 60, H - 52);
    ctx.textAlign = 'left';

    return { canvas: canvas, ctx: ctx };
  }

  function renderAiReadinessCard(primary, rival){
    const f = createFrame(
      rival ? 'AI SEARCH READINESS · HEAD TO HEAD' : 'AI SEARCH READINESS GRADER',
      'beleaded.com/tools/ai-search-readiness-grader/'
    );
    const ctx = f.ctx;

    if (!rival && primary.unreachable) {
      const nc = statusColors('neutral');
      ctx.font = '800 34px ' + FONT_HEAD;
      ctx.fillStyle = C.ink;
      ctx.textBaseline = 'top';
      ctx.fillText(String(primary.domain).slice(0, 40), 60, 118);
      drawPill(ctx, 60, 166, 'NOT SCORED · SITE UNREACHABLE', nc.bg, nc.ink, 18);
      roundRect(ctx, 60, 224, 1080, 306, 16);
      ctx.fillStyle = C.subtle;
      ctx.fill();
      ctx.font = '700 24px ' + FONT_SANS;
      ctx.fillStyle = C.ink;
      ctx.fillText('This site blocked or did not answer our automated checks,', 92, 300);
      ctx.fillText('so AI search readiness could not be scored.', 92, 338);
      ctx.font = '500 20px ' + FONT_SANS;
      ctx.fillStyle = C.ink2;
      ctx.fillText('This is not a grade. The site may work normally for real visitors and AI crawlers.', 92, 400);
      return f.canvas;
    }

    if (!rival) {
      const sc = statusColors(primary.score >= 80 ? 'pass' : primary.score >= 55 ? 'warn' : 'fail');

      // Top summary row
      ctx.font = '800 34px ' + FONT_HEAD;
      ctx.fillStyle = C.ink;
      ctx.textBaseline = 'top';
      ctx.fillText(primary.domain, 60, 118);

      drawPill(ctx, 60, 166, 'GRADE ' + primary.grade + ' · ' + primary.score + '/100', sc.bg, sc.ink, 18);

      // Left: 4 category bars
      ctx.font = '700 13px ' + FONT_SANS;
      ctx.fillStyle = C.ink3;
      ctx.fillText('CATEGORY SCORES', 60, 224);

      (primary.categories || []).slice(0, 4).forEach(function(cat, i){
        const y = 252 + i * 68;
        const pct = cat.max > 0 ? Math.max(0, Math.min(1, cat.score / cat.max)) : 0;
        const cc = statusColors(pct >= 0.8 ? 'pass' : pct >= 0.5 ? 'warn' : 'fail');
        ctx.font = '700 16px ' + FONT_SANS;
        ctx.fillStyle = C.ink;
        ctx.fillText(cat.label, 60, y);
        ctx.font = '700 15px ' + FONT_MONO;
        ctx.fillStyle = cc.ink;
        ctx.textAlign = 'right';
        ctx.fillText(cat.score + '/' + cat.max, 540, y);
        ctx.textAlign = 'left';

        roundRect(ctx, 60, y + 26, 480, 14, 7);
        ctx.fillStyle = C.neutralBg;
        ctx.fill();
        if (pct > 0) {
          roundRect(ctx, 60, y + 26, Math.max(14, 480 * pct), 14, 7);
          ctx.fillStyle = cc.bar;
          ctx.fill();
        }
      });

      // Right: AI Bot Access Matrix
      roundRect(ctx, 580, 118, 560, 412, 16);
      ctx.fillStyle = C.subtle;
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '700 14px ' + FONT_SANS;
      ctx.fillStyle = C.ink3;
      ctx.fillText('AI CRAWLER ACCESS (ROBOTS.TXT)', 606, 140);

      const bots = (primary.bots || []).slice(0, 9);
      bots.forEach(function(b, i){
        const col = i % 2;
        const row = Math.floor(i / 2);
        const bx = 606 + col * 260;
        const by = 176 + row * 66;
        const bc = statusColors(b.status);

        roundRect(ctx, bx, by, 246, 54, 10);
        ctx.fillStyle = C.card;
        ctx.fill();
        ctx.strokeStyle = C.line;
        ctx.stroke();

        ctx.font = '700 14px ' + FONT_MONO;
        ctx.fillStyle = C.ink;
        ctx.textBaseline = 'top';
        ctx.fillText(b.name, bx + 12, by + 10);

        const label = b.status === 'allowed' ? 'ALLOWED' : b.status === 'blocked' ? 'BLOCKED' : 'NO RULE';
        ctx.font = '700 11px ' + FONT_SANS;
        ctx.fillStyle = bc.ink;
        ctx.fillText(label, bx + 12, by + 32);
      });
      return f.canvas;
    }

    // Head-to-Head layout
    const anyUnreachable = !!(primary.unreachable || rival.unreachable);
    const winner = anyUnreachable ? null : primary.score > rival.score ? primary.domain : rival.score > primary.score ? rival.domain : 'Tie';
    drawPill(ctx, 60, 112, anyUnreachable ? 'HEAD TO HEAD: NOT SCORED (SITE UNREACHABLE)' : winner === 'Tie' ? 'HEAD TO HEAD: TIE' : 'WINNER: ' + winner, anyUnreachable ? statusColors('neutral').bg : C.lime, C.ink, 15);

    [primary, rival].forEach(function(item, idx){
      const x = idx === 0 ? 60 : 612;
      const sc = item.unreachable ? statusColors('neutral') : statusColors(item.score >= 80 ? 'pass' : item.score >= 55 ? 'warn' : 'fail');
      roundRect(ctx, x, 160, 528, 370, 16);
      ctx.fillStyle = C.subtle;
      ctx.fill();
      ctx.strokeStyle = winner && item.domain === winner ? C.ink : C.line;
      ctx.lineWidth = winner && item.domain === winner ? 2.5 : 1.5;
      ctx.stroke();

      ctx.font = '800 24px ' + FONT_HEAD;
      ctx.fillStyle = C.ink;
      ctx.textBaseline = 'top';
      ctx.fillText(item.domain.slice(0, 26), x + 22, 182);

      drawPill(ctx, x + 22, 220, item.unreachable ? 'NOT SCORED · SITE UNREACHABLE' : 'GRADE ' + item.grade + ' · ' + item.score + '/100', sc.bg, sc.ink, 16);
      if (item.unreachable) {
        ctx.font = '600 16px ' + FONT_SANS;
        ctx.fillStyle = C.ink2;
        ctx.textAlign = 'left';
        ctx.fillText('Blocked or did not answer automated checks.', x + 22, 290);
        ctx.fillText('This is not a grade.', x + 22, 316);
        return;
      }

      (item.categories || []).slice(0, 4).forEach(function(cat, ci){
        const cy = 272 + ci * 44;
        const pct = cat.max > 0 ? Math.max(0, Math.min(1, cat.score / cat.max)) : 0;
        const cc = statusColors(pct >= 0.8 ? 'pass' : pct >= 0.5 ? 'warn' : 'fail');
        ctx.font = '600 14px ' + FONT_SANS;
        ctx.fillStyle = C.ink2;
        ctx.fillText(cat.label, x + 22, cy);
        ctx.font = '700 14px ' + FONT_MONO;
        ctx.fillStyle = cc.ink;
        ctx.textAlign = 'right';
        ctx.fillText(cat.score + '/' + cat.max, x + 506, cy);
        ctx.textAlign = 'left';

        roundRect(ctx, x + 22, cy + 20, 484, 10, 5);
        ctx.fillStyle = C.neutralBg;
        ctx.fill();
        if (pct > 0) {
          roundRect(ctx, x + 22, cy + 20, Math.max(10, 484 * pct), 10, 5);
          ctx.fillStyle = cc.bar;
          ctx.fill();
        }
      });

      const blocked = (item.bots || []).filter(function(b){ return b.status === 'blocked'; }).length;
      ctx.font = '700 13px ' + FONT_MONO;
      ctx.fillStyle = blocked > 0 ? C.failInk : C.passInk;
      ctx.fillText(blocked > 0 ? blocked + ' AI crawler(s) blocked' : '0 AI crawlers blocked', x + 22, 492);
    });

    return f.canvas;
  }

  function renderStackXrayCard(stack){
    const f = createFrame('OUTBOUND STACK X-RAY', 'beleaded.com/tools/outbound-stack-spy/');
    const ctx = f.ctx;
    const rc = statusColors(stack.risk ? stack.risk.level : 'medium');

    ctx.font = '800 34px ' + FONT_HEAD;
    ctx.fillStyle = C.ink;
    ctx.textBaseline = 'top';
    ctx.fillText(stack.domain, 60, 116);

    drawPill(ctx, 60, 162, 'DNS RISK: ' + String(stack.risk ? stack.risk.label : 'CHECKED').toUpperCase(), rc.bg, rc.ink, 14);
    ctx.font = '600 14px ' + FONT_SANS;
    ctx.fillStyle = C.ink3;
    ctx.fillText('Detected from public DNS and homepage signals', 320, 170);

    const groups = [
      { title: 'EMAIL & DNS AUTH', items: stack.groups.email },
      { title: 'CRM & OUTBOUND', items: stack.groups.crm },
      { title: 'MARKETING & AUTOMATION', items: stack.groups.marketing },
      { title: 'SITE & INFRASTRUCTURE', items: stack.groups.infra }
    ];

    groups.forEach(function(g, idx){
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 60 + col * 550;
      const y = 212 + row * 164;

      roundRect(ctx, x, y, 530, 148, 14);
      ctx.fillStyle = C.subtle;
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '700 13px ' + FONT_SANS;
      ctx.fillStyle = C.ink3;
      ctx.textBaseline = 'top';
      ctx.fillText(g.title, x + 20, y + 16);

      const list = g.items && g.items.length ? g.items.slice(0, 4) : [{ name: 'None detected in public signals', evidence: '' }];
      list.forEach(function(it, ii){
        const iy = y + 44 + ii * 24;
        ctx.font = '700 15px ' + FONT_SANS;
        ctx.fillStyle = g.items && g.items.length ? C.ink : C.ink3;
        const txt = it.name + (it.evidence ? ' (' + String(it.evidence).slice(0, 28) + ')' : '');
        ctx.fillText(txt.slice(0, 56), x + 20, iy);
      });
    });

    return f.canvas;
  }

  function downloadCanvasPng(canvas, filename){
    const url = canvas.toDataURL('image/png');
    const a = d.createElement('a');
    a.href = url;
    a.download = filename || 'beleaded-scorecard.png';
    d.body.appendChild(a);
    a.click();
    a.remove();
    return url;
  }

  async function copyCanvasImage(canvas, btn){
    const orig = btn ? btn.textContent : '';
    try {
      if (w.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        const blob = await new Promise(function(resolve){ canvas.toBlob(resolve, 'image/png'); });
        if (blob) {
          await navigator.clipboard.write([new w.ClipboardItem({ 'image/png': blob })]);
          if (btn) {
            btn.textContent = 'Image copied';
            setTimeout(function(){ btn.textContent = orig; }, 1800);
          }
          const live = d.getElementById('copy-status');
          if (live) live.textContent = 'Card image copied to clipboard.';
          return true;
        }
      }
      if (btn) {
        btn.textContent = 'Use Download PNG';
        setTimeout(function(){ btn.textContent = orig; }, 2000);
      }
      return false;
    } catch (_) {
      if (btn) {
        btn.textContent = 'Use Download PNG';
        setTimeout(function(){ btn.textContent = orig; }, 2000);
      }
      return false;
    }
  }


  function renderDmarcCard(data){
    const frame = createFrame('DMARC LOOKUP', 'beleaded.com/tools/dmarc-lookup/');
    const ctx = frame.ctx;
    const score = Number(data.score) || 0;
    const policy = data.found ? String((data.tags && data.tags.p) || 'unknown').toLowerCase() : 'missing';
    const st = !data.found ? 'fail' : policy === 'reject' ? 'pass' : policy === 'quarantine' ? 'warn' : 'fail';
    const sc = statusColors(st);

    ctx.fillStyle = C.ink;
    ctx.font = '800 38px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(String(data.domain || '').slice(0, 38), 60, 148);

    drawPill(ctx, 60, 166, 'POLICY: ' + policy.toUpperCase() + '  ·  SCORE ' + score + '/100', sc.bg, sc.ink, 17);

    const tiles = [
      { k: 'POLICY (p)', v: data.found ? (data.tags && data.tags.p ? 'p=' + data.tags.p : 'Not set') : 'Missing' },
      { k: 'ALIGNMENT', v: 'DKIM ' + ((data.tags && data.tags.adkim) === 's' ? 'strict' : 'relaxed') + ' / SPF ' + ((data.tags && data.tags.aspf) === 's' ? 'strict' : 'relaxed') },
      { k: 'PERCENTAGE (pct)', v: data.found ? ((data.tags && data.tags.pct != null ? data.tags.pct : '100') + '%') : 'N/A' },
      { k: 'REPORTING (rua)', v: (data.tags && data.tags.rua) ? 'Configured' : 'Not set' }
    ];

    tiles.forEach(function(tile, i){
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 60 + col * 550;
      const y = 236 + row * 102;
      roundRect(ctx, x, y, 530, 86, 14);
      ctx.fillStyle = C.card;
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = C.ink3;
      ctx.font = '700 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(tile.k, x + 20, y + 30);

      ctx.fillStyle = C.ink;
      ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(String(tile.v).slice(0, 34), x + 20, y + 64);
    });

    const rec = (data.recommendations && data.recommendations[0]) || (data.found ? 'DMARC record found at ' + (data.queriedName || ('_dmarc.' + data.domain)) : 'No DMARC TXT record found.');
    roundRect(ctx, 60, 456, 1080, 86, 14);
    ctx.fillStyle = C.paper;
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = C.ink3;
    ctx.font = '700 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('NEXT STEP', 82, 484);

    ctx.fillStyle = C.ink;
    ctx.font = '600 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, String(rec), 82, 512, 1036, 22, 2);

    return frame.canvas;
  }

  function renderSpfCard(data){
    const frame = createFrame('SPF LOOKUP', 'beleaded.com/tools/spf-lookup/');
    const ctx = frame.ctx;
    const count = Number(data.lookupCount) || 0;
    const limit = Number(data.lookupLimit) || 10;
    const voids = Number(data.voidLookups) || 0;
    const flags = data.flags || {};
    const st = (!data.found || flags.tooManyLookups || flags.permerror || flags.plusAll || flags.multipleRecords) ? 'fail'
      : (count >= 8 || voids > 2 || flags.questionAll || flags.neutralAll || flags.missingAll) ? 'warn' : 'pass';
    const sc = statusColors(st);

    ctx.fillStyle = C.ink;
    ctx.font = '800 38px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(String(data.domain || '').slice(0, 38), 60, 148);

    const verdictLabel = String(data.verdict || (data.found ? 'checked' : 'missing')).replace(/_/g, ' ').toUpperCase();
    drawPill(ctx, 60, 166, 'DNS LOOKUPS: ' + count + '/' + limit + '  ·  ' + verdictLabel, sc.bg, sc.ink, 17);

    // Lookup meter bar
    roundRect(ctx, 60, 226, 1080, 62, 14);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = C.ink2;
    ctx.font = '700 14px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('RFC 7208 DNS LOOKUP BUDGET (' + count + ' OF ' + limit + ' USED · ' + voids + ' VOID)', 82, 252);

    roundRect(ctx, 82, 264, 1036, 12, 6);
    ctx.fillStyle = '#EEF0E6';
    ctx.fill();
    const fillW = Math.min(1036, Math.max(0, Math.round((count / Math.max(1, limit)) * 1036)));
    if (fillW > 0) {
      roundRect(ctx, 82, 264, fillW, 12, 6);
      ctx.fillStyle = sc.bar;
      ctx.fill();
    }

    // Raw record preview
    roundRect(ctx, 60, 306, 1080, 118, 14);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = C.ink3;
    ctx.font = '700 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('PUBLISHED SPF RECORD', 82, 334);

    ctx.fillStyle = C.ink;
    ctx.font = '600 17px ui-monospace, SFMono-Regular, Menlo, monospace';
    wrapText(ctx, data.found && data.record ? String(data.record) : 'No v=spf1 TXT record found in public DNS.', 82, 364, 1036, 24, 2);

    // Recommendation
    const rec = (data.recommendations && data.recommendations[0]) || 'Checked against public DNS.';
    roundRect(ctx, 60, 444, 1080, 98, 14);
    ctx.fillStyle = C.paper;
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = C.ink3;
    ctx.font = '700 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('ASSESSMENT', 82, 474);

    ctx.fillStyle = C.ink;
    ctx.font = '600 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    wrapText(ctx, String(rec), 82, 504, 1036, 24, 2);

    return frame.canvas;
  }

  function fireToolCheck(toolSlug, extra){
    try {
      if (typeof w.gtag === 'function') {
        w.gtag('event', 'tool_check', Object.assign({ tool: toolSlug }, extra || {}));
      }
    } catch (_) {}
  }

  w.BeLeadedShareCard = {
    WIDTH: W,
    HEIGHT: H,
    renderAiReadinessCard: renderAiReadinessCard,
    renderStackXrayCard: renderStackXrayCard,
    renderDmarcCard: renderDmarcCard,
    renderSpfCard: renderSpfCard,
    downloadCanvasPng: downloadCanvasPng,
    copyCanvasImage: copyCanvasImage,
    fireToolCheck: fireToolCheck
  };
})(window, document);
