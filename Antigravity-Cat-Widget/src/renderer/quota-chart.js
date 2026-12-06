// Adapted from Leo-luxy/agy-quota-monitor (MIT). See quota-chart.LICENSE.
(()=>{
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));

  function formatTokensShort(n) {
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return '--';
    if (n < 1000) return String(Math.round(n));
    if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`;
    return `${(n / 1_000_000).toFixed(2)}M`;
  }

  function buildMonotoneSplinePath(pts) {
    const n = pts.length;
    if (n < 2) return '';
    const dx = new Array(n - 1);
    const secants = new Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      dx[i] = pts[i + 1].x - pts[i].x;
      secants[i] = dx[i] !== 0 ? (pts[i + 1].y - pts[i].y) / dx[i] : 0;
    }

    const m = new Array(n);
    m[0] = secants[0];
    m[n - 1] = secants[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (
        secants[i - 1] === 0 ||
        secants[i] === 0 ||
        (secants[i - 1] > 0) !== (secants[i] > 0)
      ) {
        m[i] = 0;
      } else {
        m[i] = (secants[i - 1] + secants[i]) / 2;
      }
    }

    for (let i = 0; i < n - 1; i++) {
      const s = secants[i];
      if (s === 0) {
        m[i] = 0;
        m[i + 1] = 0;
        continue;
      }
      const alpha = m[i] / s;
      const beta = m[i + 1] / s;
      const sq = alpha * alpha + beta * beta;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        m[i] = tau * alpha * s;
        m[i + 1] = tau * beta * s;
      }
    }

    const cmds = [`M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`];
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      const cp1x = pts[i].x + h;
      const cp1y = pts[i].y + m[i] * h;
      const cp2x = pts[i + 1].x - h;
      const cp2y = pts[i + 1].y - m[i + 1] * h;
      cmds.push(
        `C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${pts[i + 1].x.toFixed(1)},${pts[i + 1].y.toFixed(1)}`
      );
    }
    return cmds.join(' ');
  }

  function renderDailyTokenChart(activity) {
    const days = Array.isArray(activity?.last15Days) ? activity.last15Days : [];
    const total15 = Number(activity?.last15TotalTokens || 0);
    const max15 = Math.max(1, Number(activity?.last15MaxTokens || 0));

    const W = 360;
    const H = 76;
    const padTop = 9;
    const padBot = 3;
    const usableH = H - padTop - padBot;
    const count = Math.max(days.length, 15);
    const slotW = W / count;
    const barW = Math.max(8, Math.min(16, slotW - 5));
    const trendPts = [];

    const bars = days
      .map((d, idx) => {
        const x = idx * slotW + (slotW - barW) / 2;
        if (!d.totalTokens) {
          trendPts.push({ x, y: H - padBot - 4 },{ x:x+barW, y: H - padBot - 4 });
          const tip = `${d.date}${d.isToday ? ' (今天)' : ''}：无消耗记录`;
          return `<g><title>${esc(tip)}</title><rect x="${x.toFixed(1)}" y="${H - padBot - 2}" width="${barW.toFixed(1)}" height="2" rx="1" fill="var(--border-col)" opacity="0.55"/></g>`;
        }

        const totalH = Math.max(3, Math.round((d.totalTokens / max15) * usableH));
        const newH =
          d.newAndOutputTokens > 0
            ? Math.max(2, Math.min(totalH, Math.round((d.newAndOutputTokens / max15) * usableH)))
            : 0;
        const cacheH = Math.max(0, totalH - newH);
        const topY = H - padBot - totalH;
        const newY = H - padBot - newH;
        trendPts.push({ x:x-1, y:topY-3 },{ x:x+barW+1, y:topY-3 });

        const tip = `${d.date}${d.isToday ? ' (今天)' : ''}：总计 ${formatTokensShort(d.totalTokens)}（新增+输出 ${formatTokensShort(d.newAndOutputTokens)} · 缓存读取 ${formatTokensShort(d.cacheRead)} · ${d.steps}步/${d.conversations}对话）`;
        const todayRing = d.isToday
          ? `<rect x="${(x - 1).toFixed(1)}" y="${(topY - 1).toFixed(1)}" width="${(barW + 2).toFixed(1)}" height="${totalH + 2}" rx="2.5" fill="none" stroke="var(--accent-col)" stroke-width="1" opacity="0.65"/>`
          : '';
        const cacheRect =
          cacheH > 0
            ? `<rect x="${x.toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${cacheH}" rx="1.5" fill="var(--ok)" opacity="0.62"/>`
            : '';
        const newRect =
          newH > 0
            ? `<rect x="${x.toFixed(1)}" y="${newY.toFixed(1)}" width="${barW.toFixed(1)}" height="${newH}" rx="1.5" fill="var(--accent-col)" opacity="0.92"/>`
            : '';
        return `<g><title>${esc(tip)}</title>${cacheRect}${newRect}${todayRing}</g>`;
      })
      .join('');

    const trendPathD =
      activity?.last15MaxTokens > 0 && trendPts.length >= 2
        ? buildMonotoneSplinePath(trendPts)
        : '';
    const trendPath = trendPathD
      ? `<path d="${trendPathD}" fill="none" stroke="var(--warn)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="0.92" pointer-events="none"/>`
      : '';

    const peakLine =
      activity?.last15MaxTokens > 0
        ? `<line x1="0" y1="${padTop}" x2="${W}" y2="${padTop}" stroke="var(--border-col)" stroke-width="0.9" stroke-dasharray="3 3"/>`
        : '';

    const metaSummary =
      activity?.last15MaxTokens > 0
        ? `共 ${formatTokensShort(total15)} · 峰值 ${formatTokensShort(activity.last15MaxTokens)}`
        : `共 ${formatTokensShort(total15)}`;

    const firstLbl = days[0]?.shortLabel || '';
    const midLbl = days[Math.floor(days.length / 2)]?.shortLabel || '';
    const lastLbl = days.length ? `今天 ${days[days.length - 1].shortLabel}` : '';

    return `
      <div class="telemetry-bar-card">
        <div class="telemetry-chart-head">
          <span class="telemetry-chart-title">近 15 天 Token</span>
          <span class="telemetry-chart-meta">${esc(metaSummary)}</span>
          <span class="telemetry-chart-legend">
            <span class="telemetry-legend-item"><i class="telemetry-legend-swatch" style="background:var(--accent-col)"></i>新增/输出</span>
            <span class="telemetry-legend-item"><i class="telemetry-legend-swatch" style="background:var(--ok);opacity:0.75"></i>缓存读取</span>
            <span class="telemetry-legend-item"><i class="telemetry-legend-line" style="background:var(--warn)"></i>趋势</span>
          </span>
        </div>
        <svg class="telemetry-daily-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="过去 15 天每日 Token 消耗柱状图与趋势曲线">
          ${peakLine}
          <line x1="0" y1="${H - padBot}" x2="${W}" y2="${H - padBot}" stroke="var(--border-col)" stroke-width="1"/>
          ${bars}
          ${trendPath}
        </svg>
        <div class="telemetry-axis-row">
          <span>${esc(firstLbl)}</span>
          <span>${esc(midLbl)}</span>
          <span>${esc(lastLbl)}</span>
        </div>
      </div>
    `;
  }


window.renderDailyTokenChart=renderDailyTokenChart;
})();
