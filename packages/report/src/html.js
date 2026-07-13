export function renderHtml({ meta, svgs, tableRows }) {
  const rows = tableRows
    .map(
      (r) =>
        `<tr><td>${r.target}</td><td>${r.scenario}</td><td>${r.rps ?? '—'}</td><td>${r.p50 ?? '—'}</td><td>${r.p95 ?? '—'}</td><td>${r.p99 ?? '—'}</td><td>${r.maxMemMB ?? '—'}</td></tr>`
    )
    .join('\n')
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>PeekaBoo benchmark report</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1rem; color: #1a1a1a; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { border: 1px solid #ddd; padding: 6px 10px; text-align: right; }
  th:first-child, td:first-child, th:nth-child(2), td:nth-child(2) { text-align: left; }
  figure { margin: 2rem 0; }
  .meta { color: #666; font-size: 13px; }
</style></head>
<body>
<h1>PeekaBoo benchmark report</h1>
<p class="meta">${meta.startedAt} · ${meta.machine?.cpuModel ?? ''} (${meta.machine?.cpus ?? '?'} cores) · warmup ${meta.settings?.warmup} / measured ${meta.settings?.duration}${meta.quick ? ' · QUICK MODE (short runs — numbers are indicative only)' : ''}</p>
<p class="meta">${meta.note ?? ''}</p>
${svgs.map((s) => `<figure>${s}</figure>`).join('\n')}
<h2>Raw numbers</h2>
<table>
<tr><th>target</th><th>scenario</th><th>req/s</th><th>p50 ms</th><th>p95 ms</th><th>p99 ms</th><th>max mem MB</th></tr>
${rows}
</table>
</body></html>`
}
