/**
 * Insight Generator Service
 * 
 * Generates market insights for vehicles by:
 * 1. Searching AutoTrader + CarGurus
 * 2. Deduplicating results
 * 3. Having Claude pick the best 8 comparisons
 * 4. Scraping those 8 in detail
 * 5. Having Claude generate actionable insights
 */

import Anthropic from '@anthropic-ai/sdk';
import * as db from './database.js';
import * as competitor from './competitor-service/index.js';
import * as budget from './budget-service.js';
import { normalizeFeatures, compareFeatures } from './feature-service.js';

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Pricing per million tokens (Claude Sonnet) - in GBP
const PRICING = {
  input: 2.40,
  output: 12.00
};

/**
 * Generate insights for a vehicle
 */
async function generateInsights(stockId, options = {}) {
  const {
    radius = 50,
    postcode = null  // Will use dealership postcode if not provided
  } = options;
  
  const costs = {
    scraping_cost: 0,
    ai_cost: 0,
    total_cost: 0
  };
  
  console.log(`\n${'='.repeat(60)}`);
  console.log(`🔬 GENERATING INSIGHTS FOR STOCK ${stockId}`);
  console.log('='.repeat(60));
  
  // ============================================
  // STEP 1: Get our vehicle from database
  // ============================================
  console.log('\n📋 Step 1: Getting vehicle details...');
  
  const vehicle = db.getVehicle(stockId);
  if (!vehicle) {
    return { success: false, error: `Vehicle ${stockId} not found` };
  }
  
  console.log(`   Found: ${vehicle.manufacturer} ${vehicle.model} ${vehicle.derivative || ''}`);
  console.log(`   Price: £${vehicle.price?.toLocaleString()} | Mileage: ${vehicle.mileage?.toLocaleString()}`);
  
  // Get dealership for postcode
  const dealerships = db.getDealerships();
  const dealership = dealerships.find(d => d.id === vehicle.dealership_id) || dealerships[0];
  const searchPostcode = postcode || dealership?.postcode || 'CV3 2UB';
  
  console.log(`   Search location: ${searchPostcode} (${radius} mile radius)`);
  
  // ============================================
  // STEP 2: Search both portals
  // ============================================
  console.log('\n🔍 Step 2: Searching AutoTrader + CarGurus...');
  
  const searchParams = {
    postcode: searchPostcode,
    radius,
    make: vehicle.manufacturer,
    model: vehicle.model
  };
  
  // Add price range (±40%)
  if (vehicle.price) {
    searchParams.minPrice = Math.max(0, Math.round(vehicle.price * 0.6));
    searchParams.maxPrice = Math.round(vehicle.price * 1.4);
  }
  
  // Add year range (±3 years)
  if (vehicle.year_of_manufacture) {
    searchParams.minYear = vehicle.year_of_manufacture - 3;
    searchParams.maxYear = vehicle.year_of_manufacture + 3;
  }
  
  // Search both portals in parallel
  const [autotraderResult, cargurusResult] = await Promise.all([
    competitor.searchAutoTrader(searchParams, (p) => console.log(`   AutoTrader: ${p}`)),
    competitor.searchCarGurus(searchParams, (p) => console.log(`   CarGurus: ${p}`))
  ]);

  costs.scraping_cost += 0.02; // estimated scraping cost

  // Combine results
  const autotraderVehicles = autotraderResult.success ? (autotraderResult.vehicles || []) : [];
  const cargurusVehicles = cargurusResult.success ? (cargurusResult.vehicles || []) : [];

  autotraderVehicles.forEach(v => v.source = 'AutoTrader');
  cargurusVehicles.forEach(v => v.source = 'CarGurus');

  const allCompetitors = [...autotraderVehicles, ...cargurusVehicles];

  console.log(`   Found: ${autotraderVehicles.length} from AutoTrader, ${cargurusVehicles.length} from CarGurus`);
  
  if (allCompetitors.length === 0) {
    return {
      success: false,
      error: 'No competitors found on any source',
      costs,
      debug: {
        vehicle: {
          stockId: vehicle.stock_id,
          manufacturer: vehicle.manufacturer,
          model: vehicle.model,
          derivative: vehicle.derivative,
          price: vehicle.price,
          mileage: vehicle.mileage,
          year: vehicle.year_of_manufacture,
          fuelType: vehicle.fuel_type,
          colour: vehicle.colour
        },
        searchParams,
        sources: {
          autotrader: {
            searched: true,
            success: autotraderResult.success,
            searchUrl: autotraderResult.searchUrl,
            screenshot: autotraderResult.screenshot,
            error: autotraderResult.error || null,
            vehiclesReturned: autotraderResult.vehiclesReturned || 0,
            totalFound: autotraderResult.totalFound || 0
          },
          cargurus: {
            searched: true,
            success: cargurusResult.success,
            searchUrl: cargurusResult.searchUrl,
            error: cargurusResult.error || null,
            vehiclesReturned: cargurusResult.vehiclesReturned || 0,
            totalFound: cargurusResult.totalFound || 0
          }
        }
      }
    };
  }
  
  // ============================================
  // STEP 3: Deduplicate
  // ============================================
  console.log('\n🔄 Step 3: Deduplicating...');
  
  const deduped = deduplicateCompetitors(allCompetitors);
  console.log(`   ${allCompetitors.length} → ${deduped.length} unique vehicles`);
  
  // ============================================
  // STEP 4: Capture market overview
  // ============================================
  console.log('\n📊 Step 4: Capturing market overview...');
  
  const marketOverview = captureMarketOverview(vehicle, deduped);
  console.log(`   Price range: £${marketOverview.minPrice.toLocaleString()} - £${marketOverview.maxPrice.toLocaleString()}`);
  console.log(`   Our position: ${marketOverview.ourPosition}`);
  
  // ============================================
  // STEP 5: Select competitors for detail scrape
  // ============================================
  // For now, skip AI selection - just take the first 8
  // Sort by closest price to ours first
  const sortedByPrice = [...deduped].sort((a, b) => {
    const diffA = Math.abs((a.price || 0) - (vehicle.price || 0));
    const diffB = Math.abs((b.price || 0) - (vehicle.price || 0));
    return diffA - diffB;
  });
  const selectedCompetitors = sortedByPrice.slice(0, 8);

  console.log(`\n📋 Step 5: Selected ${selectedCompetitors.length} closest-priced competitors for detail scrape (AI skipped)`);
  
  // ============================================
  // STEP 6: Scrape detail pages
  // ============================================
  console.log('\n🔎 Step 6: Scraping detail pages...');
  
  const detailedCompetitors = [];
  
  for (let i = 0; i < selectedCompetitors.length; i++) {
    const comp = selectedCompetitors[i];
    if (!comp.link) {
      detailedCompetitors.push(comp);
      continue;
    }
    
    console.log(`   [${i + 1}/${selectedCompetitors.length}] ${comp.title?.substring(0, 40)}...`);
    
    try {
      const isCarGurus = comp.source === 'CarGurus' || comp.link.includes('cargurus');
      
      const details = isCarGurus
        ? await competitor.getCarGurusListing(comp.link, () => {})
        : await competitor.getAutoTraderListing(comp.link, () => {});
      
      costs.scraping_cost += 0.01;
      
      if (details.success) {
        detailedCompetitors.push({
          ...comp,
          // Use detail-scraped title if available (includes full derivative)
          title: details.title || comp.title,
          screenshot: details.screenshot, // Capture the screenshot path
          details: {
            colour: details.colour,
            fuelType: details.fuelType,
            owners: details.owners,
            serviceHistory: details.serviceHistory,
            warranty: details.warranty,
            features: details.features,
            priceIndicator: details.priceIndicator,
            dealRating: details.dealRating,
            dealer: details.dealer || details.dealerName,
            location: details.location || details.dealerLocation,
            transmission: details.transmission,
            bodyType: details.bodyType,
            doors: details.doors,
            engineVariant: details.engineVariant,
            bhp: details.bhp,
            engineSize: details.engineSize,
            motExpiry: details.motExpiry,
            trim: details.trim,
            interior: details.interior,
            description: details.description
          }
        });
      } else {
        detailedCompetitors.push(comp);
      }
    } catch (e) {
      console.log(`      Error: ${e.message}`);
      detailedCompetitors.push(comp);
    }
  }
  
  // ============================================
  // STEP 6.5: Normalize features for comparison
  // ============================================
  console.log('\n🏷️  Step 6.5: Normalizing features...');

  // Track AI spend during feature normalization
  const budgetBefore = budget.checkBudget().spent;

  const ourOptionsRaw = (vehicle.options || vehicle.features || '')
    .split(',').map(s => s.trim()).filter(Boolean);
  const ourNormalized = await normalizeFeatures(ourOptionsRaw);

  for (const comp of detailedCompetitors) {
    const theirRaw = comp.details?.features || [];
    comp.normalizedFeatures = await normalizeFeatures(theirRaw);
    comp.featureComparison = compareFeatures(ourNormalized, comp.normalizedFeatures);
    const s = comp.featureComparison.summary;
    console.log(`   vs ${(comp.title || '?').substring(0, 35)}: +${s.weHaveTheyDont.total} ours, -${s.theyHaveWeDont.total} theirs, ${s.shared.total} shared (their raw features: ${theirRaw.length})`);
  }

  // Capture AI cost from feature classification
  const featureAiCost = budget.checkBudget().spent - budgetBefore;
  costs.ai_cost += featureAiCost;

  console.log(`   Our features: ${ourNormalized.length} canonical terms`);

  // ============================================
  // STEP 7: Generate AI insights
  // ============================================
  console.log('\n🧠 Step 7: Generating AI insights...');

  let generatedInsights = [];
  let insightIds = [];

  try {
    const aiResult = await claudeGenerateInsights(vehicle, detailedCompetitors, marketOverview, ourNormalized);
    costs.ai_cost += aiResult.cost;
    generatedInsights = aiResult.insights;

    console.log(`   Generated ${generatedInsights.length} insights`);

    // Save insights to database
    if (generatedInsights.length > 0) {
      const comparisonData = JSON.stringify({
        ourFeatures: ourNormalized.length,
        competitors: detailedCompetitors.map(c => ({
          title: c.title,
          featureSummary: c.featureComparison?.summary || null
        }))
      });

      insightIds = db.saveInsights(
        vehicle.stock_id,
        vehicle.dealership_id,
        generatedInsights,
        costs,
        marketOverview,
        comparisonData
      );
      console.log(`   Saved ${insightIds.length} insights to database`);
    }
  } catch (e) {
    console.error(`   ❌ AI insight generation failed: ${e.message}`);
  }

  costs.total_cost = costs.scraping_cost + costs.ai_cost;

  console.log('\n' + '='.repeat(60));
  console.log('✅ INSIGHT GENERATION COMPLETE');
  console.log(`   Scraping cost: £${costs.scraping_cost.toFixed(3)}`);
  console.log(`   AI cost: £${costs.ai_cost.toFixed(4)}`);
  console.log(`   Total cost: £${costs.total_cost.toFixed(4)}`);
  console.log(`   Competitors scraped: ${detailedCompetitors.length}`);
  console.log(`   Insights generated: ${generatedInsights.length}`);
  console.log('='.repeat(60) + '\n');
  
  // Collect screenshots
  const screenshots = [];
  if (autotraderResult.screenshot) {
    screenshots.push({ source: 'AutoTrader', path: autotraderResult.screenshot, url: autotraderResult.searchUrl });
  }
  if (cargurusResult.screenshot) {
    screenshots.push({ source: 'CarGurus', path: cargurusResult.screenshot, url: cargurusResult.searchUrl });
  }
  
  return {
    success: true,
    vehicle: {
      stockId: vehicle.stock_id,
      manufacturer: vehicle.manufacturer,
      model: vehicle.model,
      derivative: vehicle.derivative,
      price: vehicle.price,
      mileage: vehicle.mileage,
      year: vehicle.year_of_manufacture,
      fuelType: vehicle.fuel_type,
      transmission: vehicle.transmission,
      colour: vehicle.colour,
      bodyType: vehicle.body_type,
      engineSize: vehicle.engine_size_litres,
      bhp: vehicle.bhp,
      doors: vehicle.doors,
      seats: vehicle.seats,
      motExpiry: vehicle.mot_expiry_date,
      warrantyMonths: vehicle.warranty_months_on_purchase,
      imageCount: vehicle.image_count,
      daysInStock: vehicle.days_in_stock,
      description: vehicle.description,
      attentionGrabber: vehicle.attention_grabber,
      previousOwners: vehicle.previous_owners,
      serviceHistory: vehicle.service_history,
      options: vehicle.options || '',
      features: vehicle.features || '',
      normalizedFeatures: ourNormalized,
      images: vehicle.images ? JSON.parse(vehicle.images) : []
    },
    insights: generatedInsights,
    insightIds,
    marketOverview,
    competitors: detailedCompetitors.map(c => ({
      title: c.title,
      price: c.price,
      mileage: c.mileage,
      year: c.year,
      colour: c.colour,           // from search results
      fuelType: c.fuelType,       // from search results
      transmission: c.transmission, // from search results
      location: c.location,       // from search results (town name)
      dealer: c.dealer,           // NOT available in search results, only detail scrape
      distance: c.distance,       // from search results
      source: c.source,
      sources: c.sources,
      link: c.link,
      screenshot: c.screenshot,
      dealRating: c.dealRating,
      details: c.details,       // full detail scrape data
      normalizedFeatures: c.normalizedFeatures || [],
      featureComparison: c.featureComparison || null
    })),
    screenshots,
    searchUrls: {
      autotrader: autotraderResult.searchUrl,
      cargurus: cargurusResult.searchUrl
    },
    costs
  };
}

/**
 * Deduplicate competitors from multiple sources
 */
function deduplicateCompetitors(competitors) {
  const seen = new Map();
  
  for (const comp of competitors) {
    // Build fingerprint from price + mileage + year + dealer
    const key = [
      comp.price,
      comp.mileage,
      comp.year,
      (comp.location || comp.dealer || '').toLowerCase().trim().substring(0, 20)
    ].join('|');
    
    if (!seen.has(key)) {
      seen.set(key, { ...comp, sources: [comp.source] });
    } else {
      // Merge - prefer CarGurus for deal rating
      const existing = seen.get(key);
      existing.sources = [...new Set([...existing.sources, comp.source])];
      
      // Take deal rating from CarGurus if available
      if (comp.source === 'CarGurus' && comp.dealRating) {
        existing.dealRating = comp.dealRating;
      }
    }
  }
  
  return Array.from(seen.values());
}

/**
 * Capture market overview from all competitors
 */
function captureMarketOverview(ourVehicle, competitors) {
  const prices = competitors.filter(c => c.price > 0).map(c => c.price);
  
  if (prices.length === 0) {
    return { error: 'No price data available' };
  }
  
  const avgPrice = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  
  const ourPrice = ourVehicle.price || 0;
  const priceDiff = ourPrice - avgPrice;
  const priceDiffPercent = avgPrice > 0 ? Math.round((priceDiff / avgPrice) * 100) : 0;
  
  // Count deal ratings
  const dealRatings = {};
  competitors.forEach(c => {
    if (c.dealRating) {
      dealRatings[c.dealRating] = (dealRatings[c.dealRating] || 0) + 1;
    }
  });
  
  // Price bands
  const priceBands = {
    below20: competitors.filter(c => c.price < ourPrice * 0.8).length,
    below10: competitors.filter(c => c.price >= ourPrice * 0.8 && c.price < ourPrice * 0.9).length,
    similar: competitors.filter(c => c.price >= ourPrice * 0.9 && c.price <= ourPrice * 1.1).length,
    above10: competitors.filter(c => c.price > ourPrice * 1.1 && c.price <= ourPrice * 1.2).length,
    above20: competitors.filter(c => c.price > ourPrice * 1.2).length
  };
  
  let ourPosition;
  if (priceDiffPercent < -10) ourPosition = 'Well below market';
  else if (priceDiffPercent < -3) ourPosition = 'Below market';
  else if (priceDiffPercent <= 3) ourPosition = 'At market rate';
  else if (priceDiffPercent <= 10) ourPosition = 'Above market';
  else ourPosition = 'Well above market';
  
  return {
    totalCompetitors: competitors.length,
    avgPrice,
    minPrice,
    maxPrice,
    ourPrice,
    priceDiff,
    priceDiffPercent,
    ourPosition,
    dealRatings,
    priceBands
  };
}

/**
 * Have Claude select the best 8 competitors for detailed comparison
 */
async function claudeSelectCompetitors(ourVehicle, competitors) {
  // Build the competitor list for Claude
  const competitorList = competitors.map((c, i) => {
    const parts = [
      `${i + 1}. ${c.title || `${c.year} ${c.make} ${c.model}`}`,
      `£${c.price?.toLocaleString()}`,
      `${c.mileage?.toLocaleString()} miles`,
      c.dealRating ? `[${c.dealRating}]` : '',
      `[${c.sources?.join(' + ') || c.source}]`
    ].filter(Boolean);
    return parts.join(' - ');
  }).join('\n');
  
  const prompt = `You are helping select competitors for a vehicle market analysis.

OUR VEHICLE:
${ourVehicle.manufacturer} ${ourVehicle.model} ${ourVehicle.derivative || ''}
Year: ${ourVehicle.year_of_manufacture}
Mileage: ${ourVehicle.mileage?.toLocaleString()}
Price: £${ourVehicle.price?.toLocaleString()}

COMPETITORS (${competitors.length} found):
${competitorList}

Select 8 vehicles for detailed comparison:
- 4 CLOSEST MATCHES: Same engine/trim where possible, closest mileage, then closest price
- 2 SAME PRICE POINT: Within £1000 of our price, any spec
- 1 CHEAPER: 10-20% below our price
- 1 PREMIUM: 10-20% above our price

If a category has no suitable vehicles, pick the next closest match instead.

Return ONLY a JSON array of 8 numbers representing your selections, e.g.:
[1, 3, 5, 7, 12, 15, 22, 28]

No explanation, just the JSON array.`;

  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 100,
    messages: [{ role: 'user', content: prompt }]
  });
  
  // Calculate cost
  const cost = (
    (response.usage.input_tokens / 1000000) * PRICING.input +
    (response.usage.output_tokens / 1000000) * PRICING.output
  );
  console.log(`💰 AI Cost: £${cost.toFixed(4)} | Sonnet | Competitor selection (${competitors.length} candidates) | ${response.usage.input_tokens.toLocaleString()} in / ${response.usage.output_tokens.toLocaleString()} out tokens`);

  // Parse response
  const text = response.content[0]?.text || '[]';
  let selected;
  try {
    selected = JSON.parse(text.trim());
  } catch (e) {
    // Try to extract numbers from the text
    const matches = text.match(/\d+/g);
    selected = matches ? matches.slice(0, 8).map(Number) : [1, 2, 3, 4, 5, 6, 7, 8];
  }

  // Validate - ensure indices are within range
  selected = selected
    .filter(n => n >= 1 && n <= competitors.length)
    .slice(0, 8);

  return { selected, cost };
}

/**
 * Have Claude generate insights from the comparison
 */
async function claudeGenerateInsights(ourVehicle, competitors, marketOverview, ourNormalized) {
  // Format our vehicle
  const ourVehicleText = `
STOCK ID: ${ourVehicle.stock_id}
Make: ${ourVehicle.manufacturer}
Model: ${ourVehicle.model}
Variant: ${ourVehicle.derivative || 'N/A'}
Year: ${ourVehicle.year_of_manufacture}
Mileage: ${ourVehicle.mileage?.toLocaleString()}
Price: £${ourVehicle.price?.toLocaleString()}
Engine: ${ourVehicle.engine_size_litres}L ${ourVehicle.fuel_type}
BHP: ${ourVehicle.bhp || 'N/A'}
Transmission: ${ourVehicle.transmission}
Colour: ${ourVehicle.colour}
Previous Owners: ${ourVehicle.previous_owners || 'N/A'}
Service History: ${ourVehicle.service_history || 'N/A'}
Photos: ${ourVehicle.image_count}
Days in Stock: ${ourVehicle.days_in_stock}
Description: ${ourVehicle.description ? 'Yes (' + ourVehicle.description.length + ' chars)' : 'MISSING'}
Attention Grabber: ${ourVehicle.attention_grabber || 'MISSING'}
Options: ${ourVehicle.options ? ourVehicle.options.substring(0, 200) + '...' : 'N/A'}`;

  // Format our normalized features by significance
  const ourFeaturesByTier = { high: [], standard: [], minor: [] };
  for (const f of ourNormalized) {
    const tier = f.significance || 'standard';
    if (ourFeaturesByTier[tier]) ourFeaturesByTier[tier].push(f.name);
  }
  const ourFeaturesText = `
OUR KEY FEATURES:
  High-value: ${ourFeaturesByTier.high.join(', ') || 'None identified'}
  Standard: ${ourFeaturesByTier.standard.join(', ') || 'None identified'}
  Minor: ${ourFeaturesByTier.minor.join(', ') || 'None identified'}`;

  // Format competitors - clearer format for Claude to reference
  const competitorText = competitors.map((c, i) => {
    const details = c.details || {};
    const fc = c.featureComparison;
    const num = i + 1;

    // Build feature comparison summary for this competitor
    let featureText = '';
    if (fc) {
      const advantageHigh = fc.weHaveTheyDont.high.map(f => f.name);
      const advantageStd = fc.weHaveTheyDont.standard.map(f => f.name);
      const disadvantageHigh = fc.theyHaveWeDont.high.map(f => f.name);
      const disadvantageStd = fc.theyHaveWeDont.standard.map(f => f.name);
      featureText = `
- OUR ADVANTAGES (features we have, they don't): ${advantageHigh.length > 0 ? `HIGH: ${advantageHigh.join(', ')}` : ''}${advantageStd.length > 0 ? ` | STANDARD: ${advantageStd.join(', ')}` : ''}${advantageHigh.length === 0 && advantageStd.length === 0 ? 'None' : ''}
- THEIR ADVANTAGES (features they have, we don't): ${disadvantageHigh.length > 0 ? `HIGH: ${disadvantageHigh.join(', ')}` : ''}${disadvantageStd.length > 0 ? ` | STANDARD: ${disadvantageStd.join(', ')}` : ''}${disadvantageHigh.length === 0 && disadvantageStd.length === 0 ? 'None' : ''}
- Feature summary: +${fc.summary.weHaveTheyDont.total} ours, -${fc.summary.theyHaveWeDont.total} theirs, ${fc.summary.shared.total} shared`;
    }

    return `
COMPETITOR ${num}: ${c.title || 'Unknown'}
- Price: £${c.price?.toLocaleString() || '?'}
- Mileage: ${c.mileage?.toLocaleString() || '?'} miles
- Year: ${c.year || '?'}
- Source: ${c.source}${c.dealRating ? ` (${c.dealRating})` : ''}
- Owners: ${details.owners || 'Unknown'}
- Service History: ${details.serviceHistory || 'Unknown'}
- Warranty: ${details.warranty || 'None mentioned'}
- Dealer: ${details.dealer || c.dealer || 'Unknown'}${featureText}`;
  }).join('\n');

  // Format market overview
  const overviewText = `
MARKET OVERVIEW (${marketOverview.totalCompetitors} vehicles):
Price Range: £${marketOverview.minPrice?.toLocaleString()} - £${marketOverview.maxPrice?.toLocaleString()}
Market Average: £${marketOverview.avgPrice?.toLocaleString()}
Our Position: ${marketOverview.ourPosition} (${marketOverview.priceDiffPercent}% ${marketOverview.priceDiff > 0 ? 'above' : 'below'} average)
${Object.keys(marketOverview.dealRatings || {}).length > 0 ? 
  'Deal Ratings: ' + Object.entries(marketOverview.dealRatings).map(([k, v]) => `${k}: ${v}`).join(', ') : ''}`;

  const prompt = `You are a car dealership advisor helping a sales manager understand their competitive position and take action.

## OUR VEHICLE
${ourVehicleText}
${ourFeaturesText}

## MARKET OVERVIEW
${overviewText}

## COMPETITORS (numbered for reference)
Each competitor includes a feature comparison showing which high-value and standard features WE have that THEY don't (our advantages to promote) and which THEY have that WE don't (gaps to be aware of).
${competitorText}

## YOUR TASK

Generate 2-4 specific, actionable insights. Each insight MUST:

1. Be SPECIFIC - reference exact competitors by number AND include their key details (e.g., "Competitor 2 (2018 Mondeo, 51,007 miles, £12,799)")
2. Be COMPARATIVE - show the actual numbers/differences
3. Be ACTIONABLE - tell them exactly what to do
4. Include ALL related competitor numbers in relatedCompetitors array
5. USE THE FEATURE DATA - when we have high-value features that competitors lack, tell the dealer to promote them. When competitors have features we lack, flag it as a pricing/positioning consideration.

## EXAMPLE GOOD INSIGHTS:

BAD: "Your vehicle has low mileage compared to competitors"
GOOD: "You have a major mileage advantage over Competitor 2 (2018 Mondeo, 51,007 miles at £12,799) and Competitor 4 (2017 Mondeo, 48,234 miles at £11,500). Your 31,555 miles is 38% lower - emphasise 'Exceptionally Low Mileage' in your title and description."

BAD: "Your Titanium variant has premium features"
GOOD: "You have Satellite Navigation and Heated Seats that Competitors 1, 3, and 5 all lack despite similar pricing. Add these to your listing headline - these are high-value features buyers actively search for."

BAD: "Consider adjusting your price"
GOOD: "You're priced at £12,995 while Competitor 3 (same year, higher mileage at 45,000) is asking £11,800. However, you have Leather Upholstery and Parking Sensors that they lack - emphasise these to justify your premium."

## OUTPUT FORMAT

Return ONLY valid JSON:
{
  "insights": [
    {
      "type": "highlight_mileage|highlight_warranty|highlight_spec|highlight_service_history|price_high|price_low|add_photos|improve_description|competitive_advantage|feature_advantage|presentation",
      "headline": "Action-focused headline (max 50 chars)",
      "detail": "Specific insight with competitor references and exact numbers. Tell them exactly what to do.",
      "priority": 1,
      "relatedCompetitors": [2, 4]
    }
  ]
}

Priority: 1 = urgent action needed, 2 = should do soon, 3 = nice to have
relatedCompetitors: MUST include the competitor numbers (1-8) referenced in the insight

Return ONLY the JSON, no other text.`;

  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1000,
    messages: [{ role: 'user', content: prompt }]
  });
  
  // Calculate cost
  const cost = (
    (response.usage.input_tokens / 1000000) * PRICING.input +
    (response.usage.output_tokens / 1000000) * PRICING.output
  );
  console.log(`💰 AI Cost: £${cost.toFixed(4)} | Sonnet | Insight generation | ${response.usage.input_tokens.toLocaleString()} in / ${response.usage.output_tokens.toLocaleString()} out tokens`);

  // Parse response
  const text = response.content[0]?.text || '{}';
  let result;
  try {
    // Try to extract JSON from the response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    result = JSON.parse(jsonMatch ? jsonMatch[0] : text);
  } catch (e) {
    console.error('Failed to parse Claude response:', text);
    result = {
      insights: [{
        type: 'error',
        headline: 'Could not generate insights',
        detail: 'The AI analysis failed to produce valid insights. Please try again.',
        priority: 1
      }]
    };
  }
  
  return { 
    insights: result.insights || [],
    cost 
  };
}

export {
  generateInsights,
  deduplicateCompetitors,
  captureMarketOverview
};