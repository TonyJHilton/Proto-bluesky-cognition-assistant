/**
 * v2 Insight pipeline orchestrator.
 *
 * Replaces the v1 black-box "find 8 closest, scrape, generate insights" flow
 * with a transparent, dealer-driven pipeline:
 *
 *   1. Lightweight AT search (multi-page list overview)
 *   2. Hard pre-filter on price/mileage/year — REJECTS kept with reasons
 *   3. Cheap Haiku version-matcher (cached) — REJECTS kept with reasons
 *   ── pause: dealer picks shortlist on the chart ──
 *   4. Deep scrape (Playwright + signals) for each shortlisted competitor
 *   5. Sonnet per-competitor pros/cons table
 *   6. Sonnet final natural-language recommendation
 *
 * v1's insight-service.js is left untouched.
 */

import Anthropic from '@anthropic-ai/sdk';
import * as db from './database.js';
import * as scraper from './competitor-service-v2/autotrader-pw.js';
import { classifyDerivative } from './derivative-cache.js';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Sonnet 4.6 pricing per million tokens (GBP — matches v1 conventions)
const PRICING = { input: 2.40, output: 12.00 };
const SONNET_MODEL = 'claude-sonnet-4-6';

// ============================================
// Public API
// ============================================

/**
 * Stage A: kick off a v2 run, fetch listings, pre-filter, version-match.
 * Returns the run record with `status='awaiting_shortlist'`.
 */
async function startRun(stockId, options = {}) {
  const { radius = 50, postcode = null, maxPages = 5 } = options;

  const vehicle = db.getVehicle(stockId);
  if (!vehicle) {
    throw new Error(`Vehicle ${stockId} not found`);
  }

  const dealerships = db.getDealerships();
  const dealership = dealerships.find((d) => d.id === vehicle.dealership_id) || dealerships[0];
  const searchPostcode = postcode || dealership?.postcode || 'CV3 2UB';

  const searchParams = buildSearchParams(vehicle, searchPostcode, radius);

  const runId = db.createInsightRunV2({
    stockId: vehicle.stock_id,
    dealershipId: vehicle.dealership_id,
    status: 'searching',
    searchParams,
  });

  console.log(`\n${'='.repeat(60)}`);
  console.log(`🔬 V2 INSIGHT RUN ${runId} for stock ${stockId}`);
  console.log(`   ${vehicle.manufacturer} ${vehicle.model} ${vehicle.derivative || ''}`);
  console.log(`   £${vehicle.price?.toLocaleString()} | ${vehicle.mileage?.toLocaleString()} miles | ${vehicle.year_of_manufacture}`);
  console.log('='.repeat(60));

  const costs = { scraping: 0, ai: 0 };

  try {
    // Step 1
    console.log(`\n📡 Step 1: searching AutoTrader (up to ${maxPages} pages)...`);
    const { listings, pagesFetched, searchUrl } = await scraper.searchListPage(searchParams, {
      maxPages,
      onProgress: (msg) => console.log(`   ${msg}`),
    });
    console.log(`   ${listings.length} listings across ${pagesFetched} pages`);

    // Step 1.5: recover any cards that didn't fully load on the search page
    // by visiting each detail page. Cheap-ish and far more reliable than just
    // waiting longer on the search page.
    const incompleteCount = listings.filter((l) => l.incompleteFromList).length;
    if (incompleteCount > 0) {
      console.log(`\n🔄 Step 1.5: recovering ${incompleteCount} incomplete listings from detail pages...`);
      const r = await scraper.recoverIncompleteListings(listings, {
        concurrency: 3,
        onProgress: (msg) => console.log(`   ${msg}`),
      });
      console.log(`   recovered ${r.recovered}/${r.attempted}, still missing ${r.stillMissing} (likely POA / sold)`);
    }
    // After recovery, drop any genuinely incomplete listings — we tried, they
    // really have no price/mileage available.
    const usableListings = listings.filter((l) => l.price && l.mileage);
    const droppedAfterRecovery = listings.length - usableListings.length;
    if (droppedAfterRecovery > 0) {
      console.log(`   dropped ${droppedAfterRecovery} listings with no recoverable price/mileage`);
    }

    // Step 2
    console.log(`\n🚦 Step 2: pre-filtering on price/mileage/year + exact-stock exclusion...`);
    const ownStock = db.getOwnStockForModel(vehicle.manufacturer, vehicle.model);
    console.log(`   our same-model stock: ${ownStock.length} active vehicles to match against`);
    const { kept: prefiltered, rejected: rejectedPrefilter, yearTolerance, mileageBand } = prefilter(vehicle, usableListings, ownStock);
    const reintroducedCount = prefiltered.filter((l) => l.mileageReintroduced).length;
    console.log(`   kept ${prefiltered.length}, rejected ${rejectedPrefilter.length} (year ±${yearTolerance}y, mileage ±${mileageBand?.toLocaleString()}mi${reintroducedCount > 0 ? `, ${reintroducedCount} reintroduced as closest` : ''})`);

    // Step 3
    console.log(`\n🧠 Step 3: Haiku version-matching against "${vehicle.derivative || '?'}"...`);
    const { accepted, rejected: rejectedVersion, costGbp: versionCost } = await runVersionMatch(
      vehicle,
      prefiltered
    );
    costs.ai += versionCost;
    console.log(`   accepted ${accepted.length}, rejected ${rejectedVersion.length}, AI cost £${versionCost.toFixed(4)}`);

    // Step 3.5: enrich the accepted listings with headline detail-page info
    // (dealer name, fuel/gearbox, deal rating, body type, engine) so the chart
    // tooltips can show meaningful context. Skips any listing already visited
    // during the recovery pass.
    if (accepted.length) {
      console.log(`\n✨ Step 3.5: enriching accepted listings with detail-page headlines...`);
      const enr = await scraper.enrichListings(accepted, {
        concurrency: 3,
        onProgress: (msg) => console.log(`   ${msg}`),
      });
      console.log(`   enriched ${enr.enriched}/${enr.attempted} (skipped any already visited during recovery)`);
    }

    const allRejected = [...rejectedPrefilter, ...rejectedVersion];

    db.updateInsightRunV2(runId, {
      status: 'awaiting_shortlist',
      chart_ready_at: new Date().toISOString(),
      accepted_competitors: accepted,
      rejected_competitors: allRejected,
      ai_cost_gbp: costs.ai,
      total_cost_gbp: costs.scraping + costs.ai,
    });

    return {
      runId,
      status: 'awaiting_shortlist',
      vehicle: serialiseVehicle(vehicle),
      accepted,
      rejected: allRejected,
      searchUrl,
      pagesFetched,
      costs,
    };
  } catch (e) {
    console.error(`❌ Run ${runId} failed at startRun:`, e.message);
    db.updateInsightRunV2(runId, {
      status: 'failed',
      completed_at: new Date().toISOString(),
      error_message: e.message,
    });
    throw e;
  }
}

/**
 * Stage B: deep-scrape the dealer's shortlist and produce pros/cons + final recommendation.
 */
async function submitShortlist(runId, shortlistIds) {
  const run = db.getInsightRunV2(runId);
  if (!run) throw new Error(`Run ${runId} not found`);
  if (run.status === 'complete') {
    return { runId, ...buildResultPayload(run) };
  }
  if (run.status !== 'awaiting_shortlist') {
    throw new Error(`Run ${runId} is in status '${run.status}', not awaiting_shortlist`);
  }
  if (!Array.isArray(shortlistIds) || !shortlistIds.length) {
    throw new Error('shortlistIds must be a non-empty array');
  }
  if (shortlistIds.length > 6) {
    throw new Error('Shortlist may not exceed 6 vehicles');
  }

  const vehicle = db.getVehicle(run.stock_id);
  if (!vehicle) throw new Error(`Vehicle ${run.stock_id} no longer in inventory`);

  const accepted = run.accepted_competitors || [];
  const rejected = run.rejected_competitors || [];
  // The dealer can shortlist BOTH accepted listings AND items from the
  // rejected list (e.g. an unusually-low-mileage outlier they want to
  // compare against). Look in both pools for each requested ID.
  const shortlist = shortlistIds
    .map((id) => {
      const inAccepted = accepted.find((c) => c.listingId === id || c.listingId === String(id));
      if (inAccepted) return inAccepted;
      const inRejected = rejected.find((c) => c.listingId === id || c.listingId === String(id));
      if (inRejected) return { ...inRejected, fromRejected: true };
      return null;
    })
    .filter(Boolean);

  if (!shortlist.length) {
    throw new Error('None of the shortlistIds matched accepted or rejected competitors');
  }

  db.updateInsightRunV2(runId, {
    status: 'deep_scraping',
    shortlist_submitted_at: new Date().toISOString(),
    shortlist_ids: shortlistIds,
  });

  const costs = {
    scraping: Number(run.scraping_cost_gbp) || 0,
    ai: Number(run.ai_cost_gbp) || 0,
  };

  try {
    // Step 4 — deep scrape (sequential to avoid hammering AT)
    console.log(`\n🔎 Step 4: deep-scraping ${shortlist.length} shortlisted competitors...`);
    const deepScraped = [];
    for (let i = 0; i < shortlist.length; i++) {
      const c = shortlist[i];
      console.log(`   [${i + 1}/${shortlist.length}] ${c.title?.slice(0, 60)}`);
      try {
        const detail = await scraper.deepScrapeListing(c.url, {
          onProgress: (msg) => console.log(`      ${msg}`),
        });
        deepScraped.push({ overview: c, detail });
      } catch (e) {
        console.error(`      Failed: ${e.message}`);
        deepScraped.push({ overview: c, detail: null, error: e.message });
      }
    }

    // Step 5 — per-competitor analysis
    console.log(`\n📋 Step 5: Sonnet per-competitor pros/cons...`);
    const deepResults = [];
    for (const item of deepScraped) {
      if (!item.detail) {
        deepResults.push({
          ...item.overview,
          pros: [],
          cons: [],
          missingFeatures: [],
          screenshotUrl: null,
          error: item.error || 'Deep scrape failed',
        });
        continue;
      }
      const analysis = await analyseCompetitor(vehicle, item.overview, item.detail);
      costs.ai += analysis.costGbp;
      deepResults.push({
        ...item.overview,
        screenshotUrl: item.detail.screenshotUrl,
        sourceUrl: item.detail.url,
        pros: analysis.pros,
        cons: analysis.cons,
        missingFeatures: analysis.missingFeatures,
        notes: analysis.notes,
      });
    }

    // Step 6 — final recommendation
    console.log(`\n🎯 Step 6: Sonnet final recommendation...`);
    const recommendation = await finalRecommendation(vehicle, deepResults);
    costs.ai += recommendation.costGbp;

    const totalCost = costs.scraping + costs.ai;

    db.updateInsightRunV2(runId, {
      status: 'complete',
      completed_at: new Date().toISOString(),
      deep_results: deepResults,
      final_recommendation: recommendation.text,
      ai_cost_gbp: costs.ai,
      scraping_cost_gbp: costs.scraping,
      total_cost_gbp: totalCost,
    });

    console.log(`\n${'='.repeat(60)}`);
    console.log(`✅ V2 RUN ${runId} COMPLETE — total £${totalCost.toFixed(4)} (AI £${costs.ai.toFixed(4)} + scrape £${costs.scraping.toFixed(4)})`);
    console.log('='.repeat(60) + '\n');

    return {
      runId,
      status: 'complete',
      vehicle: serialiseVehicle(vehicle),
      accepted,
      rejected: run.rejected_competitors || [],
      deepResults,
      recommendation: recommendation.text,
      costs,
    };
  } catch (e) {
    console.error(`❌ Run ${runId} failed at submitShortlist:`, e.message);
    db.updateInsightRunV2(runId, {
      status: 'failed',
      completed_at: new Date().toISOString(),
      error_message: e.message,
    });
    throw e;
  }
}

/**
 * Read a saved run for re-opening / page refresh.
 */
function getRun(runId) {
  const run = db.getInsightRunV2(runId);
  if (!run) return null;
  const vehicle = db.getVehicle(run.stock_id);
  return {
    runId,
    status: run.status,
    startedAt: run.started_at,
    completedAt: run.completed_at,
    vehicle: vehicle ? serialiseVehicle(vehicle) : null,
    accepted: run.accepted_competitors || [],
    rejected: run.rejected_competitors || [],
    shortlistIds: run.shortlist_ids || [],
    deepResults: run.deep_results || [],
    recommendation: run.final_recommendation || null,
    costs: {
      scraping: run.scraping_cost_gbp,
      ai: run.ai_cost_gbp,
      total: run.total_cost_gbp,
    },
    error: run.error_message || null,
  };
}

function listRuns(opts) {
  return db.listInsightRunsV2(opts);
}

// ============================================
// Internals
// ============================================

function buildSearchParams(vehicle, postcode, radius) {
  const params = {
    postcode,
    radius,
    make: vehicle.manufacturer,
    model: vehicle.model,
  };
  // No price/mileage windowing on the AT search — we want the full set of
  // relevant vehicles regardless of price; the dealer can see them on the
  // chart and judge themselves whether outliers are worth thinking about.
  // Wide year window — prefilter will narrow adaptively.
  if (vehicle.year_of_manufacture) {
    params.minYear = vehicle.year_of_manufacture - 7;
    params.maxYear = vehicle.year_of_manufacture + 7;
  }
  return params;
}

/**
 * Pre-filter with adaptive year window. Price and mileage are NOT filtered
 * any more — the dealer wants to see relevant cars regardless of price (a
 * cheaper or pricier one is still useful market context).
 *
 * Year tolerance starts tight (±3y), widens by +2y up to ±9y if fewer than
 * MIN_KEPT cars survive — so we always show the dealer at least a handful of
 * matches when they exist, without polluting common-model results with
 * cars way outside the right age bracket.
 */
function prefilter(ourVehicle, listings, ownStock = [], minKept = 3) {
  const ourYear = ourVehicle.year_of_manufacture || 0;

  // Step 1: own-listing exclusion runs unconditionally
  const stockExcluded = [];
  const restAfterOwn = [];
  for (const l of listings) {
    const ownMatch = findMatchingOwnStock(l, ownStock);
    if (ownMatch) {
      stockExcluded.push({
        ...l,
        stage: 'own_listing',
        reason: `matches our own stock #${ownMatch.stock.stock_id} (${ownMatch.stock.year_of_manufacture} • £${(ownMatch.stock.price || 0).toLocaleString()} • ${(ownMatch.stock.mileage || 0).toLocaleString()}mi @ ${ownMatch.stock.city || '?'}) — ${ownMatch.reason}`,
      });
    } else {
      restAfterOwn.push(l);
    }
  }

  // Step 2: adaptive year filter — start at ±3, widen by +2 until enough survive
  const yearWindowsToTry = [3, 5, 7, 9];
  let kept = [];
  let yearRejected = [];
  let usedTolerance = yearWindowsToTry[yearWindowsToTry.length - 1];

  for (const tol of yearWindowsToTry) {
    kept = [];
    yearRejected = [];
    for (const l of restAfterOwn) {
      if (ourYear > 0 && l.year && Math.abs(l.year - ourYear) > tol) {
        yearRejected.push({
          ...l,
          stage: 'prefilter',
          reason: `year ${l.year} differs from ours (${ourYear}) by > ${tol} (current tolerance)`,
        });
      } else {
        kept.push(l);
      }
    }
    usedTolerance = tol;
    if (kept.length >= minKept) break;
    // Otherwise widen and re-filter the same listings — cheap, no re-scrape
  }

  // Step 3: mileage filter — absolute ±15,000mi band. If fewer than minKept
  // listings survive, reintroduce the closest mileage-rejected items in
  // order of distance until we have at least minKept (so we always show
  // the dealer something on the chart, even when their car is
  // significantly higher- or lower-mileage than the local market).
  //
  // This replaces the old percentage-based filter (±2× mileage) which
  // didn't work for low-mileage cars — e.g. a 5,000mi car had a 1.5k-15k
  // band, excluding most of the market.
  const ourMileage = ourVehicle.mileage || 0;
  const MILEAGE_BAND = 15000;
  let finalKept = kept;
  let mileageRejected = [];
  if (ourMileage > 0) {
    const insideBand = [];
    const outsideBand = [];
    for (const l of kept) {
      if (l.mileage && Math.abs(l.mileage - ourMileage) > MILEAGE_BAND) {
        outsideBand.push({ ...l, _milesDiff: Math.abs(l.mileage - ourMileage) });
      } else {
        insideBand.push(l);
      }
    }
    finalKept = insideBand;
    if (insideBand.length < minKept && outsideBand.length > 0) {
      // Reintroduce the closest by mileage diff until we hit minKept
      const sortedByCloseness = outsideBand.slice().sort((a, b) => a._milesDiff - b._milesDiff);
      const needed = minKept - insideBand.length;
      const reintroduced = sortedByCloseness.slice(0, needed).map((r) => {
        const { _milesDiff, ...clean } = r;
        return { ...clean, mileageReintroduced: true, mileageDiff: _milesDiff };
      });
      finalKept = [...insideBand, ...reintroduced];
      const reintroducedIds = new Set(reintroduced.map((r) => r.listingId || r.url));
      mileageRejected = sortedByCloseness
        .filter((r) => !reintroducedIds.has(r.listingId || r.url))
        .map((r) => {
          const { _milesDiff, ...clean } = r;
          return {
            ...clean,
            stage: 'prefilter',
            reason: `mileage diff ${Math.round(_milesDiff).toLocaleString()}mi exceeds ±${MILEAGE_BAND.toLocaleString()}mi band (closest reintroduced to reach min ${minKept})`,
          };
        });
    } else {
      mileageRejected = outsideBand.map((r) => {
        const { _milesDiff, ...clean } = r;
        return {
          ...clean,
          stage: 'prefilter',
          reason: `mileage diff ${Math.round(_milesDiff).toLocaleString()}mi exceeds ±${MILEAGE_BAND.toLocaleString()}mi band`,
        };
      });
    }
  }

  return {
    kept: finalKept,
    rejected: [...stockExcluded, ...yearRejected, ...mileageRejected],
    yearTolerance: usedTolerance,
    mileageBand: MILEAGE_BAND,
  };
}

/**
 * Look for a row in our own stock that closely matches an AT listing on
 * price + mileage + year + town + headline. Headline match (does the AT
 * listing title contain our derivative tokens?) is the strongest signal —
 * two unrelated cars sharing the other four AND the same headline is
 * vanishingly unlikely.
 *
 * Tolerances:
 *   price:    ±£250 OR ±0.5%, whichever is larger
 *   mileage:  ±300 OR ±2%, whichever is larger
 *   year:     exact match
 *   town:     case-insensitive match (only enforced if both sides have a town)
 *   headline: ≥70% of our derivative's distinctive tokens appear in the AT title
 */
function findMatchingOwnStock(listing, ownStock) {
  if (!listing.price || !listing.mileage || !listing.year) return null;
  const listingTown = (listing.location || '').trim().toLowerCase();
  const listingTitleLower = (listing.title || '').toLowerCase();

  for (const stock of ownStock) {
    if (!stock.price || !stock.mileage || !stock.year_of_manufacture) continue;
    if (stock.year_of_manufacture !== listing.year) continue;

    const priceTol = Math.max(250, stock.price * 0.005);
    if (Math.abs(stock.price - listing.price) > priceTol) continue;

    const milesTol = Math.max(300, stock.mileage * 0.02);
    if (Math.abs(stock.mileage - listing.mileage) > milesTol) continue;

    const stockTown = (stock.city || stock.friendly_location || '').trim().toLowerCase();
    if (listingTown && stockTown && listingTown !== stockTown) continue;

    // Headline / derivative match — without this, two coincidentally-matching
    // cars at the same town would falsely match. With it, the chance of a
    // false positive is essentially nil.
    const ourDerivClean = trimToTrimWords(stock.derivative || '');
    const tokens = ourDerivClean
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 1);
    if (!tokens.length) continue; // can't safely confirm — let it through
    const matchedTokens = tokens.filter((t) => listingTitleLower.includes(t));
    if (matchedTokens.length / tokens.length < 0.7) continue;

    const townPhrase = listingTown && stockTown ? ', same town' : '';
    return {
      stock,
      reason:
        `same year, price within £${Math.round(Math.abs(stock.price - listing.price))}, ` +
        `mileage within ${Math.abs(stock.mileage - listing.mileage)}mi${townPhrase}, ` +
        `headline contains ${matchedTokens.length}/${tokens.length} of our derivative tokens`,
    };
  }
  return null;
}

async function runVersionMatch(ourVehicle, prefiltered) {
  const accepted = [];
  const rejected = [];
  let costGbp = 0;
  const ourDerivRaw = ourVehicle.derivative || ourVehicle.model_variant_description || '';
  const ourDeriv = trimToTrimWords(ourDerivRaw); // strip "Hatchback 5dr Petrol Manual Euro 6 (90 ps)"

  for (const l of prefiltered) {
    // inferDerivative strips year/make/model from the title. The result
    // may legitimately be a single word (GTI, Titanium, Allure...) — that's
    // fine. But if it's null/empty AND the raw title is also just year/make/model,
    // the AT card genuinely has no trim info to compare on.
    const stripped = inferDerivative(l.title, ourVehicle);
    const theirDeriv = stripped || (l.title || '').trim();

    if (!ourDeriv && !theirDeriv) {
      accepted.push({
        ...l,
        similarity: 'unknown',
        similarityReason: 'no derivative info on either side - included for completeness',
      });
      continue;
    }

    // If after stripping make/model/year there's nothing left, the title is
    // just "<year> <make> <model>" with no trim. Recovery should have caught
    // this; if it didn't (recovery failed, or AT detail page also lacks
    // detail), keep on the chart as unknown rather than asking Haiku.
    if (!stripped || stripped.length < 2) {
      accepted.push({
        ...l,
        similarity: 'unknown',
        similarityReason: 'AT listing only shows year/make/model, no trim info to compare',
      });
      continue;
    }

    // If only ours is missing, we can still get value out of Haiku by passing
    // make/model alone — but Haiku's job is to compare TWO trims so there's
    // no point. Mark as unknown with a clearer message.
    if (!ourDeriv) {
      accepted.push({
        ...l,
        similarity: 'unknown',
        similarityReason: 'your vehicle has no derivative recorded in Cognition - cannot match precisely',
      });
      continue;
    }

    let result;
    try {
      result = await classifyDerivative(ourVehicle.manufacturer, ourVehicle.model, ourDeriv, theirDeriv);
    } catch (e) {
      console.error(`   Haiku failed for "${theirDeriv}": ${e.message}`);
      accepted.push({ ...l, similarity: 'unknown', similarityReason: `classify error: ${e.message}` });
      continue;
    }
    costGbp += result.costGbp;

    if (result.verdict === 'reject') {
      rejected.push({
        ...l,
        stage: 'version_match',
        reason: `version mismatch: ${result.reasoning || 'not comparable'}`,
        ourDerivative: ourDeriv,
        theirDerivative: theirDeriv,
      });
    } else {
      accepted.push({
        ...l,
        similarity: result.verdict,
        similarityReason: result.reasoning,
        ourDerivative: ourDeriv,
        theirDerivative: theirDeriv,
      });
    }
  }
  return { accepted, rejected, costGbp };
}

/**
 * Strip make/model/year/reg-plate noise from an AT card title so what's left
 * is roughly the trim. Falls back to the original (cleaned) title rather than
 * returning null, so Haiku always gets something to compare.
 */
function inferDerivative(title, ourVehicle) {
  if (!title) return null;
  let s = ` ${title} `;

  if (ourVehicle.manufacturer) {
    const re = new RegExp(`\\b${escapeRegex(ourVehicle.manufacturer)}\\b`, 'gi');
    s = s.replace(re, ' ');
  }
  if (ourVehicle.model) {
    const re = new RegExp(`\\b${escapeRegex(ourVehicle.model)}\\b`, 'gi');
    s = s.replace(re, ' ');
  }
  s = s.replace(/\b20\d{2}\b/g, ' ');                 // year e.g. 2019
  s = s.replace(/\(\d{2}\s*(?:reg|plate)\)/gi, ' ');  // (68 reg)
  s = s.replace(/\s+/g, ' ').trim();
  return s.slice(0, 100) || null;
}

/**
 * Cognition derivatives are extremely verbose, e.g.
 *   "1.2 Dualjet SZ-T Hatchback 5dr Petrol Manual Euro 6 (s/s) (90 ps)"
 * Haiku compares better against compact trims, so strip the boilerplate.
 */
function trimToTrimWords(s) {
  if (!s) return '';
  let out = ` ${s} `;
  out = out.replace(/\b(hatchback|saloon|estate|coupe|coupé|convertible|cabriolet|suv|crossover|mpv|pickup)\b/gi, ' ');
  out = out.replace(/\b\dd?r\b/gi, ' ');               // "5dr", "3dr"
  out = out.replace(/\beuro\s*\d+\b/gi, ' ');          // "Euro 6"
  out = out.replace(/\(s\/s\)/gi, ' ');                // start-stop marker
  out = out.replace(/\(\d+\s*ps\)/gi, ' ');            // power rating
  out = out.replace(/\b(petrol|diesel|hybrid|electric|phev|mhev|manual|automatic|auto|cvt)\b/gi, ' ');
  out = out.replace(/\s+/g, ' ').trim();
  return out;
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function analyseCompetitor(ourVehicle, overview, detail) {
  // Compact the signals payload for the prompt
  const signals = detail.signals || {};
  const signalsBrief = {
    title: signals.title,
    meta: signals.meta,
    jsonLd: signals.jsonLd?.slice(0, 2),
    keyValuePairs: signals.keyValuePairs?.slice(0, 60),
    bodyText: (signals.bodyText || '').slice(0, 6000),
    imageCount: signals.imageCount,
  };

  // Cognition's marketing narrative is in `notes` (long-form description),
  // with shorter `description` and `attention_grabber` fields alongside.
  const ourNarrative = (ourVehicle.notes || ourVehicle.description || '').trim();

  const ourSummary = `
- ${ourVehicle.manufacturer} ${ourVehicle.model} ${ourVehicle.derivative || ''}
- Year ${ourVehicle.year_of_manufacture || '?'}, ${ourVehicle.mileage?.toLocaleString() || '?'} miles
- £${ourVehicle.price?.toLocaleString() || '?'}, ${ourVehicle.fuel_type || '?'}, ${ourVehicle.transmission || '?'}
- Engine: ${ourVehicle.engine_size_litres || '?'}L, ${ourVehicle.bhp || '?'} BHP
- Owners: ${ourVehicle.previous_owners ?? '?'}, Service history: ${ourVehicle.service_history || '?'}
- Photos: ${ourVehicle.image_count || 0}
- Options (raw): ${(ourVehicle.options || ourVehicle.features || '').slice(0, 1500)}
${ourNarrative ? `- Description: ${ourNarrative.slice(0, 600)}${ourNarrative.length > 600 ? '...' : ''}` : ''}`.trim();

  const theirSummary = `
- ${overview.title}
- £${overview.price?.toLocaleString() || '?'}, ${overview.mileage?.toLocaleString() || '?'} miles, year ${overview.year || '?'}
- AT URL: ${detail.url}
- Photos visible: ${signals.imageCount}`.trim();

  const prompt = `You are advising a UK car dealer comparing one of their cars to a single competitor on AutoTrader.

OUR CAR:
${ourSummary}

THIS COMPETITOR:
${theirSummary}

THIS COMPETITOR'S LISTING SIGNALS (raw, extracted from the page):
${JSON.stringify(signalsBrief, null, 2)}

Produce a structured JSON analysis. Be SPECIFIC about features and equipment named on the page. Only call out things actually evident in the signals — never invent. Where signals are silent on something, say so rather than assume.

Return ONLY valid JSON, no prose, no markdown fences:
{
  "pros": [
    "Short bullet - a selling point THIS COMPETITOR has (esp. one we don't)",
    "..."
  ],
  "cons": [
    "Short bullet - a weakness vs ours, or something theirs is missing",
    "..."
  ],
  "missingFeatures": [
    "Feature/spec they appear to be missing that WE have"
  ],
  "notes": "One short paragraph of overall positioning vs ours"
}

Aim for 3-6 items per array. Lead with the most material differences.`;

  const response = await client.messages.create({
    model: SONNET_MODEL,
    max_tokens: 1200,
    messages: [{ role: 'user', content: prompt }],
  });

  const costGbp =
    (response.usage.input_tokens / 1_000_000) * PRICING.input +
    (response.usage.output_tokens / 1_000_000) * PRICING.output;
  console.log(
    `💰 AI Cost: £${costGbp.toFixed(4)} | Sonnet | v2 per-competitor analysis | ${response.usage.input_tokens.toLocaleString()} in / ${response.usage.output_tokens.toLocaleString()} out tokens`
  );

  const text = response.content[0]?.text || '{}';
  const parsed = parseJsonLoose(text);
  return {
    pros: Array.isArray(parsed.pros) ? parsed.pros : [],
    cons: Array.isArray(parsed.cons) ? parsed.cons : [],
    missingFeatures: Array.isArray(parsed.missingFeatures) ? parsed.missingFeatures : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
    costGbp,
  };
}

async function finalRecommendation(ourVehicle, deepResults) {
  const tableSummary = deepResults
    .map((c, i) => {
      return `Competitor ${i + 1}: ${c.title} — £${c.price?.toLocaleString() || '?'}, ${c.mileage?.toLocaleString() || '?'} miles
  Pros: ${(c.pros || []).slice(0, 4).join(' | ') || '(none)'}
  Cons: ${(c.cons || []).slice(0, 4).join(' | ') || '(none)'}
  Missing vs ours: ${(c.missingFeatures || []).slice(0, 4).join(' | ') || '(none)'}`;
    })
    .join('\n\n');

  // Cognition stores the marketing narrative in `notes` (a long-form
  // description), with `description` and `attention_grabber` as separate
  // shorter fields. Surface ALL three to Sonnet so the recommendation
  // doesn't tell the dealer to "write a description" when they already
  // have rich content in notes.
  const ourNarrative = (ourVehicle.notes || ourVehicle.description || '').trim();
  const ourGrabber = (ourVehicle.attention_grabber || '').trim();

  const prompt = `You are a senior UK used-car retail consultant advising a dealer how to improve their listing for one of their vehicles after reviewing 4-6 competitors.

OUR CAR:
- ${ourVehicle.manufacturer} ${ourVehicle.model} ${ourVehicle.derivative || ''}
- £${ourVehicle.price?.toLocaleString()} | ${ourVehicle.mileage?.toLocaleString()} miles | ${ourVehicle.year_of_manufacture}
- ${ourVehicle.fuel_type || '?'} ${ourVehicle.transmission || '?'} | ${ourVehicle.image_count || 0} photos
- Description / notes present: ${ourNarrative ? `yes (${ourNarrative.length} chars)` : 'no'}
- Attention grabber: ${ourGrabber ? `"${ourGrabber}"` : 'none set'}
- Owners: ${ourVehicle.previous_owners ?? '?'} | Service history: ${ourVehicle.service_history || '?'}
${ourNarrative ? `\nOUR EXISTING DESCRIPTION (so you don't recommend "write one" if it already says enough):\n${ourNarrative.slice(0, 1500)}${ourNarrative.length > 1500 ? '... [truncated]' : ''}\n` : ''}

COMPETITORS REVIEWED:
${tableSummary}

Write a focused recommendation (250-450 words) telling the dealer:

1. The single biggest selling point we should be SHOUTING about that competitors don't have, with concrete evidence (e.g. "Competitors 2 and 4 don't mention X, you have it — feature it in the headline").
2. Any features/equipment competitors have that we may be missing OR not promoting — and how to respond (price tweak, listing copy, or "not worth chasing").
3. One pricing/positioning observation if obvious from the data.
4. One actionable presentation fix (photos, description, attention grabber).

Use plain UK English, no emojis, no markdown headers. Address the dealer directly. Reference competitors by number when citing evidence.`;

  const response = await client.messages.create({
    model: SONNET_MODEL,
    max_tokens: 1200,
    messages: [{ role: 'user', content: prompt }],
  });

  const costGbp =
    (response.usage.input_tokens / 1_000_000) * PRICING.input +
    (response.usage.output_tokens / 1_000_000) * PRICING.output;
  console.log(
    `💰 AI Cost: £${costGbp.toFixed(4)} | Sonnet | v2 final recommendation | ${response.usage.input_tokens.toLocaleString()} in / ${response.usage.output_tokens.toLocaleString()} out tokens`
  );

  return {
    text: response.content[0]?.text || '',
    costGbp,
  };
}

function parseJsonLoose(text) {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch { /* fallthrough */ }
    }
    return {};
  }
}

function serialiseVehicle(v) {
  return {
    stockId: v.stock_id,
    manufacturer: v.manufacturer,
    model: v.model,
    derivative: v.derivative,
    price: v.price,
    mileage: v.mileage,
    year: v.year_of_manufacture,
    fuelType: v.fuel_type,
    transmission: v.transmission,
    bhp: v.bhp,
    engineSizeLitres: v.engine_size_litres,
    colour: v.colour,
    bodyType: v.body_type,
    imageCount: v.image_count,
    daysInStock: v.days_in_stock,
    previousOwners: v.previous_owners,
    serviceHistory: v.service_history,
    description: v.description,
    notes: v.notes,
    attentionGrabber: v.attention_grabber,
  };
}

function buildResultPayload(run) {
  return {
    status: run.status,
    accepted: run.accepted_competitors || [],
    rejected: run.rejected_competitors || [],
    deepResults: run.deep_results || [],
    recommendation: run.final_recommendation || null,
    costs: {
      scraping: run.scraping_cost_gbp,
      ai: run.ai_cost_gbp,
      total: run.total_cost_gbp,
    },
  };
}

export { startRun, submitShortlist, getRun, listRuns };
