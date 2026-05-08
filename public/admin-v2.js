// ========== admin-v2.js ==========
// Vanilla JS, no framework. Talks to /api/insights/v2/* endpoints.

const els = {
  costBanner: document.getElementById('costBanner'),
  usageToggle: document.getElementById('usageToggle'),

  syncBtn: document.getElementById('syncBtn'),
  syncSummary: document.getElementById('syncSummary'),
  syncProgress: document.getElementById('syncProgress'),

  sourceSelect: document.getElementById('sourceSelect'),
  vehicleSelect: document.getElementById('vehicleSelect'),
  radiusInput: document.getElementById('radiusInput'),
  pagesInput: document.getElementById('pagesInput'),
  runBtn: document.getElementById('runBtn'),
  errorBox: document.getElementById('errorBox'),

  stage1: document.getElementById('stage1'),
  progressBox: document.getElementById('progressBox'),

  stage2: document.getElementById('stage2'),
  scatterCanvas: document.getElementById('scatterCanvas'),
  shortlistCount: document.getElementById('shortlistCount'),
  competitorList: document.getElementById('competitorList'),
  confirmShortlistBtn: document.getElementById('confirmShortlistBtn'),
  rejectedToggle: document.getElementById('rejectedToggle'),
  rejectedList: document.getElementById('rejectedList'),
  rejectedTbody: document.getElementById('rejectedTbody'),
  rejectedCount: document.getElementById('rejectedCount'),

  stage3: document.getElementById('stage3'),
  deepResults: document.getElementById('deepResults'),

  stage4: document.getElementById('stage4'),
  recommendationBox: document.getElementById('recommendationBox'),
  costSummary: document.getElementById('costSummary'),
};

const state = {
  vehicles: [],
  runId: null,
  ourVehicle: null,
  accepted: [],
  rejected: [],
  shortlist: new Set(),
  chart: null,
  knownSources: [],
  imageCache: new Map(), // url -> HTMLImageElement (for chart point styles)
  latestRunByStockId: new Map(), // stockId(string) -> latest run row
};

// ============================================
// Boot
// ============================================
init();

async function init() {
  // Sync summary loads first - it tells us which sources exist so we can
  // populate the source dropdown sensibly before pulling vehicles.
  await Promise.all([loadSyncSummary(), loadCostBanner()]);
  populateSourceDropdown();
  await loadVehicles();

  els.runBtn.addEventListener('click', startRun);
  els.syncBtn.addEventListener('click', runSync);
  els.sourceSelect.addEventListener('change', () => {
    // Persist choice across refresh, then reload vehicle list
    try { localStorage.setItem('v2.source', els.sourceSelect.value); } catch {}
    loadVehicles();
  });
  els.vehicleSelect.addEventListener('change', async () => {
    els.runBtn.disabled = !els.vehicleSelect.value;
    const stockId = els.vehicleSelect.value;
    if (!stockId) {
      resetStages();
      history.replaceState(null, '', location.pathname);
      return;
    }
    // If we're already showing this vehicle's saved run, do nothing.
    if (state.ourVehicle && String(state.ourVehicle.stockId) === stockId) return;

    const prev = state.latestRunByStockId.get(stockId);
    if (prev?.id) {
      await loadExistingRun(prev.id);
      history.replaceState(null, '', `?runId=${prev.id}`);
    } else {
      // No previous scan — clear any stale results so the user starts fresh.
      resetStages();
      state.runId = null;
      state.ourVehicle = null;
      state.accepted = [];
      state.rejected = [];
      state.shortlist.clear();
      history.replaceState(null, '', location.pathname);
    }
  });
  els.confirmShortlistBtn.addEventListener('click', submitShortlist);
  els.rejectedToggle.addEventListener('click', toggleRejected);
  els.usageToggle.addEventListener('click', (e) => {
    e.preventDefault();
    const willShow = els.costBanner.classList.contains('hidden');
    els.costBanner.classList.toggle('hidden', !willShow);
    // Keep the stage-4 per-run cost line in sync only if there's something
    // to show — costSummary is empty until a run completes.
    if (els.costSummary.textContent) {
      els.costSummary.classList.toggle('hidden', !willShow);
    }
    els.usageToggle.textContent = willShow ? 'Hide usage data' : 'Usage data';
  });

  // If URL has ?runId= reload that run
  const params = new URLSearchParams(location.search);
  const runId = params.get('runId');
  if (runId) {
    await loadExistingRun(Number(runId));
  }
}

function populateSourceDropdown() {
  const sources = state.knownSources || [];
  // Build options: All + each source observed in the dealerships table
  const opts = [`<option value="">All sources</option>`]
    .concat(sources.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`));
  els.sourceSelect.innerHTML = opts.join('');

  // Default selection priority:
  //   1. saved choice in localStorage if it still exists
  //   2. "sherwoods" if present (demo default)
  //   3. otherwise leave on "All"
  let saved = null;
  try { saved = localStorage.getItem('v2.source'); } catch {}
  if (saved && (saved === '' || sources.includes(saved))) {
    els.sourceSelect.value = saved;
  } else if (sources.includes('sherwoods')) {
    els.sourceSelect.value = 'sherwoods';
  }
}

async function loadCostBanner() {
  try {
    const res = await fetch('/api/insights/v2/runs?limit=500');
    const data = await res.json();
    const runs = data.runs || [];
    let total = 0;
    let today = 0;
    const todayStr = new Date().toISOString().slice(0, 10);
    // Runs come back ordered started_at DESC, so the first occurrence per
    // stock_id is the most recent scan for that vehicle.
    state.latestRunByStockId = new Map();
    for (const r of runs) {
      const c = Number(r.total_cost_gbp) || 0;
      total += c;
      if ((r.started_at || '').slice(0, 10) === todayStr) today += c;
      const key = String(r.stock_id);
      if (key && !state.latestRunByStockId.has(key)) {
        state.latestRunByStockId.set(key, r);
      }
    }
    els.costBanner.innerHTML =
      `💰 Today: <strong>£${today.toFixed(4)}</strong> &nbsp;•&nbsp; All time: <strong>£${total.toFixed(4)}</strong> &nbsp;•&nbsp; ${runs.length} run(s)`;
    // If the dropdown is already populated, refresh its labels so the
    // "scanned X ago" suffix reflects the latest run state.
    if (state.vehicles.length) renderVehicleDropdown();
  } catch (e) {
    els.costBanner.textContent = `costs unavailable: ${e.message}`;
  }
}

async function loadSyncSummary() {
  try {
    const [statsRes, dealersRes] = await Promise.all([
      fetch('/api/stats').then(r => r.json()),
      fetch('/api/dealerships').then(r => r.json()),
    ]);
    const total = statsRes.totalVehicles ?? statsRes.total ?? '?';
    const lastSync = statsRes.lastSync ? new Date(statsRes.lastSync).toLocaleString('en-GB') : 'never';
    const dealers = dealersRes.data || [];
    const sources = {};
    for (const d of dealers) {
      const k = d.api_key_source || 'cognition';
      sources[k] = (sources[k] || 0) + 1;
    }
    state.knownSources = Object.keys(sources).sort();
    const sourceText = Object.entries(sources)
      .map(([k, n]) => `<strong>${k}</strong>: ${n} dealerships`)
      .join(' • ') || 'no dealerships yet';
    els.syncSummary.innerHTML = `${total.toLocaleString?.() ?? total} vehicles • ${sourceText} • last sync ${lastSync}`;
  } catch (e) {
    els.syncSummary.textContent = `Couldn't load summary: ${e.message}`;
  }
}

async function runSync() {
  if (!confirm('Sync ALL dealerships from every configured Cognition API key? This can take 10-60 seconds.')) {
    return;
  }
  els.syncBtn.disabled = true;
  els.syncBtn.textContent = 'Syncing…';
  els.syncProgress.classList.remove('hidden');
  els.syncProgress.textContent = 'POST /api/sync/all (watch the server console for per-dealership progress)…';
  try {
    const res = await fetch('/api/sync/all', { method: 'POST' });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Sync failed');
    els.syncProgress.textContent =
      `✅ ${data.message}\n\n` +
      data.results.slice(0, 40).map(r => {
        if (r.error) return `  [${r.source}] ${r.dealershipName || r.dealershipId || '?'}: ERROR — ${r.error}`;
        return `  [${r.source}] ${r.dealershipName} (${r.dealershipId}): ${r.vehicleCount} vehicles`;
      }).join('\n') +
      (data.results.length > 40 ? `\n  …and ${data.results.length - 40} more` : '');
    await loadSyncSummary();
    populateSourceDropdown();
    await loadVehicles();
  } catch (e) {
    els.syncProgress.textContent = `❌ Sync failed: ${e.message}`;
  } finally {
    els.syncBtn.disabled = false;
    els.syncBtn.textContent = 'Sync stock';
  }
}

async function loadVehicles() {
  try {
    const params = new URLSearchParams({
      lifecycleState: 'Active',
      sortBy: 'days_in_stock',
      sortDir: 'desc',
      limit: '300',
    });
    const source = els.sourceSelect ? els.sourceSelect.value : '';
    if (source) params.set('apiKeySource', source);

    const res = await fetch(`/api/vehicles/search?${params.toString()}`);
    const data = await res.json();
    state.vehicles = data.data || [];
    renderVehicleDropdown();
    els.runBtn.disabled = !els.vehicleSelect.value;
  } catch (e) {
    showError(`Failed to load vehicles: ${e.message}`);
  }
}

function renderVehicleDropdown() {
  const source = els.sourceSelect ? els.sourceSelect.value : '';
  // Preserve the current selection when re-rendering (e.g. after a fresh run
  // updates the "scanned X ago" suffix), so the user doesn't lose context.
  const previouslySelected = els.vehicleSelect.value;

  // Sort alphabetically by manufacturer, then model, then derivative
  const sorted = [...state.vehicles].sort((a, b) => {
    const ka = `${a.manufacturer || ''} ${a.model || ''} ${a.derivative || ''}`.toLowerCase();
    const kb = `${b.manufacturer || ''} ${b.model || ''} ${b.derivative || ''}`.toLowerCase();
    return ka.localeCompare(kb);
  });

  els.vehicleSelect.innerHTML =
    `<option value="">— Select (${state.vehicles.length} vehicles${source ? ' from ' + source : ''}) —</option>` +
    sorted.map(v => {
      const prev = state.latestRunByStockId.get(String(v.stock_id));
      const scanSuffix = prev ? ` | ✓ scanned ${formatTimeAgo(prev.started_at)}` : '';
      // Stock ID moved to the END so the alphabetic sort is by name first.
      const label = `${v.manufacturer || '?'} ${v.model || '?'} ${v.derivative || ''} | £${(v.price || 0).toLocaleString()} | ${(v.mileage || 0).toLocaleString()}mi | ${v.days_in_stock || 0}d | #${v.stock_id}${scanSuffix}`;
      return `<option value="${v.stock_id}">${escapeHtml(label)}</option>`;
    }).join('');

  if (previouslySelected) els.vehicleSelect.value = previouslySelected;
}

function formatTimeAgo(iso) {
  if (!iso) return '?';
  const t = Date.parse(iso);
  if (!t) return '?';
  const diffMs = Date.now() - t;
  const m = Math.round(diffMs / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

async function loadExistingRun(runId) {
  try {
    appendProgress(`Loading saved run ${runId}…`);
    const res = await fetch(`/api/insights/v2/${runId}`);
    if (!res.ok) {
      const t = await res.text();
      throw new Error(t);
    }
    const run = await res.json();
    state.runId = runId;
    state.ourVehicle = run.vehicle;
    state.accepted = run.accepted || [];
    state.rejected = run.rejected || [];
    state.shortlist = new Set(run.shortlistIds || []);

    if (state.ourVehicle?.stockId) {
      els.vehicleSelect.value = String(state.ourVehicle.stockId);
      // Leave the run button enabled — viewing a previous scan should not
      // block the dealer from kicking off a fresh one.
      els.runBtn.disabled = false;
    }

    resetStages();

    if (state.accepted.length || state.rejected.length) {
      renderStage2();
    }
    if (run.deepResults && run.deepResults.length) {
      renderStage3(run.deepResults);
    }
    if (run.recommendation) {
      renderStage4(run.recommendation, run.costs);
    }
  } catch (e) {
    showError(`Failed to load run ${runId}: ${e.message}`);
  }
}

// ============================================
// Stage A: start run
// ============================================
function resetStages() {
  els.stage1.classList.add('hidden');
  els.stage2.classList.add('hidden');
  els.stage3.classList.add('hidden');
  els.stage4.classList.add('hidden');
}

async function startRun() {
  hideError();
  const stockId = els.vehicleSelect.value;
  if (!stockId) return;
  state.shortlist.clear();
  state.runId = null;
  state.accepted = [];
  state.rejected = [];

  // Reset UI
  resetStages();
  els.stage1.classList.remove('hidden');
  els.progressBox.textContent = 'Starting…';
  els.runBtn.disabled = true;

  try {
    appendProgress(`POST /api/insights/v2/start (this can take 30-90 seconds while AT pages load)…`);
    const res = await fetch('/api/insights/v2/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stockId,
        radius: Number(els.radiusInput.value) || 100,
        maxPages: Number(els.pagesInput.value) || 5,
      }),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Run failed');

    state.runId = data.runId;
    state.ourVehicle = data.vehicle;
    state.accepted = data.accepted || [];
    state.rejected = data.rejected || [];

    appendProgress(`✅ Run ${data.runId}: ${state.accepted.length} accepted, ${state.rejected.length} rejected`);
    renderStage2();
    loadCostBanner();

    // Update URL so refresh re-opens this run
    history.replaceState(null, '', `?runId=${data.runId}`);
  } catch (e) {
    showError(e.message);
    els.runBtn.disabled = false;
  }
}

// ============================================
// Stage 2: chart + shortlist
// ============================================
async function renderStage2() {
  els.stage2.classList.remove('hidden');
  // Assign stable letter labels (A, B, C…) to each accepted competitor in the
  // same order they appear in the sidebar (price ascending) so chart and
  // sidebar are visually correlated.
  const sortedForLabels = state.accepted
    .filter((c) => c.price && c.mileage)
    .slice()
    .sort((a, b) => (a.price || 0) - (b.price || 0));
  sortedForLabels.forEach((c, i) => {
    c.label = letterFor(i);
  });

  await preloadSellerLogos(state.accepted);
  renderChart();
  renderCompetitorList();
  renderRejected();
  updateShortlistUI();
}

// A, B, ... Z, AA, AB, ...
function letterFor(i) {
  if (i < 26) return String.fromCharCode(65 + i);
  return String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26));
}

function preloadSellerLogos(items) {
  const urls = [...new Set(items.map((c) => c.sellerLogoUrl).filter(Boolean))];
  const toLoad = urls.filter((u) => !state.imageCache.has(u));
  if (!toLoad.length) return Promise.resolve();
  return Promise.all(
    toLoad.map(
      (url) =>
        new Promise((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => { state.imageCache.set(url, img); resolve(); };
          img.onerror = () => resolve(); // skip on failure (CORS / 404 / blocked)
          img.src = url;
        })
    )
  );
}

function renderChart() {
  if (state.chart) {
    state.chart.destroy();
    state.chart = null;
  }

  const ourPoint = state.ourVehicle && state.ourVehicle.price && state.ourVehicle.mileage ? [{
    x: state.ourVehicle.price,
    y: state.ourVehicle.mileage,
    listingId: '__ours__',
    title: `OURS: ${state.ourVehicle.manufacturer} ${state.ourVehicle.model} ${state.ourVehicle.derivative || ''}`,
    similarity: 'ours',
  }] : [];

  const competitorPoints = state.accepted
    .filter(c => c.price && c.mileage)
    .slice()
    .sort((a, b) => (a.price || 0) - (b.price || 0))
    .map(c => ({
      x: c.price,
      y: c.mileage,
      listingId: c.listingId,
      label: c.label || '?',
      title: c.title,
      year: c.year,
      similarity: c.similarity || 'unknown',
      similarityReason: c.similarityReason || '',
      url: c.url,
      dealer: c.dealer || null,
      location: c.location || null,
      fuel: c.fuel || null,
      transmission: c.transmission || null,
      bhp: c.bhp || null,
      engineSize: c.engineSize || null,
      bodyType: c.bodyType || null,
      dealRating: c.dealRating || null,
      sellerLogoUrl: c.sellerLogoUrl || null,
    }));

  const colourFor = (sim) => {
    if (sim === 'match') return '#2a8c2a';
    if (sim === 'similar') return '#b67d00';
    if (sim === 'unknown') return '#5a7a8c';
    if (sim === 'ours') return '#c44';
    return '#999';
  };

  const dataset = {
    label: 'Competitors',
    data: competitorPoints,
    parsing: false,
    pointStyle: (ctx) => {
      const url = ctx.raw?.sellerLogoUrl;
      if (url && state.imageCache.has(url)) return state.imageCache.get(url);
      return 'circle';
    },
    pointRadius: (ctx) => {
      const hasLogo = ctx.raw?.sellerLogoUrl && state.imageCache.has(ctx.raw.sellerLogoUrl);
      const selected = state.shortlist.has(ctx.raw?.listingId);
      // Logos render larger so they're readable; circles stay compact
      if (hasLogo) return selected ? 22 : 18;
      return selected ? 11 : 6;
    },
    pointHoverRadius: (ctx) => {
      const hasLogo = ctx.raw?.sellerLogoUrl && state.imageCache.has(ctx.raw.sellerLogoUrl);
      return hasLogo ? 24 : 9;
    },
    pointBackgroundColor: (ctx) => colourFor(ctx.raw?.similarity),
    pointBorderColor: (ctx) => state.shortlist.has(ctx.raw?.listingId) ? '#1a1a2e' : 'white',
    pointBorderWidth: (ctx) => state.shortlist.has(ctx.raw?.listingId) ? 3 : 1,
  };

  const oursDataset = {
    label: 'Our vehicle',
    data: ourPoint,
    parsing: false,
    pointStyle: 'rectRot',
    pointRadius: 14,
    pointHoverRadius: 16,
    pointBackgroundColor: '#c44',
    pointBorderColor: 'white',
    pointBorderWidth: 2,
  };

  // Custom plugin: draw the letter label above each competitor dot.
  // Drawn outside Chart.js's normal point render so it works with any
  // pointStyle (image, circle, etc).
  const labelPlugin = {
    id: 'pointLabels',
    afterDatasetsDraw: (chart) => {
      const ds = chart.data.datasets[1];
      if (!ds) return;
      const meta = chart.getDatasetMeta(1);
      const c = chart.ctx;
      c.save();
      c.font = 'bold 11px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      meta.data.forEach((point, i) => {
        const raw = ds.data[i];
        if (!raw?.label) return;
        const hasLogo = raw.sellerLogoUrl && state.imageCache.has(raw.sellerLogoUrl);
        const offset = hasLogo ? 26 : 14; // sit just above the marker
        const x = point.x;
        const y = point.y - offset;
        // Pill background for legibility over the chart area
        const padX = 4, padY = 2;
        const w = c.measureText(raw.label).width + padX * 2;
        const h = 14;
        c.fillStyle = state.shortlist.has(raw.listingId) ? '#1a1a2e' : 'rgba(255,255,255,0.92)';
        c.strokeStyle = '#1a1a2e';
        c.lineWidth = 1;
        roundRect(c, x - w / 2, y - h / 2, w, h, 3);
        c.fill();
        c.stroke();
        c.fillStyle = state.shortlist.has(raw.listingId) ? '#fff' : '#1a1a2e';
        c.fillText(raw.label, x, y);
      });
      c.restore();
    },
  };

  const ctx = els.scatterCanvas.getContext('2d');
  state.chart = new Chart(ctx, {
    type: 'scatter',
    data: { datasets: [oursDataset, dataset] },
    plugins: [labelPlugin],
    options: {
      responsive: true,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const r = ctx.raw;
              const lines = [r.title];
              lines.push(`£${(r.x || 0).toLocaleString()}  •  ${(r.y || 0).toLocaleString()} miles${r.year ? '  •  ' + r.year : ''}`);

              // Engine line: combine engine size + bhp + fuel + gearbox
              const engineParts = [];
              if (r.engineSize) engineParts.push(`${r.engineSize}L`);
              if (r.bhp) engineParts.push(`${r.bhp}bhp`);
              if (r.fuel) engineParts.push(r.fuel);
              if (r.transmission) engineParts.push(r.transmission);
              if (engineParts.length) lines.push(engineParts.join(' • '));

              // Dealer + location
              const dealerLine = [r.dealer, r.location].filter(Boolean).join(' • ');
              if (dealerLine) lines.push(dealerLine);

              if (r.dealRating) lines.push(`AT rating: ${r.dealRating}`);

              if (r.similarityReason && r.similarity !== 'ours') {
                lines.push(`Match: ${r.similarity} — ${r.similarityReason}`);
              }
              if (r.listingId !== '__ours__') {
                lines.push(state.shortlist.has(r.listingId) ? '✓ in shortlist' : 'Click to add');
              }
              return lines;
            },
          },
        },
      },
      scales: {
        x: {
          title: { display: true, text: 'Price (£)' },
          ticks: { callback: (v) => '£' + v.toLocaleString() },
        },
        y: {
          title: { display: true, text: 'Mileage' },
          ticks: { callback: (v) => v.toLocaleString() },
        },
      },
      onClick: (evt, items) => {
        if (!items.length) return;
        const item = items.find(i => i.datasetIndex === 1); // skip ours
        if (!item) return;
        const point = competitorPoints[item.index];
        if (!point || !point.listingId) return;
        toggleShortlist(point.listingId);
      },
      // Sync hover with the sidebar — when user moves over a chart point,
      // highlight the matching row.
      onHover: (evt, items) => {
        const item = items.find(i => i.datasetIndex === 1);
        const id = item ? competitorPoints[item.index]?.listingId : null;
        setHoverHighlight(id);
      },
    },
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

let _hoverHighlightId = null;
function setHoverHighlight(listingId) {
  if (_hoverHighlightId === listingId) return;
  _hoverHighlightId = listingId;
  document.querySelectorAll('.competitor-row').forEach((row) => {
    row.classList.toggle('hover-link', row.getAttribute('data-id') === listingId);
  });
  // Scroll the highlighted row into view if not visible
  if (listingId) {
    const row = document.querySelector(`.competitor-row[data-id="${CSS.escape(listingId)}"]`);
    if (row) {
      const r = row.getBoundingClientRect();
      const lr = els.competitorList.getBoundingClientRect();
      if (r.top < lr.top || r.bottom > lr.bottom) {
        row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }
}

/**
 * Sidebar-side hover: highlight the matching point on the chart by
 * temporarily setting it as the chart's "active" element.
 */
function highlightChartPoint(listingId) {
  if (!state.chart) return;
  const ds = state.chart.data.datasets[1];
  if (!ds) return;
  const idx = ds.data.findIndex((p) => p.listingId === listingId);
  if (idx >= 0) {
    state.chart.setActiveElements([{ datasetIndex: 1, index: idx }]);
    state.chart.tooltip.setActiveElements([{ datasetIndex: 1, index: idx }], { x: 0, y: 0 });
    state.chart.update();
  }
}

function clearChartHighlight() {
  if (!state.chart) return;
  state.chart.setActiveElements([]);
  state.chart.tooltip.setActiveElements([], { x: 0, y: 0 });
  state.chart.update();
}

function toggleShortlist(listingId) {
  if (state.shortlist.has(listingId)) {
    state.shortlist.delete(listingId);
  } else {
    if (state.shortlist.size >= 6) {
      showError('Maximum 6 vehicles in the shortlist. Remove one first.');
      setTimeout(hideError, 3000);
      return;
    }
    state.shortlist.add(listingId);
  }
  updateShortlistUI();
  if (state.chart) state.chart.update();
}

function updateShortlistUI() {
  els.shortlistCount.textContent = state.shortlist.size;
  els.confirmShortlistBtn.disabled = state.shortlist.size === 0;
  // Update .selected class on all visible competitor rows AND rejected
  // rows in place — avoids re-rendering and losing scroll position.
  document.querySelectorAll('.competitor-row').forEach((row) => {
    const id = row.getAttribute('data-id');
    row.classList.toggle('selected', state.shortlist.has(id));
  });
  document.querySelectorAll('.rejected-row[data-id]').forEach((row) => {
    const id = row.getAttribute('data-id');
    row.classList.toggle('selected', state.shortlist.has(id));
  });
}

/**
 * Render the always-visible competitor list beside the chart. Each row shows
 * the headline data plus the seller logo if extracted, and acts as a click
 * target for shortlisting (in addition to clicking the chart dot).
 */
function renderCompetitorList() {
  const items = state.accepted
    .filter((c) => c.price && c.mileage)
    .slice()
    .sort((a, b) => (a.price || 0) - (b.price || 0));

  if (!items.length) {
    els.competitorList.innerHTML = '<div style="color:#999; padding:20px; text-align:center;">No qualifying competitors found.</div>';
    return;
  }

  const colourFor = (sim) => {
    if (sim === 'match') return '#2a8c2a';
    if (sim === 'similar') return '#b67d00';
    if (sim === 'unknown') return '#5a7a8c';
    return '#999';
  };

  els.competitorList.innerHTML = items.map((c) => {
    const isSelected = state.shortlist.has(c.listingId);
    const engineParts = [
      c.engineSize ? `${c.engineSize}L` : null,
      c.bhp ? `${c.bhp}bhp` : null,
      c.fuel || null,
      c.transmission || null,
    ].filter(Boolean).join(' • ');
    const sim = c.similarity || 'unknown';

    const logoHtml = c.sellerLogoUrl
      ? `<img src="${escapeHtml(c.sellerLogoUrl)}" alt="${escapeHtml(c.dealer || 'logo')}" />`
      : `<div class="placeholder" style="background: ${colourFor(sim)};"></div>`;

    return `
      <div class="competitor-row ${isSelected ? 'selected' : ''}" data-id="${escapeHtml(c.listingId)}">
        <div class="letter-badge">${escapeHtml(c.label || '?')}</div>
        <div class="info">
          <div class="dealer-row">
            <div class="logo-cell">${logoHtml}</div>
            <div class="dealer-name">${escapeHtml(c.dealer || 'Unknown dealer')}${c.location ? `<span class="dealer-loc">${escapeHtml(c.location)}</span>` : ''}</div>
          </div>
          <div class="title">${escapeHtml(c.title || 'Untitled listing')}</div>
          <div class="stats">£${(c.price || 0).toLocaleString()} • ${(c.mileage || 0).toLocaleString()}mi • ${c.year || '?'}</div>
          ${engineParts ? `<div class="meta">${escapeHtml(engineParts)}</div>` : ''}
          <div class="badges">
            <span class="badge ${sim}">${sim}</span>
            ${c.dealRating ? `<span class="badge deal">${escapeHtml(c.dealRating)}</span>` : ''}
            ${c.url ? `<a href="${escapeHtml(c.url)}" target="_blank" class="badge" style="text-decoration:none;" onclick="event.stopPropagation();">view on AT ↗</a>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');

  els.competitorList.querySelectorAll('.competitor-row').forEach((row) => {
    const id = row.getAttribute('data-id');
    row.addEventListener('click', () => toggleShortlist(id));
    row.addEventListener('mouseenter', () => highlightChartPoint(id));
    row.addEventListener('mouseleave', () => clearChartHighlight());
  });
}

function renderRejected() {
  els.rejectedCount.textContent = state.rejected.length;
  // Rejected rows are now ALSO selectable for the shortlist — the dealer
  // may want to deep-compare against an outlier (e.g. an unusually-low-
  // mileage example). Click toggles inclusion in the shortlist; AT link
  // is shown separately and click-stopped.
  els.rejectedTbody.innerHTML = state.rejected.map(r => {
    const id = r.listingId || '';
    const isSelected = id && state.shortlist.has(id);
    const selectedClass = isSelected ? 'selected' : '';
    return `
    <tr class="rejected-row ${selectedClass}" data-id="${escapeHtml(id)}" style="cursor: ${id ? 'pointer' : 'default'};">
      <td>${isSelected ? '✓ ' : ''}${escapeHtml((r.title || '').slice(0, 60))}</td>
      <td>£${(r.price || 0).toLocaleString()} / ${(r.mileage || 0).toLocaleString()}mi / ${r.year || '?'}</td>
      <td>${escapeHtml(r.reason || '')}</td>
      <td>${escapeHtml(r.stage || '')}</td>
      <td>${r.url ? `<a href="${escapeHtml(r.url)}" target="_blank" onclick="event.stopPropagation();">view</a>` : ''}</td>
    </tr>
  `;
  }).join('');

  // Click handler — toggles shortlist for any rejected row that has a listingId
  els.rejectedTbody.querySelectorAll('.rejected-row[data-id]').forEach((row) => {
    const id = row.getAttribute('data-id');
    if (!id) return;
    row.addEventListener('click', () => toggleShortlist(id));
  });
}

function toggleRejected() {
  const open = els.rejectedList.style.display === 'block';
  els.rejectedList.style.display = open ? 'none' : 'block';
  els.rejectedToggle.classList.toggle('open', !open);
}

// ============================================
// Stage B: submit shortlist
// ============================================
async function submitShortlist() {
  if (!state.runId || state.shortlist.size === 0) return;
  hideError();
  els.confirmShortlistBtn.disabled = true;
  els.confirmShortlistBtn.textContent = 'Deep scraping… (60-180s)';
  appendProgress(`POST /api/insights/v2/${state.runId}/shortlist with ${state.shortlist.size} competitors`);
  els.stage1.classList.remove('hidden');

  try {
    const res = await fetch(`/api/insights/v2/${state.runId}/shortlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shortlistIds: [...state.shortlist] }),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Deep run failed');

    appendProgress(`✅ Deep complete - ${data.deepResults?.length || 0} analyses, total £${(data.costs?.total ?? data.costs?.scraping + data.costs?.ai ?? 0).toFixed(4)}`);
    renderStage3(data.deepResults || []);
    renderStage4(data.recommendation, data.costs);
    loadCostBanner();
  } catch (e) {
    showError(e.message);
  } finally {
    els.confirmShortlistBtn.disabled = false;
    els.confirmShortlistBtn.textContent = 'Run deep comparison →';
  }
}

function renderStage3(deepResults) {
  els.stage3.classList.remove('hidden');
  els.deepResults.innerHTML = deepResults.map((c, i) => `
    <div class="competitor-card">
      <div class="head">
        <div class="thumb">
          ${c.screenshotUrl ? `<a href="${escapeHtml(c.screenshotUrl)}" target="_blank"><img src="${escapeHtml(c.screenshotUrl)}" alt="screenshot" /></a>` : '<div style="padding: 50px 20px; text-align: center; color: #999; font-size: 12px;">No screenshot</div>'}
        </div>
        <div class="meta">
          <h3>Competitor ${i + 1}: ${escapeHtml(c.title || '')}</h3>
          <div class="info">
            <span>£${(c.price || 0).toLocaleString()}</span>
            <span>${(c.mileage || 0).toLocaleString()} miles</span>
            <span>${c.year || '?'}</span>
            ${c.similarity ? `<span class="pill ${c.similarity}">${c.similarity}</span>` : ''}
          </div>
          ${c.sourceUrl || c.url ? `<a href="${escapeHtml(c.sourceUrl || c.url)}" target="_blank">View on AutoTrader →</a>` : ''}
          ${c.error ? `<div class="error" style="margin-top:8px;">${escapeHtml(c.error)}</div>` : ''}
        </div>
      </div>
      <div class="pros-cons">
        <div class="pros">
          <h4>Their selling points</h4>
          <ul>${(c.pros || []).map(p => `<li>${escapeHtml(p)}</li>`).join('') || '<li style="color:#999;">none</li>'}</ul>
        </div>
        <div class="cons">
          <h4>Their weaknesses</h4>
          <ul>${(c.cons || []).map(p => `<li>${escapeHtml(p)}</li>`).join('') || '<li style="color:#999;">none</li>'}</ul>
        </div>
      </div>
      ${renderFeatureComparison(c.featureComparison)}
      ${c.notes ? `<div class="notes">${escapeHtml(c.notes)}</div>` : ''}
    </div>
  `).join('');
}

function renderFeatureComparison(cmp) {
  if (!cmp || !cmp.summary) return '';
  const adv = cmp.summary.weHaveTheyDont;
  const dis = cmp.summary.theyHaveWeDont;
  const shared = cmp.summary.shared;

  const tierBadge = (count, tier) => count > 0
    ? `<span class="tier-pill tier-${tier}">${count} ${tier}</span>`
    : '';

  const renderTierList = (group) => {
    const order = ['high', 'standard', 'minor'];
    const parts = [];
    for (const tier of order) {
      const items = (group?.[tier] || []);
      if (!items.length) continue;
      parts.push(`<ul class="tier-list tier-${tier}">${items
        .map(f => `<li><span class="fname">${escapeHtml(f.name)}</span>${f.category ? `<span class="fcat">${escapeHtml(f.category)}</span>` : ''}</li>`)
        .join('')}</ul>`);
    }
    return parts.join('') || '<div class="tier-empty">none</div>';
  };

  const sharedSummary = `${shared.total} feature${shared.total === 1 ? '' : 's'} shared`
    + (shared.high ? ` (${shared.high} high)` : '');

  return `
    <div class="feature-comparison">
      <div class="fc-header">
        <h4>Feature comparison</h4>
        <div class="fc-summary">
          <span class="fc-summary-block adv">+${adv.total} ours ${tierBadge(adv.high, 'high')}${tierBadge(adv.standard, 'standard')}${tierBadge(adv.minor, 'minor')}</span>
          <span class="fc-summary-block dis">−${dis.total} theirs ${tierBadge(dis.high, 'high')}${tierBadge(dis.standard, 'standard')}${tierBadge(dis.minor, 'minor')}</span>
          <span class="fc-summary-block shared">${sharedSummary}</span>
        </div>
      </div>
      <div class="fc-grid">
        <div class="fc-col fc-adv">
          <div class="fc-col-head">We have, they don't</div>
          ${renderTierList(cmp.weHaveTheyDont)}
        </div>
        <div class="fc-col fc-dis">
          <div class="fc-col-head">They have, we don't</div>
          ${renderTierList(cmp.theyHaveWeDont)}
        </div>
      </div>
    </div>
  `;
}

function renderStage4(recommendation, costs) {
  els.stage4.classList.remove('hidden');
  els.recommendationBox.textContent = recommendation || '(no recommendation produced)';
  if (costs) {
    const total = costs.total ?? ((costs.ai || 0) + (costs.scraping || 0));
    els.costSummary.textContent =
      `Run cost: £${total.toFixed(4)} (AI £${(costs.ai || 0).toFixed(4)} + scrape £${(costs.scraping || 0).toFixed(4)})`;
  }
  // Mirror the header "Usage data" toggle: the per-run cost line is only
  // visible when the dealer has explicitly opened the usage panel.
  const usageOpen = !els.costBanner.classList.contains('hidden');
  els.costSummary.classList.toggle('hidden', !usageOpen);
  els.stage4.scrollIntoView({ behavior: 'smooth' });
}

// ============================================
// Helpers
// ============================================
function appendProgress(line) {
  const ts = new Date().toLocaleTimeString();
  els.progressBox.textContent += `\n[${ts}] ${line}`;
  els.progressBox.scrollTop = els.progressBox.scrollHeight;
}

function showError(msg) {
  els.errorBox.textContent = msg;
  els.errorBox.classList.remove('hidden');
}

function hideError() {
  els.errorBox.classList.add('hidden');
  els.errorBox.textContent = '';
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
