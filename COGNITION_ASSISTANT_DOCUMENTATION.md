# Cognition Assistant - Developer Documentation

**Version:** 1.0 Beta  
**Date:** February 2026  
**Author:** Development Team

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Technology Stack](#technology-stack)
4. [File Structure](#file-structure)
5. [Core Features](#core-features)
6. [API Endpoints](#api-endpoints)
7. [Database Schema](#database-schema)
8. [Configuration](#configuration)
9. [Production Requirements](#production-requirements)
10. [Known Limitations](#known-limitations)
11. [Future Enhancements](#future-enhancements)

---

## Overview

Cognition Assistant is an AI-powered chat interface for car dealership staff. It allows users to query their vehicle inventory using natural language, compare vehicles against competitors on AutoTrader, and get actionable insights about their stock.

### Key Capabilities

- **Natural Language Queries**: Ask questions like "show me all electric cars under £30,000" or "what's my oldest Ford Fiesta?"
- **Inventory Statistics**: Get instant stats on stock levels, pricing, days in stock, missing descriptions, etc.
- **Competitor Analysis**: Compare specific vehicles against AutoTrader listings with full spec extraction
- **Multi-Dealership Support**: Syncs and queries across all dealerships in an organisation
- **Vehicle Image Galleries**: Automatically displays vehicle photos inline in chat responses
- **Deep Comparison**: Fetches detailed competitor specs including service history, owners, warranty status

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Frontend (Browser)                        │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │  index.html │  │ inventory   │  │      app.js             │  │
│  │  (Chat UI)  │  │   .html     │  │  (Frontend Logic)       │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Express.js Server                            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │  server.js  │  │  database   │  │   claude-service.js     │  │
│  │  (Routes)   │  │    .js      │  │   (AI Integration)      │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│                                                                  │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ cognition   │  │ competitor  │  │   budget-service.js     │  │
│  │  -api.js    │  │  -service/  │  │   (Cost Tracking)       │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
        ┌──────────┐   ┌──────────┐   ┌──────────────┐
        │ Cognition│   │  Claude  │   │  AutoTrader  │
        │   API    │   │   API    │   │  (Puppeteer) │
        │ (Bluesky)│   │(Anthropic│   │  Scraping    │
        └──────────┘   └──────────┘   └──────────────┘
```

### Data Flow

1. **User sends message** → Frontend (`app.js`)
2. **Message sent to server** → `/api/chat` endpoint
3. **Claude processes query** → `claude-service.js` with tool definitions
4. **Claude calls tools** → Database queries, competitor searches, etc.
5. **Results returned** → Formatted response with images, links, tables
6. **Frontend renders** → Markdown formatting, image galleries injected

---

## Technology Stack

| Component | Technology | Purpose |
|-----------|------------|---------|
| **Runtime** | Node.js 18+ | Server runtime |
| **Framework** | Express.js | HTTP server and routing |
| **Database** | SQLite (sql.js) | In-memory vehicle storage |
| **AI** | Claude Sonnet 4 (Anthropic) | Natural language processing |
| **Scraping** | Puppeteer | AutoTrader competitor analysis |
| **Frontend** | Vanilla JS, CSS | Chat interface |

### Dependencies

```json
{
  "express": "^4.18.x",
  "dotenv": "^16.x",
  "sql.js": "^1.8.x",
  "@anthropic-ai/sdk": "^0.x",
  "puppeteer": "^21.x"
}
```

---

## File Structure

```
Cognition Assistant/
├── server.js                 # Main Express server, all routes
├── database.js               # SQLite database operations
├── claude-service.js         # Claude AI integration & tools
├── cognition-api.js          # Bluesky/Cognition API client
├── budget-service.js         # Competitor analysis cost tracking
├── .env                      # Environment variables (API keys)
├── package.json              # Dependencies
│
├── public/                   # Static frontend files
│   ├── index.html            # Main chat interface
│   ├── inventory.html        # Inventory browser/table view
│   ├── app.js                # Frontend JavaScript
│   └── styles.css            # Styling
│
├── competitor-service/       # AutoTrader scraping
│   ├── index.js              # Service entry point
│   ├── autotrader-scraper.js # Puppeteer scraping logic
│   └── screenshots/          # Saved screenshots
│
└── data/                     # Persisted data
    ├── vehicles.db           # SQLite database file
    └── budget.json           # Cost tracking data
```

---

## Data Synchronisation

### Overview

The system maintains a **local SQLite database** of vehicle data that is synchronised from the Cognition/Bluesky API. This local cache enables fast queries without hitting the external API for every request.

**Important:** The local database is a cache, not the source of truth. The Cognition system remains the master data source.

### How Sync Works

1. **Trigger sync** (manual button or API call)
2. **Fetch dealerships** from Cognition API
3. **For each dealership**, fetch all vehicles
4. **Save to local SQLite** database (INSERT OR REPLACE)
5. **Update sync timestamp**

### Sync Methods

#### Manual Sync (UI)
Users can click the **"Sync"** button in the top-right of the chat interface. This triggers a full sync of all dealerships.

#### API Sync
```bash
# Sync all dealerships
POST /api/sync/all

# Sync single dealership
POST /api/sync/dealerships/{dealershipId}/vehicles
```

#### Response Example
```json
{
  "success": true,
  "message": "Synced 2056 vehicles from 15 dealerships",
  "totalDealerships": 15,
  "totalVehicles": 2056,
  "results": [
    { "dealershipId": 9071, "dealershipName": "Example Motors", "vehicleCount": 150 },
    { "dealershipId": 9072, "dealershipName": "Another Dealer", "vehicleCount": 200 }
  ]
}
```

### Sync Frequency Recommendations

| Scenario | Recommended Frequency |
|----------|----------------------|
| **Development/Testing** | Manual as needed |
| **Production - Light Use** | Every 4-6 hours |
| **Production - Heavy Use** | Every 1-2 hours |
| **Real-time Requirements** | Consider webhook integration |

### Production Sync Options

For production, you'll likely want automated sync rather than relying on manual triggers:

#### Option 1: Cron Job / Scheduled Task
```bash
# Example: Sync every 2 hours via cron
0 */2 * * * curl -X POST http://localhost:3000/api/sync/all
```

#### Option 2: Node.js Scheduler
Add to `server.js`:
```javascript
// Sync every 2 hours
setInterval(async () => {
  console.log('⏰ Running scheduled sync...');
  // Trigger sync logic here
}, 2 * 60 * 60 * 1000);
```

#### Option 3: Webhook from Cognition (Ideal)
If Cognition supports webhooks, configure it to notify this system when vehicles are added/updated/deleted. This provides near-real-time sync without polling.

### What Gets Synced

| Data | Source | Local Storage |
|------|--------|---------------|
| Dealerships | `/api/v2/dealerships` | `dealerships` table |
| Vehicles | `/api/v2/vehicles/{dealershipId}` | `vehicles` table |
| Images | Included in vehicle data | `images` column (JSON) |
| Lifecycle States | Included in vehicle data | `lifecycle_state` column |

### Sync Considerations

1. **Full Sync Only**: Currently performs full replacement sync, not incremental. All vehicles are re-fetched each time.

2. **Sync Duration**: Depends on number of dealerships and vehicles. Typical sync of ~2000 vehicles takes 10-30 seconds.

3. **Data Freshness**: The UI shows "Last sync: [timestamp]" so users know how current the data is.

4. **Error Handling**: If a single dealership fails to sync, others continue. Errors are logged and returned in the response.

5. **Database Persistence**: The SQLite database is saved to disk after sync, so data survives server restarts.

---

## Core Features

### 1. Natural Language Vehicle Search

Users can query inventory using plain English:

- "Show me all electric cars"
- "What Ford Fiestas do we have under £15,000?"
- "Find vehicles that have been in stock over 90 days"
- "How many cars are missing descriptions?"

**How it works:**
- Claude interprets the query and calls appropriate tools
- Tools map to database queries with filters
- Results formatted with links to Cognition and image galleries

### 2. Competitor Analysis (Two-Step Flow)

**Step 1: Quick Compare** (`compare_vehicle_to_market`)
- User asks to compare a specific stock ID
- System searches AutoTrader for similar vehicles
- Returns table of competitors with prices, mileage, distance
- Shows market position (% above/below average)
- Cost: £0.02

**Step 2: Deep Compare** (`deep_compare_vehicle`)
- User requests more detail on specific competitors
- System fetches full listing pages via Puppeteer
- Extracts: trim, colour, owners, service history, warranty, features
- Explains pricing differences
- Cost: £0.01-0.05 depending on listings fetched

### 3. Image Galleries

When Claude mentions a vehicle by Stock ID, the frontend:
1. Detects the Stock ID in the response
2. Fetches images from `/api/vehicles/{stockId}/images`
3. Injects a scrollable thumbnail gallery
4. Users can click to view full-size images

**URL Transformation:**
Images are stored with UAT blob URLs but transformed to CDN URLs:
```
FROM: https://blueskyuat.blob.core.windows.net/cogstock-images/xxx.jpg
TO:   https://bluesky.cdn.imgeng.in/cogstock-images/xxx.jpg
```

### 4. Cognition Deep Links

Each vehicle includes a link to view it in Cognition:
```
https://dealercognition.co.uk/Cog/Inventory/VehicleDetails/{cosmosVehicleId}
```

The `cosmosVehicleId` (GUID) is synced from the API and used to generate these URLs.

### 5. Fuzzy Model Matching

Searches handle variations in model names:
- "F-Pace", "F Pace", "FPace", "F-PACE" all match
- Hyphens and spaces are normalized
- Multiple search patterns used for best matching

---

## API Endpoints

### Chat & AI

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/chat` | Send message to Claude AI |

**Request:**
```json
{
  "message": "Show me all electric cars",
  "conversationHistory": []
}
```

**Response:**
```json
{
  "success": true,
  "message": "Here are the electric vehicles...",
  "conversationHistory": [...],
  "screenshots": [],
  "debug": { "estimatedCost": 0.001234, ... }
}
```

### Vehicle Data

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/vehicles/search` | Search vehicles with filters |
| GET | `/api/vehicles/:stockId/images` | Get vehicle images |
| GET | `/api/stats` | Get inventory statistics |
| GET | `/api/debug/vehicle/:stockId` | Debug vehicle data |

### Sync

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/sync/all` | Sync all dealerships |
| POST | `/api/sync/dealerships/:id/vehicles` | Sync single dealership |

### Budget

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/budget` | Get current budget status |
| POST | `/api/budget/reset` | Reset budget to £5.00 |

---

## Database Schema

### Vehicles Table

```sql
CREATE TABLE vehicles (
  stock_id TEXT PRIMARY KEY,
  dealership_id INTEGER,
  cosmos_vehicle_id TEXT,          -- GUID for Cognition links
  manufacturer TEXT,
  model TEXT,
  derivative TEXT,
  price REAL,
  was_price REAL,
  mileage INTEGER,
  year_of_manufacture INTEGER,
  colour TEXT,
  fuel_type TEXT,
  transmission TEXT,
  body_type TEXT,
  doors INTEGER,
  seats INTEGER,
  engine_size INTEGER,
  bhp INTEGER,
  co2 INTEGER,
  mpg REAL,
  tax_cost REAL,
  registration TEXT,
  lifecycle_state TEXT,            -- Active, Draft, Reserved, Sold, Due In
  description TEXT,
  attention_grabber TEXT,
  images TEXT,                     -- JSON array of image URLs
  image_count INTEGER,
  days_in_stock INTEGER,
  date_added TEXT,
  synced_at TEXT
  -- ... additional fields
);
```

### Dealerships Table

```sql
CREATE TABLE dealerships (
  id INTEGER PRIMARY KEY,
  name TEXT,
  address TEXT,
  city TEXT,
  postcode TEXT,
  phone TEXT,
  email TEXT,
  latitude REAL,
  longitude REAL,
  synced_at TEXT
);
```

---

## Configuration

### Environment Variables (.env)

```bash
# Cognition/Bluesky API
COGNITION_API_URL=https://vehicles.blueskyinteractive.co.uk
COGNITION_API_KEY=your-api-key-here

# Claude AI (Anthropic)
ANTHROPIC_API_KEY=sk-ant-your-key-here

# Optional: Claude model selection
CLAUDE_MODEL=claude-sonnet-4-20250514
```

### Frontend Configuration (app.js)

```javascript
const CONFIG = {
  // Set to false for production to hide console debug output
  DEBUG_MODE: false
};
```

---

## Production Requirements

### 1. Authentication & Login System

**Current State:** No authentication - anyone with the URL can access the system.

**Required for Production:**
- User login system (username/password or SSO)
- Session management
- Role-based access control (admin, manager, salesperson)
- Logout functionality
- Password reset flow

**Suggested Approach:**
- JWT tokens for session management
- Integration with existing dealership authentication systems
- Consider OAuth2 for enterprise SSO

### 2. Multi-Tenant API Key Management

**Current State:** Single API key in `.env` file shared by all users.

**Required for Production:**
- Per-user or per-organisation API key storage
- Secure key storage (encrypted in database, not plain text)
- Admin interface to manage keys
- Usage tracking per API key

**Database Addition:**
```sql
CREATE TABLE api_keys (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  organisation_id INTEGER,
  anthropic_key TEXT ENCRYPTED,
  cognition_key TEXT ENCRYPTED,
  created_at TEXT,
  last_used TEXT
);
```

### 3. Budget Display with Margin

**Current State:** Shows raw API costs (e.g., £0.02 per comparison).

**Required for Production:**
- Add configurable margin percentage
- Round up to nearest 5p for clean display
- Separate tracking of cost vs. charged amount

**Implementation:**
```javascript
// In budget-service.js
const MARGIN_PERCENTAGE = 1.5;  // 50% margin
const ROUNDING = 0.05;          // Round to nearest 5p

function calculateChargedAmount(rawCost) {
  const withMargin = rawCost * MARGIN_PERCENTAGE;
  return Math.ceil(withMargin / ROUNDING) * ROUNDING;
}

// Example: £0.02 raw → £0.03 with margin → £0.05 rounded
```

**Config Addition:**
```javascript
const BILLING_CONFIG = {
  marginPercentage: 1.5,    // 50% margin
  roundingIncrement: 0.05,  // Round to 5p
  currency: 'GBP',
  budgetLimit: 5.00
};
```

### 4. Server-Side Logging

**Current State:** Console logs only, lost on restart.

**Required for Production:**
- Persistent logging to files
- Log rotation
- Error tracking (consider Sentry or similar)
- Usage analytics

### 5. Database Persistence

**Current State:** SQLite in-memory, data lost on restart.

**Required for Production:**
- Persistent SQLite file storage (already partially implemented)
- Regular backups
- Consider PostgreSQL for multi-server deployment

### 6. HTTPS/SSL

**Current State:** HTTP only (localhost development).

**Required for Production:**
- SSL certificate
- HTTPS enforcement
- Secure cookie settings

### 7. Rate Limiting

**Current State:** No rate limiting beyond Claude API limits.

**Required for Production:**
- Per-user rate limiting
- Graceful handling of limits
- Queue system for high-traffic periods

---

## Known Limitations

### 1. Image URL Formats
Some vehicles have UAT blob URLs that need transformation to CDN URLs. The system handles this automatically, but new URL formats may need additional mappings.

### 2. Model Name Inconsistencies
Dealership data may have inconsistent model names (e.g., "F-PACE" vs "F Pace"). Fuzzy matching helps but isn't perfect.

### 3. Stock ID Formats
Stock IDs can be very long numbers (15+ digits) which JavaScript handles as strings to prevent precision loss.

### 4. Session Memory
Claude maintains conversation context within a session but has no persistent memory across sessions.

### 5. Competitor Screenshots
AutoTrader scraping may fail if the site structure changes. Screenshots are stored locally and may need cleanup.

---

## Future Enhancements

### Suggested Improvements

1. **Bulk Operations**
   - Update multiple vehicle descriptions at once
   - Bulk price adjustments
   - Mass lifecycle state changes

2. **Scheduled Reports**
   - Daily inventory summary emails
   - Weekly competitor price reports
   - Monthly performance analytics

3. **Alerts & Notifications**
   - Price drop alerts for competitors
   - Stock aging warnings
   - Missing data notifications

4. **Advanced Analytics**
   - Price optimisation suggestions
   - Demand forecasting
   - Seasonal trend analysis

5. **Mobile App**
   - Native iOS/Android apps
   - Push notifications
   - Barcode/VIN scanning

6. **Integration Expansion**
   - Other listing sites (eBay Motors, Gumtree, etc.)
   - CRM integration
   - DMS integration

---

## Support & Maintenance

### Common Issues

**"Rate limit error"**
- Wait 60 seconds and retry
- Consider upgrading Anthropic API tier

**"No vehicles found" when vehicles exist**
- Check model name spelling variations
- Try broader search terms
- Verify sync has completed

**Images not loading**
- Check if URLs need CDN transformation
- Verify images exist in Cognition

**Competitor search fails**
- Check demo budget hasn't been exhausted
- Verify internet connectivity
- AutoTrader may have changed page structure

### Useful Debug Endpoints

```
GET /api/debug/vehicle/{stockId}  - Check vehicle data and image URLs
GET /api/stats                     - Verify vehicle counts
GET /api/budget                    - Check remaining budget
GET /api/health                    - Server health check
```

---

## Appendix: Claude Tools Reference

The AI has access to these tools:

| Tool | Purpose | Cost |
|------|---------|------|
| `search_vehicles` | Search inventory with filters | Free |
| `count_vehicles` | Get exact count of matching vehicles | Free |
| `get_vehicle_details` | Get full details for one vehicle | Free |
| `get_inventory_stats` | Get inventory statistics | Free |
| `get_dealerships` | Get dealership information | Free |
| `compare_vehicle_to_market` | Quick competitor comparison | £0.02 |
| `deep_compare_vehicle` | Detailed competitor analysis | £0.01-0.05 |
| `search_autotrader` | General AutoTrader search | £0.02 |
| `check_competitor_budget` | Check remaining budget | Free |

---

*Document generated: February 2026*
*For questions, contact the development team.*
