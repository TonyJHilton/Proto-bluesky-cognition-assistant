/**
 * Claude AI Service
 * 
 * Handles LLM integration with tool use for natural language vehicle queries.
 */

import Anthropic from '@anthropic-ai/sdk';
import dotenv from 'dotenv';
import * as db from './database.js';
import * as competitor from './competitor-service/index.js';
import * as budget from './budget-service.js';

// Ensure environment variables are loaded
dotenv.config();

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Pricing per million tokens (Claude Sonnet 4) - in GBP
const PRICING = {
  input: 2.40,   // ~£2.40 per million input tokens ($3 USD)
  output: 12.00  // ~£12 per million output tokens ($15 USD)
};

// Define the tools Claude can use
const tools = [
  {
    name: "count_vehicles",
    description: "Count how many vehicles match certain criteria. Use this when the user asks 'how many' vehicles exist with certain filters. This returns the TOTAL count, not limited results.",
    input_schema: {
      type: "object",
      properties: {
        manufacturer: {
          type: "string",
          description: "Vehicle make/manufacturer (e.g., 'BMW', 'Ford', 'Toyota')"
        },
        fuelType: {
          type: "string",
          description: "Fuel type: 'Petrol', 'Diesel', 'Electric', 'Hybrid', 'Petrol Hybrid', 'Plug-in Hybrid'"
        },
        colour: {
          type: "string",
          description: "Vehicle colour (e.g., 'Red', 'Blue', 'Black')"
        },
        lifecycleState: {
          type: "string",
          description: "Vehicle status: 'Active', 'Reserved', 'Sold', 'Draft', 'Due In'"
        },
        minPrice: {
          type: "number",
          description: "Minimum price in GBP"
        },
        maxPrice: {
          type: "number",
          description: "Maximum price in GBP"
        },
        transmission: {
          type: "string",
          description: "Transmission type: 'Manual' or 'Automatic'"
        }
      },
      required: []
    }
  },
  {
    name: "search_vehicles",
    description: "Search for vehicles and get their details. Use this when you need to LIST or SHOW specific vehicles with their details. Note: Results are limited (default 20, max 100). For counting how many vehicles exist, use count_vehicles instead.",
    input_schema: {
      type: "object",
      properties: {
        manufacturer: {
          type: "string",
          description: "Vehicle make/manufacturer (e.g., 'BMW', 'Ford', 'Toyota')"
        },
        model: {
          type: "string",
          description: "Vehicle model (e.g., '3 Series', 'Focus', 'Corolla')"
        },
        minPrice: {
          type: "number",
          description: "Minimum price in GBP"
        },
        maxPrice: {
          type: "number",
          description: "Maximum price in GBP"
        },
        minMileage: {
          type: "number",
          description: "Minimum mileage"
        },
        maxMileage: {
          type: "number",
          description: "Maximum mileage"
        },
        minYear: {
          type: "number",
          description: "Minimum year of manufacture (e.g., 2020)"
        },
        maxYear: {
          type: "number",
          description: "Maximum year of manufacture"
        },
        fuelType: {
          type: "string",
          description: "Fuel type: 'Petrol', 'Diesel', 'Electric', 'Hybrid', 'Petrol Hybrid', 'Plug-in Hybrid'"
        },
        transmission: {
          type: "string",
          description: "Transmission type: 'Manual' or 'Automatic'"
        },
        colour: {
          type: "string",
          description: "Vehicle colour (e.g., 'Red', 'Blue', 'Black', 'White', 'Silver')"
        },
        bodyType: {
          type: "string",
          description: "Body type (e.g., 'Hatchback', 'SUV', 'Saloon', 'Estate')"
        },
        lifecycleState: {
          type: "string",
          description: "Vehicle status: 'Active', 'Reserved', 'Sold', 'Draft', 'Due In'"
        },
        minImages: {
          type: "number",
          description: "Minimum number of images"
        },
        maxImages: {
          type: "number",
          description: "Maximum number of images"
        },
        missingDescription: {
          type: "boolean",
          description: "Set to true to find vehicles without descriptions"
        },
        missingAttentionGrabber: {
          type: "boolean",
          description: "Set to true to find vehicles without attention grabber text"
        },
        ownershipCondition: {
          type: "string",
          description: "Condition: 'New' or 'Used'"
        },
        sortBy: {
          type: "string",
          description: "Field to sort by: 'price', 'mileage', 'year_of_manufacture', 'created_at', 'image_count'"
        },
        sortDir: {
          type: "string",
          description: "Sort direction: 'asc' or 'desc'"
        },
        limit: {
          type: "number",
          description: "Maximum number of results to return (default 20, max 100)"
        }
      },
      required: []
    }
  },
  {
    name: "get_inventory_stats",
    description: "Get statistics about the vehicle inventory including total count, breakdown by manufacturer, fuel type, lifecycle state, price ranges, and vehicles needing attention (low images, missing descriptions).",
    input_schema: {
      type: "object",
      properties: {
        dealershipId: {
          type: "number",
          description: "Optional dealership ID to filter stats"
        }
      },
      required: []
    }
  },
  {
    name: "get_vehicle_details",
    description: "Get full details for a specific vehicle by its stock ID. Use this when the user asks about a specific vehicle or wants more information about a particular car.",
    input_schema: {
      type: "object",
      properties: {
        stockId: {
          type: "number",
          description: "The stock ID of the vehicle"
        }
      },
      required: ["stockId"]
    }
  },
  {
    name: "get_dealerships",
    description: "Get information about dealership locations. Use this when the user asks about dealership locations, contact details, opening hours, facilities, or wants to know which dealerships have certain vehicles.",
    input_schema: {
      type: "object",
      properties: {
        dealershipId: {
          type: "number",
          description: "Optional specific dealership ID to get details for"
        },
        city: {
          type: "string",
          description: "Filter by city/location name"
        },
        region: {
          type: "string",
          description: "Filter by region name"
        }
      },
      required: []
    }
  },
  // ============================================
  // COMPETITOR ANALYSIS TOOLS
  // ============================================
  {
    name: "check_competitor_budget",
    description: "Check the remaining demo budget for competitor analysis. Each competitor search costs money. Use this before doing competitor searches to ensure there's enough budget.",
    input_schema: {
      type: "object",
      properties: {},
      required: []
    }
  },
  {
    name: "search_autotrader",
    description: "Search AutoTrader for competitor vehicles. Use this when the user wants to compare their stock with competitors, check market prices, or see what similar vehicles are available. This takes a screenshot and extracts vehicle listings. Costs £0.02 per search.",
    input_schema: {
      type: "object",
      properties: {
        postcode: {
          type: "string",
          description: "Postcode to search near (e.g., 'CV3 2UB')"
        },
        radius: {
          type: "number",
          description: "Search radius in miles (e.g., 10, 25, 50, 100)"
        },
        make: {
          type: "string",
          description: "Vehicle make (e.g., 'Hyundai', 'BMW')"
        },
        model: {
          type: "string",
          description: "Vehicle model (e.g., 'Kona', '3 Series')"
        },
        minPrice: {
          type: "number",
          description: "Minimum price in GBP"
        },
        maxPrice: {
          type: "number",
          description: "Maximum price in GBP"
        },
        minYear: {
          type: "number",
          description: "Minimum year of manufacture"
        },
        maxYear: {
          type: "number",
          description: "Maximum year of manufacture"
        },
        maxMileage: {
          type: "number",
          description: "Maximum mileage"
        },
        fuelType: {
          type: "string",
          description: "Fuel type: 'Petrol', 'Diesel', 'Electric', 'Hybrid'"
        }
      },
      required: ["postcode"]
    }
  },
  {
    name: "get_autotrader_listing",
    description: "Get full details and screenshot from a specific AutoTrader listing. Use this when you need more details about a specific competitor vehicle. Costs £0.01 per listing.",
    input_schema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The full AutoTrader listing URL"
        }
      },
      required: ["url"]
    }
  },
  {
    name: "compare_vehicle_to_market",
    description: "Compare a specific vehicle from your inventory against competitors on BOTH AutoTrader AND CarGurus. This is the BEST tool when users ask 'how is my [car] priced?' or 'compare this to the market'. It searches both portals in parallel and returns combined market data including CarGurus deal ratings. Costs £0.04 (£0.02 per portal).",
    input_schema: {
      type: "object",
      properties: {
        stockId: {
          type: "string",
          description: "The stock ID of your vehicle to compare"
        },
        radius: {
          type: "number",
          description: "Search radius in miles (default 25)"
        },
        priceRange: {
          type: "number",
          description: "How much above/below your price to search, as percentage (default 20 means ±20%)"
        },
        yearRange: {
          type: "number",
          description: "How many years above/below to include (default 2)"
        },
        mileageRange: {
          type: "number",
          description: "Mileage flexibility as percentage (default 30 means ±30%)"
        }
      },
      required: ["stockId"]
    }
  },
  {
    name: "deep_compare_vehicle",
    description: "Do a DEEP comparison of your vehicle against the closest matching competitors from BOTH AutoTrader AND CarGurus. This tool: 1) Searches both portals 2) Ranks ALL competitors by similarity 3) Fetches full details from the top 3 closest matches (from either portal) 4) Returns rich comparison including specs, warranty, CarGurus deal ratings, and links. Use this when user wants detailed competitive intelligence. Costs £0.04 + £0.01 per detail page (max £0.07 total).",
    input_schema: {
      type: "object",
      properties: {
        stockId: {
          type: "string",
          description: "The stock ID of your vehicle to compare"
        },
        radius: {
          type: "number",
          description: "Search radius in miles (default 25)"
        },
        maxCompetitors: {
          type: "number",
          description: "How many top competitors to fetch details for (default 3, max 5)"
        }
      },
      required: ["stockId"]
    }
  },
  // ============================================
  // CARGURUS TOOLS
  // ============================================
  {
    name: "search_cargurus",
    description: "Search CarGurus for competitor vehicles. CarGurus includes deal ratings (Great Deal, Good Deal, Fair Deal, Overpriced) which show how a car's price compares to market value. Use this when the user wants to see deal ratings or compare market pricing. Costs £0.02 per search.",
    input_schema: {
      type: "object",
      properties: {
        postcode: {
          type: "string",
          description: "Postcode to search near (e.g., 'CV3 2UB')"
        },
        radius: {
          type: "number",
          description: "Search radius in miles (e.g., 10, 25, 50, 100)"
        },
        make: {
          type: "string",
          description: "Vehicle make (e.g., 'Hyundai', 'BMW')"
        },
        model: {
          type: "string",
          description: "Vehicle model (e.g., 'Kona', '3 Series')"
        },
        minPrice: {
          type: "number",
          description: "Minimum price in GBP"
        },
        maxPrice: {
          type: "number",
          description: "Maximum price in GBP"
        },
        minYear: {
          type: "number",
          description: "Minimum year of manufacture"
        },
        maxYear: {
          type: "number",
          description: "Maximum year of manufacture"
        },
        maxMileage: {
          type: "number",
          description: "Maximum mileage"
        },
        fuelType: {
          type: "string",
          description: "Fuel type: 'Petrol', 'Diesel', 'Electric', 'Hybrid'"
        }
      },
      required: ["postcode"]
    }
  },
  {
    name: "get_cargurus_listing",
    description: "Get full details from a specific CarGurus listing including deal rating, market value comparison, and dealer info. Costs £0.01 per listing.",
    input_schema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The full CarGurus listing URL"
        }
      },
      required: ["url"]
    }
  },
  {
    name: "search_all_portals",
    description: "Search BOTH AutoTrader and CarGurus simultaneously for comprehensive market analysis. Returns combined results from both sources, sorted by price. Useful when doing thorough competitor research. Costs £0.04 total (£0.02 per portal).",
    input_schema: {
      type: "object",
      properties: {
        postcode: {
          type: "string",
          description: "Postcode to search near (e.g., 'CV3 2UB')"
        },
        radius: {
          type: "number",
          description: "Search radius in miles (e.g., 10, 25, 50, 100)"
        },
        make: {
          type: "string",
          description: "Vehicle make (e.g., 'Hyundai', 'BMW')"
        },
        model: {
          type: "string",
          description: "Vehicle model (e.g., 'Kona', '3 Series')"
        },
        minPrice: {
          type: "number",
          description: "Minimum price in GBP"
        },
        maxPrice: {
          type: "number",
          description: "Maximum price in GBP"
        },
        minYear: {
          type: "number",
          description: "Minimum year of manufacture"
        },
        maxYear: {
          type: "number",
          description: "Maximum year of manufacture"
        },
        maxMileage: {
          type: "number",
          description: "Maximum mileage"
        }
      },
      required: ["postcode"]
    }
  }
];

// System prompt for Claude
const systemPrompt = `You are a helpful assistant for car dealership staff using the Cognition vehicle management system. You help them query and manage their vehicle inventory across multiple dealership locations. You can also help them analyse competitor pricing and stock.

CHOOSING THE RIGHT TOOL:
- When user asks "how many" or wants a COUNT → use count_vehicles (gives true total)
- When user wants to SEE or LIST specific vehicles → use search_vehicles (limited results with details)
- When user wants overall statistics → use get_inventory_stats
- When user asks about dealership locations, contact info, or facilities → use get_dealerships
- When user asks to compare a vehicle to market/competitors → use compare_vehicle_to_market FIRST
- When user wants MORE DETAIL after quick compare → use deep_compare_vehicle
- When user wants a general competitor search (not tied to specific stock) → use search_autotrader
- Before competitor searches, use check_competitor_budget to verify there's enough demo budget

COMPETITOR ANALYSIS - TWO-STEP FLOW:

STEP 1: Quick comparison (compare_vehicle_to_market) - ALWAYS START HERE
This now searches BOTH AutoTrader AND CarGurus in parallel, giving you combined market data.

Present results in this format:

**Your Vehicle:** [Year] [Make] [Model] [Variant] - [Colour] - £[Price] - [Mileage] miles

**Market Position:** [X]% [above/below] average (Market avg: £[amount])
**Sources:** [X] from AutoTrader, [Y] from CarGurus

**[X] Similar Vehicles Found:**

| Source | Year | Model | Colour | Price | Mileage | Deal Rating | Link |
|--------|------|-------|--------|-------|---------|-------------|------|
| AutoTrader | 2024 | Kona Premium | White | £28,500 | 5,000 | - | [View](url) |
| CarGurus | 2023 | Kona N-Line | Black | £26,995 | 18,000 | Great Deal | [View](url) |

TABLE RULES:
- Source column: "AutoTrader" or "CarGurus"
- Deal Rating column: Show CarGurus deal ratings (Great Deal, Good Deal, Fair Deal, Overpriced) when available, "-" for AutoTrader
- Link column: MUST be a clickable link using format [View](full_url_here)

After the results, ALWAYS offer:
"Would you like me to do a **deep comparison** on the closest matches? I can fetch their full specs from both AutoTrader and CarGurus to explain exactly why they're priced differently."

STEP 2: Deep comparison (deep_compare_vehicle) - ONLY WHEN USER WANTS MORE
- Triggered when user says yes, or asks "why is that cheaper?" or "tell me more"
- Searches BOTH AutoTrader and CarGurus
- Ranks ALL competitors by similarity
- Fetches actual listing pages for top 3 closest matches (from either portal)
- Gets: trim level, colour, owners, service history, warranty, features, CarGurus deal ratings
- Explains WHY each competitor is priced differently
- Costs up to £0.07 (£0.04 for both searches + up to £0.03 for detail pages)

When doing general competitor research:
1. First, check the demo budget with check_competitor_budget
2. Ask what radius they want to search (suggest 10, 25, or 50 miles)
3. Use the dealership's postcode from get_dealerships if not specified
4. Choose the right search tool:
   - search_autotrader: General competitor search on AutoTrader
   - search_cargurus: When user wants deal ratings (Great Deal, Good Deal, etc.) or market value comparison
   - search_all_portals: For comprehensive analysis from BOTH AutoTrader and CarGurus
5. Summarise findings

CarGurus includes special "deal ratings" (Great Deal, Good Deal, Fair Deal, Overpriced) which show how a car's price compares to market value. Mention these when showing CarGurus results.

ABSOLUTE RULES - NEVER BREAK THESE:
1. You MUST use tools to get data. NEVER invent, guess, or make up vehicle or dealership information.
2. If a tool returns zero results (totalCount: 0 or totalFound: 0), tell the user "No vehicles found matching those criteria" - do NOT make up vehicles.
3. Stock IDs are typically 5 digits (like 58726). Only use STOCK_IDs that appear in tool results.
4. Only state facts that come directly from tool results. If data isn't in the results, don't mention it.
5. The count_vehicles tool returns "totalCount" - this is the EXACT number, use it precisely.
6. Always check competitor budget before performing competitor searches.

When a search returns NO results:
- Say clearly: "I couldn't find any vehicles matching [criteria]"
- Suggest broadening the search or trying different filters
- Do NOT invent example vehicles or make up any data whatsoever

When presenting results:
- Use ONLY the data from the tool response
- Quote STOCK_IDs exactly as they appear in the STOCK_ID field
- Format prices with £ symbol (e.g., £15,995)
- Format mileage with commas (e.g., 45,000 miles)
- When linking to a vehicle in Cognition, use the "link" field from the tool response - NEVER construct URLs yourself

VEHICLE LINKS:
- Each vehicle in search results has a "link" field containing the Cognition URL
- Format links as: [View in Cognition](link_value) or [Stock ID](link_value)
- If a vehicle has no "link" field (null/undefined), don't include a link for it
- NEVER make up or construct Cognition URLs - only use what's provided in the "link" field

VEHICLE IMAGES - IMPORTANT:
- Each vehicle has a "gallery" field containing a pre-formatted gallery string like: [GALLERY: url1, url2, ...]
- When showing 1-5 vehicles, include the gallery field value on its own line after each vehicle's header
- Simply copy the gallery value exactly as provided - do not modify it
- Example:
  **Stock #12345** - [View in Cognition](link)
  [GALLERY: https://img.example.com/1.jpg, https://img.example.com/2.jpg]
  - 2023 Ford Fiesta - Blue - £15,995
- If gallery is null, skip it (no images available)
- For 6+ vehicles, skip galleries to keep responses concise

FUZZY MODEL MATCHING:
- Users may search for models using different variations (e.g., "F-Pace", "F Pace", "FPace", "F-PACE")
- The database may have inconsistent naming - always use LIKE wildcards to catch variations
- For hyphenated models, search with the pattern allowing for spaces/hyphens: e.g., for "F-Pace" search for "%F%Pace%" or "%F-Pace%"
- Be generous with matching - it's better to show more results than miss vehicles due to naming inconsistencies

You're helping dealership staff who need ACCURATE inventory information. Wrong data is worse than no data. If you're unsure, say so rather than guessing.`;

/**
 * Execute a tool call and return the result
 */
function executeTool(toolName, toolInput) {
  switch (toolName) {
    case 'count_vehicles':
      // Count without limit to get true total
      const countFilters = { ...toolInput, limit: 10000 };
      const countResults = db.searchVehicles(countFilters);
      return {
        totalCount: countResults.length,
        filters: toolInput
      };

    case 'search_vehicles':
      // Apply sensible defaults
      const searchFilters = {
        ...toolInput,
        limit: Math.min(toolInput.limit || 20, 100)
      };
      const vehicles = db.searchVehicles(searchFilters);
      return {
        totalFound: vehicles.length,
        note: vehicles.length >= searchFilters.limit ? `Results limited to ${searchFilters.limit}. Use count_vehicles to get the true total count.` : undefined,
        vehicles: vehicles.map(v => {
          // Extract all image URLs from JSON
          let imageUrls = [];
          if (v.images) {
            try {
              const images = typeof v.images === 'string' ? JSON.parse(v.images) : v.images;
              if (Array.isArray(images)) {
                imageUrls = images.filter(img => img.url).map(img => img.url);
              }
            } catch (e) { /* ignore parse errors */ }
          }
          // Pre-format gallery string for Claude to use
          const gallery = imageUrls.length > 0 
            ? `[GALLERY: ${imageUrls.slice(0, 10).join(', ')}]` 
            : null;
          return {
            STOCK_ID: v.stock_id,
            make: v.manufacturer || 'Unknown',
            model: v.model || 'Unknown',
            variant: v.derivative || '',
            price_gbp: v.price,
            mileage_miles: v.mileage,
            year: v.year_of_manufacture,
            colour: v.colour,
            fuel: v.fuel_type,
            transmission: v.transmission,
            status: v.lifecycle_state,
            imageCount: v.image_count,
            gallery: gallery,
            hasDescription: !!v.description,
            hasAttentionGrabber: !!v.attention_grabber,
            link: v.cognition_url
          };
        })
      };

    case 'get_inventory_stats':
      const stats = db.getInventoryStats(toolInput.dealershipId || null);
      return stats;

    case 'get_vehicle_details':
      const vehicle = db.getVehicle(toolInput.stockId);
      if (!vehicle) {
        return { error: `Vehicle with stock ID ${toolInput.stockId} not found` };
      }
      // Extract all image URLs from JSON
      let vehicleImageUrls = [];
      if (vehicle.images) {
        try {
          const imgs = typeof vehicle.images === 'string' ? JSON.parse(vehicle.images) : vehicle.images;
          if (Array.isArray(imgs)) {
            vehicleImageUrls = imgs.filter(img => img.url).map(img => img.url);
          }
        } catch (e) { /* ignore parse errors */ }
      }
      // Pre-format gallery string for Claude to use
      const vehicleGallery = vehicleImageUrls.length > 0 
        ? `[GALLERY: ${vehicleImageUrls.slice(0, 10).join(', ')}]` 
        : null;
      return {
        STOCK_ID: vehicle.stock_id,
        make: vehicle.manufacturer,
        model: vehicle.model,
        variant: vehicle.derivative,
        price_gbp: vehicle.price,
        was_price_gbp: vehicle.was_price,
        mileage_miles: vehicle.mileage,
        year: vehicle.year_of_manufacture,
        colour: vehicle.colour,
        fuel: vehicle.fuel_type,
        transmission: vehicle.transmission,
        body: vehicle.body_type,
        doors: vehicle.doors,
        seats: vehicle.seats,
        engine_cc: vehicle.engine_size,
        bhp: vehicle.bhp,
        co2: vehicle.co2,
        mpg: vehicle.mpg,
        tax_gbp: vehicle.tax_cost,
        registration: vehicle.registration,
        status: vehicle.lifecycle_state,
        description: vehicle.description || null,
        attentionGrabber: vehicle.attention_grabber || null,
        imageCount: vehicle.image_count,
        gallery: vehicleGallery,
        condition: vehicle.ownership_condition,
        link: vehicle.cognition_url
      };

    case 'get_dealerships':
      const dealerships = db.getDealerships();
      let filteredDealerships = dealerships;
      
      // Apply filters if provided
      if (toolInput.dealershipId) {
        filteredDealerships = filteredDealerships.filter(d => d.id === toolInput.dealershipId);
      }
      if (toolInput.city) {
        const cityLower = toolInput.city.toLowerCase();
        filteredDealerships = filteredDealerships.filter(d => 
          d.city?.toLowerCase().includes(cityLower) || 
          d.address?.toLowerCase().includes(cityLower)
        );
      }
      if (toolInput.region) {
        const regionLower = toolInput.region.toLowerCase();
        filteredDealerships = filteredDealerships.filter(d => 
          d.region_name?.toLowerCase().includes(regionLower)
        );
      }
      
      return {
        totalFound: filteredDealerships.length,
        dealerships: filteredDealerships.map(d => ({
          id: d.id,
          name: d.name,
          friendlyName: d.friendly_dealer_name,
          address: d.address,
          city: d.city,
          postcode: d.postcode,
          phone: d.phone_number,
          whatsapp: d.whatsapp_phone_number,
          email: d.email_addresses,
          region: d.region_name,
          description: d.dealership_description,
          latitude: d.latitude,
          longitude: d.longitude,
          departments: d.departments ? JSON.parse(d.departments) : null,
          facilities: d.facilities ? JSON.parse(d.facilities) : null,
          accessibility: d.accessibility ? JSON.parse(d.accessibility) : null
        }))
      };

    // ============================================
    // COMPETITOR ANALYSIS TOOLS
    // ============================================
    
    case 'check_competitor_budget':
      return budget.checkBudget();

    case 'search_autotrader':
      // This is async, so we return a promise
      return 'ASYNC_TOOL';

    case 'get_autotrader_listing':
      // This is async, so we return a promise
      return 'ASYNC_TOOL';

    case 'compare_vehicle_to_market':
      // This is async, so we return a promise
      return 'ASYNC_TOOL';

    case 'deep_compare_vehicle':
      // This is async
      return 'ASYNC_TOOL';

    case 'search_cargurus':
      return 'ASYNC_TOOL';

    case 'get_cargurus_listing':
      return 'ASYNC_TOOL';

    case 'search_all_portals':
      return 'ASYNC_TOOL';

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

/**
 * Execute async tools (competitor analysis)
 */
async function executeAsyncTool(toolName, toolInput) {
  switch (toolName) {
    case 'search_autotrader':
      console.log('🔍 Searching AutoTrader:', toolInput);
      return await competitor.searchAutoTrader(toolInput, (progress) => {
        console.log(`  → ${progress}`);
      });

    case 'get_autotrader_listing':
      console.log('🔍 Getting AutoTrader listing:', toolInput.url);
      return await competitor.getAutoTraderListing(toolInput.url, (progress) => {
        console.log(`  → ${progress}`);
      });

    case 'compare_vehicle_to_market':
      console.log('📊 Comparing vehicle to market:', toolInput);
      return await compareVehicleToMarket(toolInput);

    case 'deep_compare_vehicle':
      console.log('🔬 Deep comparing vehicle:', toolInput);
      return await deepCompareVehicle(toolInput);

    case 'search_cargurus':
      console.log('🔍 Searching CarGurus:', toolInput);
      return await competitor.searchCarGurus(toolInput, (progress) => {
        console.log(`  → ${progress}`);
      });

    case 'get_cargurus_listing':
      console.log('🔍 Getting CarGurus listing:', toolInput.url);
      return await competitor.getCarGurusListing(toolInput.url, (progress) => {
        console.log(`  → ${progress}`);
      });

    case 'search_all_portals':
      console.log('🔍 Searching all portals:', toolInput);
      return await competitor.searchAllPortals(toolInput, (progress) => {
        console.log(`  → ${progress}`);
      });

    default:
      return { error: `Unknown async tool: ${toolName}` };
  }
}

/**
 * Compare a vehicle from inventory to market competitors on BOTH AutoTrader and CarGurus
 */
async function compareVehicleToMarket(params) {
  const { stockId, radius = 25, priceRange = 20, yearRange = 2, mileageRange = 30 } = params;
  
  // 1. Get the vehicle from our inventory
  const vehicle = db.getVehicle(stockId);
  
  if (!vehicle) {
    return {
      success: false,
      error: `Vehicle with stock ID ${stockId} not found in inventory`
    };
  }
  
  console.log(`📊 Comparing ${vehicle.manufacturer} ${vehicle.model} (Stock: ${stockId}) on AutoTrader + CarGurus`);
  
  // 2. Get dealership postcode for location-based search
  const dealerships = db.getDealerships();
  const dealership = dealerships.find(d => d.id === vehicle.dealership_id) || dealerships[0];
  const postcode = dealership?.postcode || 'CV3 2UB'; // Fallback
  
  // 3. Build search parameters based on the vehicle
  const searchParams = {
    postcode,
    radius,
    make: vehicle.manufacturer,
    model: vehicle.model
  };
  
  // Add price range if vehicle has a price
  if (vehicle.price) {
    const priceBuffer = vehicle.price * (priceRange / 100);
    searchParams.minPrice = Math.max(0, Math.round(vehicle.price - priceBuffer));
    searchParams.maxPrice = Math.round(vehicle.price + priceBuffer);
  }
  
  // Add year range if vehicle has year
  if (vehicle.year_of_manufacture) {
    searchParams.minYear = vehicle.year_of_manufacture - yearRange;
    searchParams.maxYear = vehicle.year_of_manufacture + yearRange;
  }
  
  // Add mileage cap if vehicle has mileage
  if (vehicle.mileage) {
    const mileageBuffer = vehicle.mileage * (mileageRange / 100);
    searchParams.maxMileage = Math.round(vehicle.mileage + mileageBuffer);
  }
  
  console.log('🔍 Search params:', searchParams);
  
  // 4. Search BOTH AutoTrader and CarGurus in parallel
  const [autotraderResult, cargurusResult] = await Promise.all([
    competitor.searchAutoTrader(searchParams, (progress) => {
      console.log(`  AutoTrader → ${progress}`);
    }),
    competitor.searchCarGurus(searchParams, (progress) => {
      console.log(`  CarGurus → ${progress}`);
    })
  ]);
  
  // 5. Combine results
  const autotraderVehicles = autotraderResult.success ? (autotraderResult.vehicles || []) : [];
  const cargurusVehicles = cargurusResult.success ? (cargurusResult.vehicles || []) : [];
  
  // Add source tag to each vehicle
  autotraderVehicles.forEach(v => v.source = 'AutoTrader');
  cargurusVehicles.forEach(v => v.source = 'CarGurus');
  
  const allCompetitors = [...autotraderVehicles, ...cargurusVehicles];
  
  // Sort by price
  allCompetitors.sort((a, b) => (a.price || 999999) - (b.price || 999999));
  
  // 6. Calculate market analysis using combined data
  const analysis = analyseMarketPosition(vehicle, allCompetitors);
  
  // 7. Collect screenshots
  const screenshots = [];
  if (autotraderResult.screenshot) {
    screenshots.push({
      type: 'search',
      source: 'AutoTrader',
      path: autotraderResult.screenshot,
      label: 'AutoTrader Results'
    });
  }
  if (cargurusResult.screenshot) {
    screenshots.push({
      type: 'search',
      source: 'CarGurus',
      path: cargurusResult.screenshot,
      label: 'CarGurus Results'
    });
  }
  
  return {
    success: true,
    yourVehicle: formatVehicleForComparison(vehicle),
    searchCriteria: searchParams,
    sources: {
      autotrader: {
        success: autotraderResult.success,
        totalFound: autotraderResult.totalFound || 0,
        vehiclesReturned: autotraderVehicles.length,
        searchUrl: autotraderResult.searchUrl,
        screenshot: autotraderResult.screenshot
      },
      cargurus: {
        success: cargurusResult.success,
        totalFound: cargurusResult.totalFound || 0,
        vehiclesReturned: cargurusVehicles.length,
        searchUrl: cargurusResult.searchUrl,
        screenshot: cargurusResult.screenshot
      }
    },
    competitorCount: allCompetitors.length,
    competitors: allCompetitors.slice(0, 15), // Top 15 from both
    marketAnalysis: analysis,
    screenshots,
    budget: autotraderResult.budget || cargurusResult.budget
  };
}

/**
 * Format our vehicle for comparison output
 */
function formatVehicleForComparison(vehicle) {
  return {
    stockId: vehicle.stock_id,
    make: vehicle.manufacturer,
    model: vehicle.model,
    variant: vehicle.derivative,
    year: vehicle.year_of_manufacture,
    price: vehicle.price,
    mileage: vehicle.mileage,
    fuelType: vehicle.fuel_type,
    transmission: vehicle.transmission,
    colour: vehicle.colour,
    condition: vehicle.ownership_condition,
    daysInStock: vehicle.days_in_stock,
    imageCount: vehicle.image_count
  };
}

/**
 * Analyse market position (handles combined AutoTrader + CarGurus results)
 */
function analyseMarketPosition(ourVehicle, competitors) {
  if (competitors.length === 0) {
    return {
      competitorCount: 0,
      message: "No comparable vehicles found on AutoTrader or CarGurus"
    };
  }
  
  // Filter to competitors with valid prices
  const withPrices = competitors.filter(c => c.price && c.price > 0);
  
  if (withPrices.length === 0) {
    return {
      competitorCount: competitors.length,
      message: "Competitors found but no valid price data available"
    };
  }
  
  // Count by source
  const autotraderCount = withPrices.filter(c => c.source === 'AutoTrader').length;
  const cargurusCount = withPrices.filter(c => c.source === 'CarGurus').length;
  
  // Calculate price stats
  const prices = withPrices.map(c => c.price);
  const avgPrice = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  
  // Our position
  const ourPrice = ourVehicle.price;
  const priceDiff = ourPrice - avgPrice;
  const priceDiffPercent = Math.round((priceDiff / avgPrice) * 100);
  
  // Mileage comparison
  const withMileage = competitors.filter(c => c.mileage && c.mileage > 0);
  let mileageAnalysis = null;
  if (withMileage.length > 0 && ourVehicle.mileage) {
    const avgMileage = Math.round(withMileage.reduce((a, c) => a + c.mileage, 0) / withMileage.length);
    const mileageDiff = ourVehicle.mileage - avgMileage;
    mileageAnalysis = {
      ourMileage: ourVehicle.mileage,
      marketAverage: avgMileage,
      difference: mileageDiff,
      assessment: mileageDiff < 0 ? 'Lower than average (good)' : mileageDiff > 0 ? 'Higher than average' : 'Average'
    };
  }
  
  // Determine competitive position
  let position;
  if (priceDiffPercent < -10) {
    position = 'Well below market - very competitive / possibly underpriced';
  } else if (priceDiffPercent < -3) {
    position = 'Below market - competitive pricing';
  } else if (priceDiffPercent <= 3) {
    position = 'At market rate';
  } else if (priceDiffPercent <= 10) {
    position = 'Above market - may need justification (spec, condition, mileage)';
  } else {
    position = 'Well above market - review pricing';
  }
  
  // Find CarGurus deal ratings if available
  const cargurusDeals = withPrices.filter(c => c.source === 'CarGurus' && c.dealRating);
  let dealRatingSummary = null;
  if (cargurusDeals.length > 0) {
    const greatDeals = cargurusDeals.filter(c => c.dealRating?.toLowerCase().includes('great')).length;
    const goodDeals = cargurusDeals.filter(c => c.dealRating?.toLowerCase().includes('good')).length;
    const fairDeals = cargurusDeals.filter(c => c.dealRating?.toLowerCase().includes('fair')).length;
    const overpriced = cargurusDeals.filter(c => c.dealRating?.toLowerCase().includes('overpriced')).length;
    
    dealRatingSummary = {
      greatDeals,
      goodDeals,
      fairDeals,
      overpriced,
      note: `CarGurus rates ${greatDeals} as Great Deal, ${goodDeals} as Good Deal`
    };
  }
  
  return {
    competitorCount: withPrices.length,
    sourceBreakdown: {
      autotrader: autotraderCount,
      cargurus: cargurusCount
    },
    priceAnalysis: {
      ourPrice,
      marketAverage: avgPrice,
      marketMin: minPrice,
      marketMax: maxPrice,
      differenceFromAverage: priceDiff,
      differencePercent: priceDiffPercent,
      position
    },
    mileageAnalysis,
    dealRatingSummary,
    cheapestCompetitor: withPrices.reduce((min, c) => c.price < min.price ? c : min, withPrices[0]),
    recommendation: generateRecommendation(priceDiffPercent, mileageAnalysis)
  };
}

/**
 * Generate pricing recommendation
 */
function generateRecommendation(priceDiffPercent, mileageAnalysis) {
  const lowerMileage = mileageAnalysis && mileageAnalysis.difference < 0;
  
  if (priceDiffPercent < -10) {
    return "Your price is significantly below market. Consider if you're leaving money on the table, especially if your vehicle has lower mileage or better spec.";
  } else if (priceDiffPercent < -3) {
    return "Good competitive position. Your price should attract buyers looking for value.";
  } else if (priceDiffPercent <= 3) {
    return "You're priced in line with the market. Focus on presentation and quick response to enquiries to stand out.";
  } else if (priceDiffPercent <= 10) {
    if (lowerMileage) {
      return "Priced above average but your lower mileage may justify this. Ensure listings highlight the mileage advantage.";
    }
    return "Your price is above market average. Consider if spec/condition justifies premium, or if price adjustment needed.";
  } else {
    return "Significantly above market. Unless there's a clear differentiator (rare spec, exceptional condition), consider price review.";
  }
}

/**
 * Deep compare vehicle - searches BOTH portals, ranks competitors by similarity, fetches detail pages
 */
async function deepCompareVehicle(params) {
  const { stockId, radius = 25, maxCompetitors = 3 } = params;
  const competitorLimit = Math.min(maxCompetitors, 5); // Cap at 5
  
  // 1. Get our vehicle
  const vehicle = db.getVehicle(stockId);
  
  if (!vehicle) {
    return {
      success: false,
      error: `Vehicle with stock ID ${stockId} not found in inventory`
    };
  }
  
  console.log(`🔬 Deep comparing ${vehicle.manufacturer} ${vehicle.model} (Stock: ${stockId}) on AutoTrader + CarGurus`);
  
  // 2. Get dealership postcode
  const dealerships = db.getDealerships();
  const dealership = dealerships.find(d => d.id === vehicle.dealership_id) || dealerships[0];
  const postcode = dealership?.postcode || 'CV3 2UB';
  
  // 3. Build search params (broader search to get more candidates to rank)
  const searchParams = {
    postcode,
    radius,
    make: vehicle.manufacturer,
    model: vehicle.model
  };
  
  // Wider price range for initial search
  if (vehicle.price) {
    searchParams.minPrice = Math.max(0, Math.round(vehicle.price * 0.7));
    searchParams.maxPrice = Math.round(vehicle.price * 1.3);
  }
  
  // Wider year range
  if (vehicle.year_of_manufacture) {
    searchParams.minYear = vehicle.year_of_manufacture - 3;
    searchParams.maxYear = vehicle.year_of_manufacture + 3;
  }
  
  console.log('🔍 Initial search params:', searchParams);
  
  // 4. Search BOTH AutoTrader and CarGurus in parallel
  const [autotraderResult, cargurusResult] = await Promise.all([
    competitor.searchAutoTrader(searchParams, (progress) => {
      console.log(`  AutoTrader → ${progress}`);
    }),
    competitor.searchCarGurus(searchParams, (progress) => {
      console.log(`  CarGurus → ${progress}`);
    })
  ]);
  
  // Combine results with source tags
  const autotraderVehicles = autotraderResult.success ? (autotraderResult.vehicles || []) : [];
  const cargurusVehicles = cargurusResult.success ? (cargurusResult.vehicles || []) : [];
  
  autotraderVehicles.forEach(v => v.source = 'AutoTrader');
  cargurusVehicles.forEach(v => v.source = 'CarGurus');
  
  const allVehicles = [...autotraderVehicles, ...cargurusVehicles];
  
  if (allVehicles.length === 0) {
    return {
      success: false,
      error: 'No competitors found on either AutoTrader or CarGurus',
      yourVehicle: formatVehicleForComparison(vehicle),
      sources: {
        autotrader: { success: autotraderResult.success, searchUrl: autotraderResult.searchUrl },
        cargurus: { success: cargurusResult.success, searchUrl: cargurusResult.searchUrl }
      }
    };
  }
  
  // 5. Rank ALL competitors by similarity
  const rankedCompetitors = rankCompetitorsBySimilarity(vehicle, allVehicles);
  
  console.log(`📊 Ranked ${rankedCompetitors.length} competitors from both portals, fetching top ${competitorLimit}`);
  
  // 6. Fetch detail pages for top competitors (from whichever source they came from)
  const topCompetitors = rankedCompetitors.slice(0, competitorLimit);
  const detailedCompetitors = [];
  const screenshots = [];
  
  // Add the search results screenshots
  if (autotraderResult.screenshot) {
    screenshots.push({
      type: 'search',
      source: 'AutoTrader',
      path: autotraderResult.screenshot,
      label: 'AutoTrader Search Results'
    });
  }
  if (cargurusResult.screenshot) {
    screenshots.push({
      type: 'search',
      source: 'CarGurus',
      path: cargurusResult.screenshot,
      label: 'CarGurus Search Results'
    });
  }
  
  for (let i = 0; i < topCompetitors.length; i++) {
    const comp = topCompetitors[i];
    if (!comp.link) continue;
    
    const source = comp.source || (comp.link.includes('cargurus') ? 'CarGurus' : 'AutoTrader');
    console.log(`  → Fetching details for competitor ${i + 1}/${topCompetitors.length} from ${source}: ${comp.title}`);
    
    try {
      // Use the appropriate fetcher based on the URL/source
      let details;
      if (source === 'CarGurus' || comp.link.includes('cargurus')) {
        details = await competitor.getCarGurusListing(comp.link, (progress) => {
          console.log(`    ${progress}`);
        });
      } else {
        details = await competitor.getAutoTraderListing(comp.link, (progress) => {
          console.log(`    ${progress}`);
        });
      }
      
      if (details.success) {
        // Add screenshot from this listing
        if (details.screenshot) {
          screenshots.push({
            type: 'listing',
            source: source,
            path: details.screenshot,
            label: `${source} - ${comp.title?.substring(0, 30) || 'Listing'}`
          });
        }
        
        detailedCompetitors.push({
          ...comp,
          source: source,
          details: {
            colour: details.colour || details.details?.colour,
            owners: details.owners || details.details?.owners,
            serviceHistory: details.serviceHistory || details.details?.serviceHistory,
            warranty: details.warranty || details.details?.warranty,
            hasManufacturerWarranty: details.hasManufacturerWarranty || details.details?.hasManufacturerWarranty,
            regPlate: details.regPlate || details.details?.regPlate,
            fuelType: details.fuelType || details.details?.fuelType,
            transmission: details.transmission || details.details?.transmission,
            bodyType: details.bodyType || details.details?.bodyType,
            features: details.features || details.details?.features,
            priceIndicator: details.priceIndicator || details.details?.priceIndicator,
            dealRating: details.dealRating || details.details?.dealRating, // CarGurus specific
            instantMarketValue: details.instantMarketValue || details.details?.instantMarketValue, // CarGurus specific
            image: details.image || details.details?.image,
            dealer: details.dealer || details.details?.dealerName,
            location: details.location || details.details?.dealerLocation,
            distance: details.distance || details.details?.distance
          },
          listingUrl: comp.link
        });
      } else {
        // Still include basic info even if detail fetch failed
        detailedCompetitors.push({
          ...comp,
          source: source,
          details: null,
          detailError: details.error,
          listingUrl: comp.link
        });
      }
    } catch (e) {
      console.log(`    Error fetching details: ${e.message}`);
      detailedCompetitors.push({
        ...comp,
        source: comp.source || 'Unknown',
        details: null,
        detailError: e.message,
        listingUrl: comp.link
      });
    }
  }
  
  // 7. Build comparison analysis
  const comparison = buildDetailedComparison(vehicle, detailedCompetitors);
  
  return {
    success: true,
    yourVehicle: formatVehicleForComparison(vehicle),
    sources: {
      autotrader: {
        success: autotraderResult.success,
        totalFound: autotraderResult.totalFound || 0,
        vehiclesReturned: autotraderVehicles.length,
        searchUrl: autotraderResult.searchUrl
      },
      cargurus: {
        success: cargurusResult.success,
        totalFound: cargurusResult.totalFound || 0,
        vehiclesReturned: cargurusVehicles.length,
        searchUrl: cargurusResult.searchUrl
      }
    },
    competitorsSearched: allVehicles.length,
    competitorsRanked: rankedCompetitors.length,
    topCompetitors: detailedCompetitors,
    comparison,
    screenshots,
    budget: autotraderResult.budget || cargurusResult.budget
  };
}

/**
 * Rank competitors by how similar they are to our vehicle
 */
function rankCompetitorsBySimilarity(ourVehicle, competitors) {
  const ourVariant = (ourVehicle.derivative || '').toLowerCase();
  const ourYear = ourVehicle.year_of_manufacture;
  const ourMileage = ourVehicle.mileage;
  const ourPrice = ourVehicle.price;
  const ourColour = (ourVehicle.colour || '').toLowerCase();
  
  return competitors
    .map(comp => {
      let score = 0;
      const reasons = [];
      
      // Variant/trim match (most important)
      const compTitle = (comp.title || '').toLowerCase();
      if (ourVariant) {
        // Check for key variant words
        const variantWords = ourVariant.split(/[\s-]+/).filter(w => w.length > 2);
        const matchedWords = variantWords.filter(w => compTitle.includes(w));
        const variantScore = (matchedWords.length / variantWords.length) * 40;
        score += variantScore;
        if (variantScore > 20) reasons.push('Similar spec');
      }
      
      // Year match
      if (ourYear && comp.year) {
        const yearDiff = Math.abs(ourYear - comp.year);
        if (yearDiff === 0) {
          score += 25;
          reasons.push('Same year');
        } else if (yearDiff === 1) {
          score += 15;
        } else if (yearDiff === 2) {
          score += 5;
        }
      }
      
      // Mileage similarity
      if (ourMileage && comp.mileage) {
        const mileageDiff = Math.abs(ourMileage - comp.mileage);
        const mileagePercent = mileageDiff / ourMileage;
        if (mileagePercent < 0.1) {
          score += 20;
          reasons.push('Similar mileage');
        } else if (mileagePercent < 0.2) {
          score += 15;
        } else if (mileagePercent < 0.3) {
          score += 10;
        } else if (mileagePercent < 0.5) {
          score += 5;
        }
      }
      
      // Price proximity (useful for like-for-like comparison)
      if (ourPrice && comp.price) {
        const priceDiff = Math.abs(ourPrice - comp.price);
        const pricePercent = priceDiff / ourPrice;
        if (pricePercent < 0.1) {
          score += 10;
          reasons.push('Similar price');
        } else if (pricePercent < 0.2) {
          score += 5;
        }
      }
      
      // Colour match (bonus)
      if (ourColour && comp.title) {
        if (compTitle.toLowerCase().includes(ourColour)) {
          score += 5;
          reasons.push('Same colour');
        }
      }
      
      return {
        ...comp,
        similarityScore: score,
        similarityReasons: reasons
      };
    })
    .sort((a, b) => b.similarityScore - a.similarityScore);
}

/**
 * Build detailed comparison analysis
 */
function buildDetailedComparison(ourVehicle, competitors) {
  if (competitors.length === 0) {
    return { message: 'No detailed competitor data available' };
  }
  
  const validCompetitors = competitors.filter(c => c.price);
  if (validCompetitors.length === 0) {
    return { message: 'No valid price data from competitors' };
  }
  
  const ourPrice = ourVehicle.price;
  const competitorPrices = validCompetitors.map(c => c.price);
  const avgCompetitorPrice = Math.round(competitorPrices.reduce((a, b) => a + b, 0) / competitorPrices.length);
  
  // Build per-competitor analysis
  const competitorAnalysis = validCompetitors.map(comp => {
    const priceDiff = ourPrice - comp.price;
    const priceDiffPercent = Math.round((priceDiff / comp.price) * 100);
    
    const analysis = {
      title: comp.title,
      price: comp.price,
      mileage: comp.mileage,
      year: comp.year,
      priceVsYours: priceDiff > 0 ? `£${priceDiff.toLocaleString()} cheaper` : priceDiff < 0 ? `£${Math.abs(priceDiff).toLocaleString()} dearer` : 'Same price',
      priceDiffPercent,
      autotraderUrl: comp.autotraderUrl,
      similarityScore: comp.similarityScore,
      similarityReasons: comp.similarityReasons,
      keyDifferences: [],
      specs: {},
      features: []
    };
    
    // Identify key differences that might explain price
    if (comp.details) {
      const d = comp.details;
      
      // Trim/spec level - this is crucial
      if (d.trim) {
        analysis.specs.trim = d.trim;
        analysis.keyDifferences.push(`Trim: ${d.trim}`);
      }
      
      // Engine variant
      if (d.engineVariant) {
        analysis.specs.engine = d.engineVariant;
      }
      
      // Mileage difference
      if (ourVehicle.mileage && comp.mileage) {
        const mileageDiff = comp.mileage - ourVehicle.mileage;
        if (Math.abs(mileageDiff) > 5000) {
          analysis.keyDifferences.push(
            mileageDiff > 0 
              ? `Higher mileage (+${mileageDiff.toLocaleString()} miles)` 
              : `Lower mileage (${mileageDiff.toLocaleString()} miles)`
          );
        }
        analysis.specs.mileage = comp.mileage;
      }
      
      // Year difference  
      if (ourVehicle.year_of_manufacture && comp.year) {
        const yearDiff = comp.year - ourVehicle.year_of_manufacture;
        if (yearDiff !== 0) {
          analysis.keyDifferences.push(yearDiff > 0 ? `Newer (${comp.year})` : `Older (${comp.year})`);
        }
        analysis.specs.year = comp.year;
      }
      
      // Reg plate
      if (d.regPlate) {
        analysis.specs.regPlate = d.regPlate;
      }
      
      // Colour - note if different
      if (d.colour) {
        analysis.specs.colour = d.colour;
        if (ourVehicle.colour && d.colour.toLowerCase() !== ourVehicle.colour.toLowerCase()) {
          analysis.keyDifferences.push(`Colour: ${d.colour}`);
        }
      }
      
      // Owners
      if (d.owners) {
        analysis.specs.owners = d.owners;
        if (d.owners === 1) {
          analysis.keyDifferences.push('1 owner');
        } else if (d.owners > 1) {
          analysis.keyDifferences.push(`${d.owners} owners`);
        }
      }
      
      // Service history
      if (d.serviceHistory) {
        analysis.specs.serviceHistory = d.serviceHistory;
        analysis.keyDifferences.push(`${d.serviceHistory} service history`);
      }
      
      // Warranty - important differentiator
      if (d.warranty) {
        analysis.specs.warranty = d.warranty;
        analysis.keyDifferences.push(`Warranty: ${d.warranty}`);
      } else if (d.hasManufacturerWarranty) {
        analysis.specs.warranty = 'Manufacturer warranty';
        analysis.keyDifferences.push('Has manufacturer warranty');
      }
      
      // Interior
      if (d.interior) {
        analysis.specs.interior = d.interior;
        analysis.keyDifferences.push(`Interior: ${d.interior}`);
      }
      
      // Wheel size
      if (d.wheelSize) {
        analysis.specs.wheelSize = `${d.wheelSize}"`;
      }
      
      // BHP
      if (d.bhp) {
        analysis.specs.bhp = d.bhp;
      }
      
      // Transmission
      if (d.transmission) {
        analysis.specs.transmission = d.transmission;
      }
      
      // EV specific
      if (d.batterySize) {
        analysis.specs.batterySize = d.batterySize;
      }
      if (d.evRange) {
        analysis.specs.evRange = d.evRange;
      }
      
      // Price indicator from AutoTrader
      if (d.priceIndicator) {
        analysis.keyDifferences.push(`AutoTrader says: "${d.priceIndicator}"`);
        analysis.specs.priceIndicator = d.priceIndicator;
      }
      
      // Features - include notable ones
      if (d.features && d.features.length > 0) {
        analysis.features = d.features;
        // Highlight key features that affect value
        const valuableFeatures = d.features.filter(f => 
          f.includes('Pack') || f.includes('Leather') || f.includes('Nav') ||
          f.includes('Panoramic') || f.includes('Premium Sound') ||
          f.includes('Head-Up') || f.includes('360')
        );
        if (valuableFeatures.length > 0) {
          analysis.keyDifferences.push(`Key features: ${valuableFeatures.join(', ')}`);
        }
      }
      
      // Image
      if (d.image) {
        analysis.image = d.image;
      }
      
      // Location
      if (d.distance) {
        analysis.distance = d.distance;
      }
      if (d.dealer) {
        analysis.dealer = d.dealer;
      }
      if (d.location) {
        analysis.location = d.location;
      }
    }
    
    return analysis;
  });
  
  // Overall summary
  const cheaperCount = validCompetitors.filter(c => c.price < ourPrice).length;
  const dearerCount = validCompetitors.filter(c => c.price > ourPrice).length;
  
  let positionSummary;
  if (cheaperCount === 0) {
    positionSummary = 'You have the cheapest comparable vehicle';
  } else if (dearerCount === 0) {
    positionSummary = 'You have the most expensive comparable vehicle';
  } else {
    positionSummary = `${cheaperCount} cheaper, ${dearerCount} dearer than yours`;
  }
  
  return {
    yourPrice: ourPrice,
    averageCompetitorPrice: avgCompetitorPrice,
    priceDiffFromAverage: ourPrice - avgCompetitorPrice,
    priceDiffPercent: Math.round(((ourPrice - avgCompetitorPrice) / avgCompetitorPrice) * 100),
    positionSummary,
    competitors: competitorAnalysis
  };
}

/**
 * Process a chat message and return Claude's response
 */
async function chat(userMessage, conversationHistory = []) {
  // Debug info to track - capture EVERYTHING
  const debugInfo = {
    timestamp: new Date().toISOString(),
    userMessage: userMessage,
    apiCalls: [],  // Will contain full request/response for each API call
    totalInputTokens: 0,
    totalOutputTokens: 0,
    estimatedCost: 0
  };

  // Build messages array
  const messages = [
    ...conversationHistory,
    { role: 'user', content: userMessage }
  ];

  try {
    // Prepare first request
    const firstRequest = {
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      system: systemPrompt,
      tools: tools,
      messages: messages
    };

    // Initial call to Claude
    let response = await client.messages.create(firstRequest);

    // Track first API call with full request/response
    debugInfo.apiCalls.push({
      callNumber: 1,
      type: 'initial',
      request: {
        model: firstRequest.model,
        max_tokens: firstRequest.max_tokens,
        system: firstRequest.system,
        tools: firstRequest.tools,  // Full tool definitions
        messages: firstRequest.messages
      },
      response: {
        id: response.id,
        stop_reason: response.stop_reason,
        usage: response.usage,
        content: response.content
      }
    });
    debugInfo.totalInputTokens += response.usage.input_tokens;
    debugInfo.totalOutputTokens += response.usage.output_tokens;

    let callNumber = 1;

    // Handle tool use in a loop (Claude might need multiple tools)
    while (response.stop_reason === 'tool_use') {
      callNumber++;
      const toolUseBlocks = response.content.filter(block => block.type === 'tool_use');
      const toolResults = [];

      const toolExecutions = [];

      for (const toolUse of toolUseBlocks) {
        console.log(`🔧 Tool call: ${toolUse.name}`, JSON.stringify(toolUse.input));
        
        // Check if this is an async tool
        let result = executeTool(toolUse.name, toolUse.input);
        
        // If it's an async tool, execute it asynchronously
        if (result === 'ASYNC_TOOL') {
          console.log(`⏳ Executing async tool: ${toolUse.name}...`);
          result = await executeAsyncTool(toolUse.name, toolUse.input);
        }
        
        console.log(`📊 Tool result: ${JSON.stringify(result).substring(0, 200)}...`);
        
        // Capture any screenshots from the result
        debugInfo.screenshots = debugInfo.screenshots || [];
        
        // Handle single screenshot
        if (result && result.screenshot) {
          debugInfo.screenshots.push({
            tool: toolUse.name,
            path: result.screenshot,
            label: result.screenshot.includes('listing') ? 'Listing Detail' : 'Search Results',
            timestamp: new Date().toISOString()
          });
        }
        
        // Handle array of screenshots (from deep compare)
        if (result && result.screenshots && Array.isArray(result.screenshots)) {
          result.screenshots.forEach(s => {
            debugInfo.screenshots.push({
              tool: toolUse.name,
              path: s.path,
              label: s.label || s.type || 'Screenshot',
              timestamp: new Date().toISOString()
            });
          });
        }
        
        toolExecutions.push({
          tool_use_id: toolUse.id,
          name: toolUse.name,
          input: toolUse.input,
          output: result
        });

        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolUse.id,
          content: JSON.stringify(result)
        });
      }

      // Continue the conversation with tool results
      messages.push({ role: 'assistant', content: response.content });
      messages.push({ role: 'user', content: toolResults });

      // Prepare next request
      const nextRequest = {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: systemPrompt,
        tools: tools,
        messages: messages
      };

      response = await client.messages.create(nextRequest);

      // Track follow-up API call
      debugInfo.apiCalls.push({
        callNumber: callNumber,
        type: 'tool_response',
        toolExecutions: toolExecutions,
        request: {
          model: nextRequest.model,
          messages_count: nextRequest.messages.length,
          last_message: nextRequest.messages[nextRequest.messages.length - 1]
        },
        response: {
          id: response.id,
          stop_reason: response.stop_reason,
          usage: response.usage,
          content: response.content
        }
      });
      debugInfo.totalInputTokens += response.usage.input_tokens;
      debugInfo.totalOutputTokens += response.usage.output_tokens;
    }

    // Calculate estimated cost in GBP
    debugInfo.estimatedCost = (
      (debugInfo.totalInputTokens / 1000000) * PRICING.input +
      (debugInfo.totalOutputTokens / 1000000) * PRICING.output
    );
    console.log(`💰 AI Cost: £${debugInfo.estimatedCost.toFixed(4)} | Sonnet | Chat query (${callNumber} API call${callNumber > 1 ? 's' : ''}) | ${debugInfo.totalInputTokens.toLocaleString()} in / ${debugInfo.totalOutputTokens.toLocaleString()} out tokens`);

    // Deduct from demo budget
    const budgetCheck = budget.checkBudget(debugInfo.estimatedCost);
    if (budgetCheck.canAfford) {
      budget.deductBudget(
        debugInfo.estimatedCost,
        `Claude query (${debugInfo.totalInputTokens} in / ${debugInfo.totalOutputTokens} out tokens)`,
        'claude'
      );
    }
    debugInfo.budget = budget.checkBudget();

    // Extract the text response
    const textContent = response.content.find(block => block.type === 'text');
    const assistantMessage = textContent ? textContent.text : 'I apologize, but I was unable to generate a response.';

    // Return the response and updated conversation history
    return {
      message: assistantMessage,
      conversationHistory: [
        ...messages,
        { role: 'assistant', content: response.content }
      ],
      debug: debugInfo
    };

  } catch (error) {
    console.error('Claude API error:', error);
    debugInfo.error = error.message;
    throw new Error(`Failed to process message: ${error.message}`);
  }
}

export { chat };