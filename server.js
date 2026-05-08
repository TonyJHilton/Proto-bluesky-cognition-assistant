/**
 * Cognition Assistant - Server
 * 
 * Step 2: Added SQLite database for local vehicle storage and fast queries
 * Step 3: Added static file serving for chat UI
 * Step 4: Added competitor analysis service
 * Step 5: Added CarGurus support
 * Step 6: Added Insight generation
 */

import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import CognitionAPI from './cognition-api.js';
import * as db from './database.js';
import * as claude from './claude-service.js';
import * as competitor from './competitor-service/index.js';
import * as budget from './budget-service.js';
import * as insights from './insight-service.js';
import * as insightsV2 from './insight-service-v2.js';
import { getApiClients } from './multi-cognition.js';

// Load environment variables
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());

// Default landing page → v2 admin
app.get('/', (req, res) => res.redirect('/admin-v2.html'));

// Serve static files from public folder
app.use(express.static(path.join(__dirname, 'public')));

// Initialize the Cognition API client
const cognition = new CognitionAPI(
  process.env.COGNITION_API_URL,
  process.env.COGNITION_API_KEY
);

// Initialize database (must happen before server starts)
await db.initDatabase();

// ============================================
// ROUTES
// ============================================

/**
 * Health check
 */
app.get('/api/health', (req, res) => {
  const lastSync = db.getLastSync();
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    lastSync: lastSync || 'never'
  });
});

/**
 * Debug endpoint - check a vehicle's cosmos ID and URL
 */
app.get('/api/debug/vehicle/:stockId', (req, res) => {
  try {
    const vehicle = db.getVehicle(req.params.stockId);
    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }
    
    // Parse images to check what's there
    let parsedImages = null;
    let imageParseError = null;
    if (vehicle.images) {
      try {
        parsedImages = typeof vehicle.images === 'string' ? JSON.parse(vehicle.images) : vehicle.images;
      } catch (e) {
        imageParseError = e.message;
      }
    }
    
    res.json({
      stockId: vehicle.stock_id,
      manufacturer: vehicle.manufacturer,
      model: vehicle.model,
      cosmosVehicleId: vehicle.cosmos_vehicle_id || 'NOT SET',
      cognitionUrl: vehicle.cognition_url || 'NOT GENERATED',
      hasCosmosId: !!vehicle.cosmos_vehicle_id,
      imageCount: vehicle.image_count,
      imagesRaw: vehicle.images ? vehicle.images.substring(0, 500) : null,
      imagesParsed: parsedImages,
      imageParseError: imageParseError
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get images for a vehicle by stock ID
 */
app.get('/api/vehicles/:stockId/images', (req, res) => {
  try {
    const vehicle = db.getVehicle(req.params.stockId);
    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found', images: [] });
    }
    
    let images = [];
    if (vehicle.images) {
      try {
        const parsed = typeof vehicle.images === 'string' ? JSON.parse(vehicle.images) : vehicle.images;
        if (Array.isArray(parsed)) {
          // Images can be either strings (URLs) or objects with .url property
          images = parsed.map(img => {
            let url = typeof img === 'string' ? img : img.url;
            if (!url) return null;
            
            // Transform UAT blob storage URLs to production CDN URLs
            // From: https://blueskyuat.blob.core.windows.net/cogstock-images/xxx.jpg
            // To:   https://bluesky.cdn.imgeng.in/cogstock-images/xxx.jpg
            url = url.replace(
              'https://blueskyuat.blob.core.windows.net/cogstock-images/',
              'https://bluesky.cdn.imgeng.in/cogstock-images/'
            );
            
            return url;
          }).filter(Boolean);
        }
      } catch (e) { /* ignore parse errors */ }
    }
    
    res.json({ 
      stockId: vehicle.stock_id,
      images: images.slice(0, 15) // Limit to 15 images
    });
  } catch (error) {
    res.status(500).json({ error: error.message, images: [] });
  }
});

// ============================================
// COGNITION API ROUTES (direct API access)
// ============================================

/**
 * Get dealerships from Cognition API
 */
app.get('/api/cognition/dealerships', async (req, res) => {
  try {
    const dealerships = await cognition.getDealerships();
    res.json({ 
      success: true, 
      count: dealerships.length,
      data: dealerships 
    });
  } catch (error) {
    console.error('Error fetching dealerships:', error);
    res.status(error.status || 500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get vehicles from Cognition API (without saving)
 */
app.get('/api/cognition/dealerships/:dealershipId/vehicles', async (req, res) => {
  try {
    const { dealershipId } = req.params;
    const vehicles = await cognition.getVehicles(dealershipId);
    res.json({ 
      success: true, 
      count: vehicles.length,
      data: vehicles 
    });
  } catch (error) {
    console.error('Error fetching vehicles:', error);
    res.status(error.status || 500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// ============================================
// SYNC ROUTES (fetch from API and store locally)
// ============================================

/**
 * Sync dealerships from Cognition API to local database
 */
app.post('/api/sync/dealerships', async (req, res) => {
  try {
    console.log('🔄 Syncing dealerships...');
    const dealerships = await cognition.getDealerships();
    
    for (const dealership of dealerships) {
      db.saveDealership(dealership);
    }

    res.json({ 
      success: true, 
      message: `Synced ${dealerships.length} dealerships`,
      count: dealerships.length,
      dealerships: dealerships.map(d => ({ id: d.id, name: d.name }))
    });
  } catch (error) {
    console.error('Error syncing dealerships:', error);
    res.status(error.status || 500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Sync ALL vehicles from ALL dealerships across ALL configured Cognition API keys.
 * v2: loops over every configured key (e.g. primary + Sherwoods) and tags each
 * dealership with its api_key_source. v1 single-key behaviour preserved.
 */
app.post('/api/sync/all', async (req, res) => {
  try {
    const apiClients = getApiClients();
    console.log(`🔄 Syncing ALL dealerships across ${apiClients.length} API key(s): ${apiClients.map(c => c.source).join(', ')}`);

    let totalVehicles = 0;
    let totalDealerships = 0;
    const results = [];

    for (const { source, client } of apiClients) {
      console.log(`\n🔑 Syncing key source: ${source}`);
      let dealerships;
      try {
        dealerships = await client.getDealerships();
      } catch (e) {
        console.error(`❌ Failed to fetch dealerships for ${source}:`, e.message);
        results.push({ source, error: `getDealerships failed: ${e.message}` });
        continue;
      }
      console.log(`📋 ${source}: ${dealerships.length} dealerships`);
      totalDealerships += dealerships.length;

      for (const dealership of dealerships) {
        try {
          console.log(`🔄 [${source}] Syncing dealership ${dealership.id}: ${dealership.name}...`);
          db.saveDealership(dealership, source);

          const vehicles = await client.getVehicles(dealership.id);
          console.log(`📦 [${source}] Raw API returned ${vehicles.length} vehicles`);

          const vehiclesWithDealership = vehicles.map(v => ({
            ...v,
            dealershipId: dealership.id
          }));

          db.saveVehicles(vehiclesWithDealership);

          console.log(`✅ [${source}] Dealership ${dealership.id}: ${vehicles.length} vehicles`);

          results.push({
            source,
            dealershipId: dealership.id,
            dealershipName: dealership.name,
            vehicleCount: vehicles.length
          });

          totalVehicles += vehicles.length;
        } catch (dealerError) {
          console.error(`❌ [${source}] Error syncing dealership ${dealership.id}:`, dealerError.message);
          results.push({
            source,
            dealershipId: dealership.id,
            dealershipName: dealership.name,
            error: dealerError.message
          });
        }
      }
    }

    res.json({
      success: true,
      message: `Synced ${totalVehicles} vehicles from ${totalDealerships} dealerships across ${apiClients.length} API key(s)`,
      totalApiKeys: apiClients.length,
      totalDealerships,
      totalVehicles,
      results
    });
  } catch (error) {
    console.error('Error syncing all:', error);
    res.status(error.status || 500).json({
      success: false,
      error: error.message
    });
  }
});

// ============================================
// LOCAL DATABASE ROUTES
// ============================================

/**
 * Get dealerships from local database
 */
app.get('/api/dealerships', (req, res) => {
  try {
    const dealerships = db.getDealerships();
    res.json({ 
      success: true, 
      count: dealerships.length,
      data: dealerships 
    });
  } catch (error) {
    console.error('Error fetching dealerships:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Search vehicles with filters
 */
app.get('/api/vehicles/search', (req, res) => {
  try {
    // Parse query parameters into filters
    const filters = {};

    // String filters
    ['manufacturer', 'model', 'fuelType', 'transmission', 'bodyType',
     'colour', 'lifecycleState', 'vehicleType', 'ownershipCondition',
     'sortBy', 'sortDir', 'apiKeySource'].forEach(key => {
      if (req.query[key]) {
        filters[key] = req.query[key];
      }
    });

    // Numeric filters
    ['dealershipId', 'minPrice', 'maxPrice', 'minMileage', 'maxMileage',
     'minYear', 'maxYear', 'minImages', 'maxImages', 'minDaysInStock',
     'maxDaysInStock', 'limit'].forEach(key => {
      if (req.query[key] !== undefined) {
        filters[key] = Number(req.query[key]);
      }
    });

    // Boolean filters
    if (req.query.missingDescription === 'true') {
      filters.missingDescription = true;
    }
    if (req.query.missingAttentionGrabber === 'true') {
      filters.missingAttentionGrabber = true;
    }

    const vehicles = db.searchVehicles(filters);

    res.json({ 
      success: true, 
      count: vehicles.length,
      filters: filters,
      data: vehicles 
    });
  } catch (error) {
    console.error('Error searching vehicles:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get a single vehicle from local database
 */
app.get('/api/vehicles/:stockId', (req, res) => {
  try {
    const { stockId } = req.params;
    const vehicle = db.getVehicle(Number(stockId));
    
    if (!vehicle) {
      return res.status(404).json({ 
        success: false, 
        error: 'Vehicle not found' 
      });
    }

    res.json({ success: true, data: vehicle });
  } catch (error) {
    console.error('Error fetching vehicle:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Chat with Claude AI
 */
app.post('/api/chat', async (req, res) => {
  try {
    const { message, conversationHistory = [] } = req.body;
    
    if (!message) {
      return res.status(400).json({ 
        success: false, 
        error: 'Message is required' 
      });
    }

    console.log(`💬 User: ${message}`);
    
    const result = await claude.chat(message, conversationHistory);
    
    console.log(`🤖 Claude: ${result.message.substring(0, 100)}...`);
    console.log(`💰 Cost: $${result.debug.estimatedCost.toFixed(6)} (${result.debug.totalInputTokens} in / ${result.debug.totalOutputTokens} out)`);
    
    res.json({ 
      success: true, 
      message: result.message,
      conversationHistory: result.conversationHistory,
      screenshots: result.debug.screenshots || [],
      debug: result.debug
    });
  } catch (error) {
    console.error('Chat error:', error);
    
    // Handle rate limit errors gracefully
    if (error.message.includes('429') || error.message.includes('rate_limit')) {
      return res.status(429).json({ 
        success: false, 
        error: 'rate_limit',
        userMessage: "I'm receiving too many requests right now. Please wait a moment and try again."
      });
    }
    
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get inventory statistics
 */
app.get('/api/stats', (req, res) => {
  try {
    const { dealershipId } = req.query;
    const stats = db.getInventoryStats(dealershipId ? Number(dealershipId) : null);
    const lastSync = db.getLastSync();
    res.json({ 
      success: true, 
      lastSync: lastSync,
      ...stats 
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// ============================================
// COMPETITOR ANALYSIS ROUTES
// ============================================

/**
 * Get current demo budget
 */
app.get('/api/competitor/budget', (req, res) => {
  const status = budget.checkBudget();
  res.json({ success: true, ...status });
});

/**
 * Reset demo budget
 */
app.post('/api/competitor/budget/reset', (req, res) => {
  const status = budget.resetBudget();
  res.json({ success: true, message: 'Budget reset to £5.00', ...status });
});

/**
 * Get spending breakdown
 */
app.get('/api/competitor/budget/breakdown', (req, res) => {
  const breakdown = budget.getSpendingBreakdown();
  const status = budget.checkBudget();
  res.json({ success: true, breakdown, ...status });
});

/**
 * Search AutoTrader
 */
app.post('/api/competitor/autotrader/search', async (req, res) => {
  try {
    const params = req.body;
    console.log('🔍 AutoTrader search:', params);
    
    const result = await competitor.searchAutoTrader(params, (progress) => {
      console.log(`  → ${progress}`);
    });
    
    res.json(result);
  } catch (error) {
    console.error('AutoTrader search error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get AutoTrader listing details
 */
app.post('/api/competitor/autotrader/listing', async (req, res) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({ 
        success: false, 
        error: 'URL is required' 
      });
    }
    
    console.log('🔍 AutoTrader listing:', url);
    
    const result = await competitor.getAutoTraderListing(url, (progress) => {
      console.log(`  → ${progress}`);
    });
    
    res.json(result);
  } catch (error) {
    console.error('AutoTrader listing error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Search CarGurus
 */
app.post('/api/competitor/cargurus/search', async (req, res) => {
  try {
    const params = req.body;
    console.log('🔍 CarGurus search:', params);
    
    const result = await competitor.searchCarGurus(params, (progress) => {
      console.log(`  → ${progress}`);
    });
    
    res.json(result);
  } catch (error) {
    console.error('CarGurus search error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get CarGurus listing details
 */
app.post('/api/competitor/cargurus/listing', async (req, res) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({ 
        success: false, 
        error: 'URL is required' 
      });
    }
    
    console.log('🔍 CarGurus listing:', url);
    
    const result = await competitor.getCarGurusListing(url, (progress) => {
      console.log(`  → ${progress}`);
    });
    
    res.json(result);
  } catch (error) {
    console.error('CarGurus listing error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Search ALL portals (AutoTrader + CarGurus)
 */
app.post('/api/competitor/all/search', async (req, res) => {
  try {
    const params = req.body;
    console.log('🔍 Searching all portals:', params);
    
    const result = await competitor.searchAllPortals(params, (progress) => {
      console.log(`  → ${progress}`);
    });
    
    res.json(result);
  } catch (error) {
    console.error('All portals search error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// ============================================
// INSIGHT ROUTES
// ============================================

/**
 * Generate insights for a vehicle (admin)
 */
app.post('/api/insights/generate', async (req, res) => {
  try {
    const { stockId, radius, postcode } = req.body;
    
    if (!stockId) {
      return res.status(400).json({ 
        success: false, 
        error: 'stockId is required' 
      });
    }
    
    console.log(`💡 Generating insights for stock ${stockId}...`);
    
    const result = await insights.generateInsights(stockId, { radius, postcode });
    
    res.json(result);
  } catch (error) {
    console.error('Insight generation error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get pending insights
 */
app.get('/api/insights/pending', (req, res) => {
  try {
    const { dealershipId } = req.query;
    const pendingInsights = db.getPendingInsights(dealershipId ? Number(dealershipId) : null);
    
    // Mark as seen
    pendingInsights.forEach(i => db.markInsightSeen(i.id));
    
    res.json({ 
      success: true, 
      count: pendingInsights.length,
      insights: pendingInsights 
    });
  } catch (error) {
    console.error('Error fetching pending insights:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get insights for a specific vehicle
 */
app.get('/api/insights/vehicle/:stockId', (req, res) => {
  try {
    const { stockId } = req.params;
    const vehicleInsights = db.getInsightsForVehicle(stockId);
    
    res.json({ 
      success: true, 
      count: vehicleInsights.length,
      insights: vehicleInsights 
    });
  } catch (error) {
    console.error('Error fetching vehicle insights:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get insight stats (admin)
 */
app.get('/api/insights/stats', (req, res) => {
  try {
    const stats = db.getInsightStats();
    res.json({ success: true, ...stats });
  } catch (error) {
    console.error('Error fetching insight stats:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Mark insight as actioned
 */
app.post('/api/insights/:id/action', (req, res) => {
  try {
    const { id } = req.params;
    db.markInsightActioned(Number(id));
    res.json({ success: true, message: 'Insight marked as actioned' });
  } catch (error) {
    console.error('Error actioning insight:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Mark insight as ignored
 */
app.post('/api/insights/:id/ignore', (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    db.markInsightIgnored(Number(id), reason);
    res.json({ success: true, message: 'Insight marked as ignored' });
  } catch (error) {
    console.error('Error ignoring insight:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Get a single insight by ID
 */
app.get('/api/insights/:id', (req, res) => {
  try {
    const { id } = req.params;
    const insight = db.getInsight(Number(id));
    
    if (!insight) {
      return res.status(404).json({ 
        success: false, 
        error: 'Insight not found' 
      });
    }
    
    res.json({ success: true, insight });
  } catch (error) {
    console.error('Error fetching insight:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// ============================================
// V2 INSIGHT ROUTES
// ============================================

/**
 * Stage A: kick off a v2 run, do search + pre-filter + version-match.
 * Returns the run id, accepted (chart) competitors, and rejected list.
 */
app.post('/api/insights/v2/start', async (req, res) => {
  try {
    const { stockId, postcode, radius, maxPages } = req.body || {};
    if (!stockId) {
      return res.status(400).json({ success: false, error: 'stockId is required' });
    }
    const result = await insightsV2.startRun(stockId, { postcode, radius, maxPages });
    res.json({ success: true, ...result });
  } catch (e) {
    console.error('v2 startRun error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * Stage B: dealer's shortlist confirmed - deep scrape + Sonnet analysis + recommendation.
 */
app.post('/api/insights/v2/:runId/shortlist', async (req, res) => {
  try {
    const runId = Number(req.params.runId);
    const { shortlistIds } = req.body || {};
    const result = await insightsV2.submitShortlist(runId, shortlistIds);
    res.json({ success: true, ...result });
  } catch (e) {
    console.error('v2 submitShortlist error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * List recent v2 runs (dashboard).
 * MUST be registered before the /:runId route below, otherwise Express
 * matches "runs" as a runId. Also bare /v2 collides with v1's /:id route
 * defined further up, hence the /v2/runs path.
 */
app.get('/api/insights/v2/runs', (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const runs = insightsV2.listRuns({ limit });
    res.json({ success: true, count: runs.length, runs });
  } catch (e) {
    console.error('v2 listRuns error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * Re-open a saved v2 run (page refresh / bookmark).
 */
app.get('/api/insights/v2/:runId', (req, res) => {
  try {
    const runId = Number(req.params.runId);
    const run = insightsV2.getRun(runId);
    if (!run) {
      return res.status(404).json({ success: false, error: 'Run not found' });
    }
    res.json({ success: true, ...run });
  } catch (e) {
    console.error('v2 getRun error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

// ============================================
// START SERVER
// ============================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`
🚗 Cognition Assistant Server
==============================
Server running at: http://localhost:${PORT}
API Base URL: ${process.env.COGNITION_API_URL}
Last sync: ${db.getLastSync() || 'never'}

Open http://localhost:${PORT} in your browser (lands on the v2 admin page).

API Endpoints:

  Health:
    GET  /api/health

  Sync (fetch from Cognition API and store locally):
    POST /api/sync/dealerships
    POST /api/sync/all

  Local Database (fast queries):
    GET  /api/dealerships
    GET  /api/vehicles/search?manufacturer=BMW&maxPrice=20000
    GET  /api/vehicles/:stockId
    GET  /api/stats

  Direct API Access:
    GET  /api/cognition/dealerships
    GET  /api/cognition/dealerships/:id/vehicles

  Competitor Analysis:
    GET  /api/competitor/budget
    POST /api/competitor/budget/reset
    POST /api/competitor/autotrader/search
    POST /api/competitor/autotrader/listing
    POST /api/competitor/cargurus/search
    POST /api/competitor/cargurus/listing
    POST /api/competitor/all/search

  Insights (v1):
    POST /api/insights/generate          <-- Generate for a vehicle
    GET  /api/insights/pending           <-- Get pending insights
    GET  /api/insights/vehicle/:stockId  <-- Get insights for vehicle
    GET  /api/insights/stats             <-- Admin stats
    POST /api/insights/:id/action        <-- Mark as actioned
    POST /api/insights/:id/ignore        <-- Mark as ignored

  Insights v2 (dealer-driven, Playwright AT scraper):
    POST /api/insights/v2/start                  <-- Stage A: search + filter
    POST /api/insights/v2/:runId/shortlist       <-- Stage B: deep scrape + recommendation
    GET  /api/insights/v2/:runId                 <-- Re-open a saved run
    GET  /api/insights/v2/runs                   <-- List recent runs

  Open http://localhost:${PORT}/admin-v2.html for the v2 admin page.
  `);
});
