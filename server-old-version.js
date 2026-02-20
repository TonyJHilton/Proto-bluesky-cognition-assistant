/**
 * Cognition Assistant - Server
 * 
 * Step 2: Added SQLite database for local vehicle storage and fast queries
 * Step 3: Added static file serving for chat UI
 */

import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import CognitionAPI from './cognition-api.js';
import * as db from './database.js';
import * as claude from './claude-service.js';

// Load environment variables
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());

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
 * Sync ALL vehicles from ALL dealerships
 */
app.post('/api/sync/all', async (req, res) => {
  try {
    console.log('🔄 Syncing ALL dealerships and vehicles...');
    
    // First, get all dealerships
    const dealerships = await cognition.getDealerships();
    console.log(`📋 Found ${dealerships.length} dealerships`);
    
    let totalVehicles = 0;
    const results = [];
    
    // Sync each dealership
    for (const dealership of dealerships) {
      try {
        console.log(`🔄 Syncing dealership ${dealership.id}: ${dealership.name}...`);
        db.saveDealership(dealership);
        
        const vehicles = await cognition.getVehicles(dealership.id);
        
        // Add dealership ID to each vehicle
        const vehiclesWithDealership = vehicles.map(v => ({
          ...v,
          dealershipId: dealership.id
        }));
        
        db.saveVehicles(vehiclesWithDealership);
        
        console.log(`✅ Dealership ${dealership.id}: ${vehicles.length} vehicles`);
        
        results.push({
          dealershipId: dealership.id,
          dealershipName: dealership.name,
          vehicleCount: vehicles.length
        });
        
        totalVehicles += vehicles.length;
      } catch (dealerError) {
        console.error(`❌ Error syncing dealership ${dealership.id}:`, dealerError.message);
        results.push({
          dealershipId: dealership.id,
          dealershipName: dealership.name,
          error: dealerError.message
        });
      }
    }

    res.json({ 
      success: true, 
      message: `Synced ${totalVehicles} vehicles from ${dealerships.length} dealerships`,
      totalDealerships: dealerships.length,
      totalVehicles: totalVehicles,
      results: results
    });
  } catch (error) {
    console.error('Error syncing all:', error);
    res.status(error.status || 500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Sync vehicles for a dealership from Cognition API to local database
 */
app.post('/api/sync/dealerships/:dealershipId/vehicles', async (req, res) => {
  try {
    const { dealershipId } = req.params;
    console.log(`🔄 Syncing vehicles for dealership ${dealershipId}...`);
    
    const vehicles = await cognition.getVehicles(dealershipId);
    
    // Add dealership ID to each vehicle and save
    const vehiclesWithDealership = vehicles.map(v => ({
      ...v,
      dealershipId: Number(dealershipId)
    }));
    
    db.deleteVehiclesForDealership(dealershipId);
    db.saveVehicles(vehiclesWithDealership);

    res.json({ 
      success: true, 
      message: `Synced ${vehicles.length} vehicles for dealership ${dealershipId}`,
      vehicleCount: vehicles.length
    });
  } catch (error) {
    console.error('Error syncing vehicles:', error);
    res.status(error.status || 500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// ============================================
// LOCAL DATABASE ROUTES (fast queries)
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
    console.error('Error fetching dealerships from DB:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * Search vehicles in local database
 * 
 * Query parameters:
 * - dealershipId: filter by dealership
 * - manufacturer: filter by make (partial match)
 * - model: filter by model (partial match)
 * - minPrice, maxPrice: price range
 * - minMileage, maxMileage: mileage range
 * - minYear, maxYear: year range
 * - fuelType: Petrol, Diesel, Electric, Hybrid, etc.
 * - transmission: Manual, Automatic, etc.
 * - bodyType: Hatchback, SUV, Saloon, etc.
 * - colour: colour or colour group
 * - lifecycleState: Draft, Due In, Active, Reserved, Sold
 * - minImages, maxImages: image count range
 * - missingDescription: true to find vehicles without descriptions
 * - minDaysInStock, maxDaysInStock: days since first synced
 * - vehicleType: Car, Van, Motorhome, etc.
 * - ownershipCondition: New, Used
 * - sortBy: field to sort by (price, mileage, year_of_manufacture, etc.)
 * - sortDir: asc or desc
 * - limit: max results (default 50, max 500)
 */
app.get('/api/vehicles/search', (req, res) => {
  try {
    // Parse query parameters into filters
    const filters = {};

    // String filters
    ['manufacturer', 'model', 'fuelType', 'transmission', 'bodyType', 
     'colour', 'lifecycleState', 'vehicleType', 'ownershipCondition',
     'sortBy', 'sortDir'].forEach(key => {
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
      debug: result.debug
    });
  } catch (error) {
    console.error('Chat error:', error);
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

Open http://localhost:${PORT} in your browser to use the chat interface.

API Endpoints:

  Health:
    GET  /api/health

  Sync (fetch from Cognition API and store locally):
    POST /api/sync/dealerships
    POST /api/sync/dealerships/:id/vehicles

  Local Database (fast queries):
    GET  /api/dealerships
    GET  /api/vehicles/search?manufacturer=BMW&maxPrice=20000
    GET  /api/vehicles/:stockId
    GET  /api/stats

  Direct API Access:
    GET  /api/cognition/dealerships
    GET  /api/cognition/dealerships/:id/vehicles
  `);
});