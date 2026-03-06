/**
 * CarGurus Scraping Module
 *
 * Searches CarGurus UK for vehicles and extracts listing data.
 * Includes deal ratings (Great Deal, Good Deal, Fair Deal, etc.)
 * Uses Puppeteer for browser automation to handle dynamic content.
 *
 * CarGurus uses entity IDs for makes/models (e.g. Ford=m273, Focus=d3082).
 * We discover these by scraping the homepage dropdowns, then cache them.
 */

import puppeteer from 'puppeteer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'public', 'screenshots');

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

// In-memory cache of entity IDs: { "ford": "m273", "ford|focus": "d3082" }
const entityCache = new Map();

// Standard browser launch args
const BROWSER_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-accelerated-2d-canvas',
  '--disable-gpu',
  '--window-size=1920,1080'
];

/**
 * Launch a Puppeteer browser with standard settings
 */
async function launchBrowser() {
  const browser = await puppeteer.launch({ headless: 'new', args: BROWSER_ARGS });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
  await page.setViewport({ width: 1920, height: 1080 });
  return { browser, page };
}

/**
 * Handle cookie consent popup
 */
async function handleCookies(page) {
  try {
    for (const frame of page.frames()) {
      try {
        const btn = await frame.$('button[title="Accept All"], #onetrust-accept-btn-handler');
        if (btn) {
          await btn.click();
          await new Promise(r => setTimeout(r, 1500));
          return;
        }
      } catch (e) {}
    }
  } catch (e) {}
}

/**
 * Resolve a make + model into a CarGurus entity ID.
 * Visits the homepage, selects the make dropdown to discover IDs, caches them.
 * Returns the model entity ID (e.g. "d3082" for Ford Focus).
 */
async function resolveEntityId(make, model) {
  const makeKey = make.toLowerCase().trim();
  const modelKey = `${makeKey}|${model.toLowerCase().trim()}`;

  // Check cache
  if (entityCache.has(modelKey)) {
    return entityCache.get(modelKey);
  }

  console.log(`   CarGurus: Discovering entity ID for ${make} ${model}...`);

  const { browser, page } = await launchBrowser();

  try {
    await page.goto('https://www.cargurus.co.uk/', {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    await handleCookies(page);
    await new Promise(r => setTimeout(r, 1000));

    // Get all make options and cache them
    const makeOptions = await page.evaluate(() => {
      const sel = document.querySelector('#car-picker-make-select');
      if (!sel) return [];
      return Array.from(sel.options)
        .filter(o => o.value)
        .map(o => ({ value: o.value, text: o.text }));
    });

    // Cache all makes
    for (const opt of makeOptions) {
      entityCache.set(opt.text.toLowerCase().trim(), opt.value);
    }

    // Find our make
    const makeId = entityCache.get(makeKey);
    if (!makeId) {
      console.log(`   CarGurus: Make "${make}" not found. Available: ${makeOptions.map(o => o.text).join(', ')}`);
      await browser.close();
      return null;
    }

    // Select make to populate models
    await page.select('#car-picker-make-select', makeId);
    await new Promise(r => setTimeout(r, 2000));

    // Get model options
    const modelOptions = await page.evaluate(() => {
      const sel = document.querySelector('#car-picker-model-select');
      if (!sel) return [];
      return Array.from(sel.options)
        .filter(o => o.value)
        .map(o => ({ value: o.value, text: o.text }));
    });

    // Cache all models for this make
    for (const opt of modelOptions) {
      entityCache.set(`${makeKey}|${opt.text.toLowerCase().trim()}`, opt.value);
    }

    await browser.close();

    const entityId = entityCache.get(modelKey);
    if (entityId) {
      console.log(`   CarGurus: ${make} ${model} = ${entityId}`);
    } else {
      console.log(`   CarGurus: Model "${model}" not found for ${make}. Available: ${modelOptions.map(o => o.text).join(', ')}`);
    }
    return entityId || null;

  } catch (e) {
    console.error('   CarGurus entity resolution error:', e.message);
    await browser.close();
    return null;
  }
}

/**
 * Build CarGurus UK search URL from parameters
 */
function buildSearchUrl(entityId, params) {
  const baseUrl = 'https://www.cargurus.co.uk/Cars/inventorylisting/viewDetailsFilterViewInventoryListing.action';
  const queryParams = new URLSearchParams();

  // Entity ID (make+model)
  queryParams.set('entitySelectingHelper.selectedEntity', entityId);

  // Location
  if (params.postcode) {
    queryParams.set('zip', params.postcode.replace(/\s+/g, ''));
  }
  if (params.radius) {
    queryParams.set('distance', params.radius);
  }

  // Price range
  if (params.minPrice) queryParams.set('minPrice', params.minPrice);
  if (params.maxPrice) queryParams.set('maxPrice', params.maxPrice);

  // Year range
  if (params.minYear) queryParams.set('minYear', params.minYear);
  if (params.maxYear) queryParams.set('maxYear', params.maxYear);

  // Mileage
  if (params.maxMileage) queryParams.set('maxMileage', params.maxMileage);

  // Default to used cars, sorted by deal score
  queryParams.set('newUsed', '2');
  queryParams.set('sortType', 'DEAL_SCORE');

  return `${baseUrl}?${queryParams.toString()}`;
}

/**
 * Search CarGurus and return results
 */
async function searchCarGurus(params, onProgress = null) {
  const timestamp = Date.now();
  const screenshotFilename = `cargurus-search-${timestamp}.png`;
  const screenshotPath = path.join(SCREENSHOTS_DIR, screenshotFilename);

  // Step 1: Resolve entity ID for make + model
  if (!params.make || !params.model) {
    return {
      success: false,
      source: 'CarGurus',
      error: 'Make and model are required for CarGurus search',
      timestamp: new Date().toISOString()
    };
  }

  if (onProgress) onProgress('Resolving CarGurus entity ID...');

  const entityId = await resolveEntityId(params.make, params.model);
  if (!entityId) {
    return {
      success: false,
      source: 'CarGurus',
      error: `Could not find CarGurus entity for ${params.make} ${params.model}`,
      timestamp: new Date().toISOString()
    };
  }

  const searchUrl = buildSearchUrl(entityId, params);
  console.log('CarGurus search URL:', searchUrl);

  if (onProgress) onProgress('Launching browser...');

  const { browser, page } = await launchBrowser();

  try {
    if (onProgress) onProgress('Loading CarGurus search results...');

    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    await handleCookies(page);

    // Wait for listing cards to appear
    try {
      await page.waitForSelector('[data-cg-ft="srp-listing-blade"]', { timeout: 10000 });
      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      console.log('CarGurus: No listing blades found within timeout');
    }

    if (onProgress) onProgress('Taking screenshot...');

    await page.screenshot({ path: screenshotPath, fullPage: false });

    if (onProgress) onProgress('Extracting vehicle data...');

    // Extract listings from the tile-based layout
    const listings = await page.evaluate((baseSearchUrl) => {
      const results = [];
      const blades = document.querySelectorAll('[data-cg-ft="srp-listing-blade"]');

      blades.forEach((blade, index) => {
        if (index >= 20) return;

        try {
          const allText = blade.innerText || '';
          const lines = allText.split('\n').map(l => l.trim()).filter(Boolean);

          // Title from h4
          const titleEl = blade.querySelector('[data-cg-ft="srp-listing-blade-title"]');
          const title = titleEl?.textContent?.trim() || '';

          // Derivative - typically the line after "Learn more about..."
          let derivative = '';
          const learnMoreIdx = lines.findIndex(l => l.startsWith('Learn more'));
          if (learnMoreIdx >= 0 && learnMoreIdx + 1 < lines.length) {
            const nextLine = lines[learnMoreIdx + 1];
            // Derivative lines contain engine size, trim, door count etc.
            if (nextLine && !nextLine.startsWith('£') && !nextLine.match(/^\d+[\d,]*\s*miles/)) {
              derivative = nextLine;
            }
          }

          // Price
          const priceMatch = allText.match(/£([\d,]+)/);
          const price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, '')) : null;

          // Mileage
          const mileageMatch = allText.match(/([\d,]+)\s*miles(?!\s*away)/i);
          const mileage = mileageMatch ? parseInt(mileageMatch[1].replace(/,/g, '')) : null;

          // Year from title
          const yearMatch = title.match(/^(\d{4})\s/);
          const year = yearMatch ? parseInt(yearMatch[1]) : null;

          // Deal rating
          const dealRatings = ['Great Deal', 'Good Deal', 'Fair Deal', 'High Price', 'Overpriced'];
          let dealRating = '';
          for (const rating of dealRatings) {
            if (allText.includes(rating)) {
              dealRating = rating;
              break;
            }
          }

          // Location and distance
          const distMatch = allText.match(/(\d+)\s*mi\s*away/i);
          const distance = distMatch ? `${distMatch[1]} miles` : '';

          // Location is typically the line before "XX mi away"
          let location = '';
          const distLineIdx = lines.findIndex(l => /\d+\s*mi\s*away/i.test(l));
          if (distLineIdx > 0) {
            const candidate = lines[distLineIdx - 1];
            if (candidate && candidate.length < 50 && !candidate.startsWith('£') && !candidate.match(/^\d/)) {
              location = candidate;
            }
          }

          // Link - find parent anchor with #listing= hash
          let link = '';
          let el = blade;
          while (el && el.tagName !== 'BODY') {
            if (el.tagName === 'A' && el.href && el.href.includes('#listing=')) {
              link = el.href;
              break;
            }
            el = el.parentElement;
          }

          if (title || price) {
            results.push({
              title: derivative ? `${title} ${derivative}` : title,
              price,
              mileage,
              year,
              dealRating,
              location,
              distance,
              link,
              source: 'CarGurus'
            });
          }
        } catch (e) {
          console.error('Error extracting CarGurus listing:', e);
        }
      });

      return results;
    }, searchUrl);

    // Get total results count
    const totalCount = await page.evaluate(() => {
      const text = document.body.innerText;
      const countMatch = text.match(/(\d[\d,]*)\s*results?/i);
      return countMatch ? parseInt(countMatch[1].replace(/,/g, '')) : 0;
    });

    await browser.close();

    return {
      success: true,
      source: 'CarGurus',
      searchUrl,
      screenshot: `/screenshots/${screenshotFilename}`,
      totalFound: totalCount,
      vehiclesReturned: listings.length,
      vehicles: listings,
      searchParams: params,
      timestamp: new Date().toISOString()
    };

  } catch (error) {
    console.error('CarGurus search error:', error);
    if (browser) await browser.close();

    return {
      success: false,
      source: 'CarGurus',
      searchUrl,
      error: error.message,
      searchParams: params,
      timestamp: new Date().toISOString()
    };
  }
}

/**
 * Get details from a specific CarGurus listing page.
 * CarGurus uses SPA - the detail view loads as an overlay on the search page
 * via a #listing=ID hash fragment.
 */
async function getListingDetails(url, onProgress = null) {
  const timestamp = Date.now();
  const screenshotFilename = `cargurus-listing-${timestamp}.png`;
  const screenshotPath = path.join(SCREENSHOTS_DIR, screenshotFilename);

  if (onProgress) onProgress('Loading CarGurus listing page...');

  const { browser, page } = await launchBrowser();

  try {
    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    await handleCookies(page);

    // Wait for detail content to load
    try {
      await page.waitForFunction(() => {
        return document.querySelector('h1') &&
               document.body.innerText.includes('£');
      }, { timeout: 10000 });
      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      console.log('CarGurus detail: Content wait timeout, proceeding');
    }

    if (onProgress) onProgress('Taking screenshot...');
    await page.screenshot({ path: screenshotPath, fullPage: false });

    if (onProgress) onProgress('Extracting vehicle details...');

    const details = await page.evaluate(() => {
      const data = {};
      const allText = document.body.innerText || '';

      // Title from h1
      data.title = document.querySelector('h1')?.textContent?.trim() || '';

      // Price
      const priceMatch = allText.match(/£([\d,]+)/);
      data.price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, '')) : null;

      // Deal rating
      const dealRatings = ['Great Deal', 'Good Deal', 'Fair Deal', 'High Price', 'Overpriced'];
      for (const rating of dealRatings) {
        if (allText.includes(rating)) {
          data.dealRating = rating;
          break;
        }
      }

      // Below/above market
      const marketMatch = allText.match(/£([\d,]+)\s*(below|above)\s*market/i);
      if (marketMatch) {
        data.marketDiff = `£${marketMatch[1]} ${marketMatch[2]} market`;
      }

      // Mileage
      const mileageMatch = allText.match(/Mileage:\s*([\d,]+)/i) || allText.match(/([\d,]+)\s*miles(?!\s*away)/i);
      data.mileage = mileageMatch ? parseInt(mileageMatch[1].replace(/,/g, '')) : null;

      // Year from title
      const yearMatch = data.title.match(/^(\d{4})\s/);
      data.year = yearMatch ? parseInt(yearMatch[1]) : null;

      // Location
      const locMatch = allText.match(/([A-Za-z\s-]+)\s*\(\d+\s*mi\s*away\)/i);
      data.location = locMatch ? locMatch[1].trim() : '';

      // Dealer info - look for dealer rating section or "Sponsored by" text
      const sponsoredMatch = allText.match(/Sponsored by\s+(.+?)(?:\n|$)/i);
      if (sponsoredMatch) data.dealerName = sponsoredMatch[1].trim();

      // Dealer rating
      const ratingMatch = allText.match(/Dealer rating[\s\S]*?\((\d+)\s*reviews?\)/i);
      data.dealerReviews = ratingMatch ? parseInt(ratingMatch[1]) : null;

      // Colour
      const colourPatterns = [
        'White', 'Black', 'Silver', 'Grey', 'Gray', 'Blue', 'Red', 'Green',
        'Orange', 'Yellow', 'Brown', 'Gold', 'Bronze', 'Navy', 'Burgundy'
      ];
      for (const colour of colourPatterns) {
        if (new RegExp(`\\b${colour}\\b`, 'i').test(allText)) {
          data.colour = colour;
          break;
        }
      }

      // Fuel type
      const fuelMatch = allText.match(/\b(Petrol|Diesel|Electric|Hybrid|Plug-in Hybrid|PHEV|MHEV|BEV)\b/i);
      data.fuelType = fuelMatch ? fuelMatch[1] : null;

      // Transmission
      const transMatch = allText.match(/\b(Manual|Automatic|Auto|CVT|Semi-Auto|DCT|DSG|Powershift)\b/i);
      data.transmission = transMatch ? transMatch[1] : null;

      // Engine size
      const engineMatch = allText.match(/(\d\.\d)\s*(?:L|litre)/i) || allText.match(/(\d{3,4})\s*cc/i);
      data.engineSize = engineMatch ? engineMatch[1] : null;

      // Body type
      const bodyMatch = allText.match(/\b(Hatchback|Saloon|Estate|SUV|Coupe|Convertible|MPV)\b/i);
      data.bodyType = bodyMatch ? bodyMatch[1] : null;

      // Doors
      const doorsMatch = allText.match(/(\d)\s*door/i) || allText.match(/(\d)d(?:\s|$)/i);
      data.doors = doorsMatch ? parseInt(doorsMatch[1]) : null;

      // BHP
      const bhpMatch = allText.match(/(\d{2,3})\s*(?:BHP|bhp|PS|hp|ps)\b/i);
      data.bhp = bhpMatch ? parseInt(bhpMatch[1]) : null;

      // Owners
      const ownersMatch = allText.match(/(\d+)\s*(?:owner|keeper)/i);
      data.owners = ownersMatch ? parseInt(ownersMatch[1]) : null;

      // Service history
      if (allText.match(/full\s*service\s*history/i) || allText.includes('FSH')) {
        data.serviceHistory = 'Full';
      } else if (allText.match(/part(?:ial)?\s*service\s*history/i)) {
        data.serviceHistory = 'Partial';
      }

      // Features - extract from any feature/spec sections
      const features = [];
      const featurePatterns = [
        'Sat Nav', 'Navigation', 'Apple CarPlay', 'Android Auto', 'Bluetooth',
        'Parking Sensors', 'Reverse Camera', '360 Camera', 'Heated Seats',
        'Leather', 'Cruise Control', 'Adaptive Cruise', 'Climate Control',
        'DAB Radio', 'Alloy Wheels', 'LED', 'Xenon', 'Panoramic Roof',
        'Sunroof', 'Keyless', 'Privacy Glass', 'Blind Spot', 'Lane Assist',
        'Head-Up Display', 'Wireless Charging', 'Electric Seats', 'Sport Seats'
      ];
      for (const feat of featurePatterns) {
        if (new RegExp(feat, 'i').test(allText)) {
          features.push(feat);
        }
      }
      data.features = features;

      return data;
    });

    await browser.close();

    return {
      success: true,
      source: 'CarGurus',
      url,
      screenshot: `/screenshots/${screenshotFilename}`,
      ...details,
      timestamp: new Date().toISOString()
    };

  } catch (error) {
    console.error('CarGurus listing error:', error);
    if (browser) await browser.close();

    return {
      success: false,
      source: 'CarGurus',
      url,
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

export {
  searchCarGurus,
  getListingDetails,
  buildSearchUrl,
  resolveEntityId
};
