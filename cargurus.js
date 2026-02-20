/**
 * CarGurus Scraping Module
 * 
 * Searches CarGurus UK for vehicles and extracts listing data.
 * Includes deal ratings (Great Deal, Good Deal, Fair Deal, etc.)
 * Uses Puppeteer for browser automation to handle dynamic content.
 */

import puppeteer from 'puppeteer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'public', 'screenshots');

// Ensure screenshots directory exists
if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

/**
 * Build CarGurus UK search URL from parameters
 * CarGurus uses a different URL structure than AutoTrader
 */
function buildSearchUrl(params) {
  // CarGurus UK search URL structure
  // Example: https://www.cargurus.co.uk/Cars/inventorylisting/viewDetailsFilterViewInventoryListing.action?zip=CV3&distance=25&make=BMW&model=3%20SERIES
  
  const baseUrl = 'https://www.cargurus.co.uk/Cars/inventorylisting/viewDetailsFilterViewInventoryListing.action';
  const queryParams = new URLSearchParams();
  
  // Location - CarGurus uses 'zip' for postcode and 'distance' for radius
  if (params.postcode) {
    // Remove spaces from postcode
    queryParams.set('zip', params.postcode.replace(/\s+/g, ''));
  }
  if (params.radius) {
    queryParams.set('distance', params.radius);
  }
  
  // Vehicle filters
  if (params.make) {
    queryParams.set('make', params.make);
  }
  if (params.model) {
    queryParams.set('model', params.model);
  }
  if (params.minPrice) {
    queryParams.set('minPrice', params.minPrice);
  }
  if (params.maxPrice) {
    queryParams.set('maxPrice', params.maxPrice);
  }
  if (params.minYear) {
    queryParams.set('minYear', params.minYear);
  }
  if (params.maxYear) {
    queryParams.set('maxYear', params.maxYear);
  }
  if (params.maxMileage) {
    queryParams.set('maxMileage', params.maxMileage);
  }
  if (params.minMileage) {
    queryParams.set('minMileage', params.minMileage);
  }
  
  // Fuel type mapping
  if (params.fuelType) {
    const fuelMap = {
      'petrol': 'Petrol',
      'diesel': 'Diesel',
      'electric': 'Electric',
      'hybrid': 'Hybrid'
    };
    const mappedFuel = fuelMap[params.fuelType.toLowerCase()] || params.fuelType;
    queryParams.set('fuelType', mappedFuel);
  }
  
  // Transmission mapping
  if (params.transmission) {
    const transMap = {
      'automatic': 'Automatic',
      'manual': 'Manual'
    };
    const mappedTrans = transMap[params.transmission.toLowerCase()] || params.transmission;
    queryParams.set('transmission', mappedTrans);
  }
  
  // Default to used cars
  queryParams.set('newUsed', '2'); // 1=new, 2=used, 3=certified
  queryParams.set('sortType', 'DEAL_SCORE'); // Sort by deal rating
  
  return `${baseUrl}?${queryParams.toString()}`;
}

/**
 * Search CarGurus and return results
 */
async function searchCarGurus(params, onProgress = null) {
  const searchUrl = buildSearchUrl(params);
  const timestamp = Date.now();
  const screenshotFilename = `cargurus-search-${timestamp}.png`;
  const screenshotPath = path.join(SCREENSHOTS_DIR, screenshotFilename);
  
  console.log('🔍 CarGurus search URL:', searchUrl);
  
  if (onProgress) onProgress('Launching browser...');
  
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1920,1080'
      ]
    });
    
    const page = await browser.newPage();
    
    // Set a realistic user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // Set viewport
    await page.setViewport({ width: 1920, height: 1080 });
    
    if (onProgress) onProgress('Loading CarGurus search results...');
    
    // Navigate to search URL
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    
    // Wait for results to load
    await page.waitForSelector('[data-cg-ft="srp-listing-blade"]', { timeout: 10000 })
      .catch(() => console.log('No listings found or selector changed - trying alternative'));
    
    // Try alternative selector if first one fails
    await page.waitForSelector('.cg-dealFinder-result-wrap, article', { timeout: 5000 })
      .catch(() => console.log('Alternative selector also not found'));
    
    // Handle cookie consent if present
    try {
      const cookieButton = await page.$('#onetrust-accept-btn-handler');
      if (cookieButton) {
        await cookieButton.click();
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (e) {
      // Cookie banner not present or already accepted
    }
    
    // Wait a moment for page to settle
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    if (onProgress) onProgress('Taking screenshot...');
    
    // Take screenshot
    await page.screenshot({ 
      path: screenshotPath,
      fullPage: false
    });
    
    if (onProgress) onProgress('Extracting vehicle data...');
    
    // Extract listing data
    const listings = await page.evaluate(() => {
      const results = [];
      
      // Try multiple possible selectors for listing cards
      const listingSelectors = [
        '[data-cg-ft="srp-listing-blade"]',
        '.cg-dealFinder-result-wrap',
        'article[data-testid="srp-tile-flyout"]',
        '.ShYWs', // Class-based selector
        'a[href*="/Cars/inventorylisting/vdp"]' // Link-based selector
      ];
      
      let listingElements = [];
      for (const selector of listingSelectors) {
        listingElements = document.querySelectorAll(selector);
        if (listingElements.length > 0) {
          console.log(`Found ${listingElements.length} listings with selector: ${selector}`);
          break;
        }
      }
      
      // If we still have no listings, try to find any card-like elements
      if (listingElements.length === 0) {
        listingElements = document.querySelectorAll('[class*="listing"], [class*="result"], [class*="card"]');
      }
      
      listingElements.forEach((listing, index) => {
        if (index >= 20) return; // Limit to first 20
        
        try {
          // Title - try multiple selectors
          const titleEl = listing.querySelector('h4 a, h3 a, [data-cg-ft="srp-listing-blade-title"] a, a[href*="/Cars/inventorylisting/vdp"]');
          const title = titleEl?.textContent?.trim() || '';
          const link = titleEl?.href || '';
          
          // Price
          const priceEl = listing.querySelector('[data-cg-ft="srp-listing-blade-price"], .cg-dealFinder-result-stats strong, [class*="price"]');
          const priceText = priceEl?.textContent?.trim() || '';
          const price = parseInt(priceText.replace(/[£,\s]/g, '')) || null;
          
          // Deal rating - CarGurus specific feature
          const dealEl = listing.querySelector('[data-cg-ft="srp-listing-blade-deal-rating"], .cg-dealFinder-deal-rating, [class*="deal"]');
          const dealRating = dealEl?.textContent?.trim() || '';
          
          // Price difference (above/below market)
          const priceDiffEl = listing.querySelector('[data-cg-ft="srp-listing-blade-deal-badge"], .cg-dealFinder-deal-badge, [class*="badge"]');
          const priceDiff = priceDiffEl?.textContent?.trim() || '';
          
          // Key specs
          const specsEl = listing.querySelectorAll('[data-cg-ft="srp-listing-blade-specs"] li, .cg-dealFinder-result-stats span, [class*="spec"]');
          const specs = Array.from(specsEl).map(s => s.textContent?.trim()).filter(Boolean);
          
          // Extract mileage
          const mileageText = specs.find(s => s.includes('miles') || s.includes('mi'));
          const mileage = mileageText ? parseInt(mileageText.replace(/[,\smiles]/gi, '')) : null;
          
          // Extract year
          const yearText = specs.find(s => /^20\d{2}$/.test(s.trim()));
          const year = yearText ? parseInt(yearText) : null;
          
          // Fuel type
          const fuelSpec = specs.find(s => /petrol|diesel|electric|hybrid/i.test(s));
          const fuelType = fuelSpec || null;
          
          // Transmission
          const transSpec = specs.find(s => /manual|automatic/i.test(s));
          const transmission = transSpec || null;
          
          // Dealer name
          const dealerEl = listing.querySelector('[data-cg-ft="srp-listing-blade-dealer-name"], .cg-dealFinder-result-seller, [class*="dealer"], [class*="seller"]');
          const dealer = dealerEl?.textContent?.trim() || '';
          
          // Distance
          const distanceEl = listing.querySelector('[data-cg-ft="srp-listing-blade-distance"], [class*="distance"], [class*="location"]');
          const distance = distanceEl?.textContent?.trim() || '';
          
          // Image
          const imgEl = listing.querySelector('img[src*="cargurus"], img[data-cg-ft], img');
          const image = imgEl?.src || '';
          
          if (title || price) {
            results.push({
              title,
              price,
              priceText,
              dealRating,       // CarGurus specific - Great Deal, Good Deal, Fair Deal, etc.
              priceDiff,        // CarGurus specific - £X below/above market
              mileage,
              year,
              fuelType,
              transmission,
              dealer,
              distance,
              link,
              image,
              specs,
              source: 'CarGurus'
            });
          }
        } catch (e) {
          console.error('Error extracting CarGurus listing:', e);
        }
      });
      
      return results;
    });
    
    // Get total results count
    const totalCount = await page.evaluate(() => {
      const countEl = document.querySelector('[data-cg-ft="srp-result-count"], .cg-dealFinder-result-count, [class*="result-count"]');
      const text = countEl?.textContent || '';
      const match = text.match(/(\d[\d,]*)/);
      return match ? parseInt(match[1].replace(',', '')) : 0;
    });
    
    // Get page HTML for Claude to analyze if needed
    const pageHtml = await page.evaluate(() => {
      const resultsSection = document.querySelector('#cargurus-listing-search, .cg-dealFinder-results, main');
      return resultsSection?.innerHTML?.substring(0, 50000) || '';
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
      timestamp: new Date().toISOString(),
      rawHtml: pageHtml.substring(0, 20000)
    };
    
  } catch (error) {
    console.error('CarGurus search error:', error);
    
    if (browser) {
      await browser.close();
    }
    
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
 * Get details from a specific CarGurus listing page
 */
async function getListingDetails(url, onProgress = null) {
  const timestamp = Date.now();
  const screenshotFilename = `cargurus-listing-${timestamp}.png`;
  const screenshotPath = path.join(SCREENSHOTS_DIR, screenshotFilename);
  
  if (onProgress) onProgress('Loading CarGurus listing page...');
  
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--window-size=1920,1080'
      ]
    });
    
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1920, height: 1080 });
    
    await page.goto(url, { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    
    // Handle cookie consent
    try {
      const cookieButton = await page.$('#onetrust-accept-btn-handler');
      if (cookieButton) {
        await cookieButton.click();
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (e) {}
    
    if (onProgress) onProgress('Taking screenshot...');
    
    // Take full page screenshot
    await page.screenshot({ 
      path: screenshotPath,
      fullPage: true
    });
    
    if (onProgress) onProgress('Extracting vehicle details...');
    
    // Extract detailed information
    const details = await page.evaluate(() => {
      const data = {};
      
      // Title
      const titleEl = document.querySelector('h1, [data-cg-ft="vdp-listing-title"]');
      data.title = titleEl?.textContent?.trim() || '';
      
      // Price
      const priceEl = document.querySelector('[data-cg-ft="vdp-price"], .cg-listingDetail-price, [class*="price"]');
      data.price = priceEl?.textContent?.trim() || '';
      
      // Deal rating
      const dealEl = document.querySelector('[data-cg-ft="vdp-deal-rating"], .cg-listingDetail-deal, [class*="deal-rating"]');
      data.dealRating = dealEl?.textContent?.trim() || '';
      
      // IMV (Instant Market Value)
      const imvEl = document.querySelector('[data-cg-ft="vdp-imv"], .cg-listingDetail-imv, [class*="market-value"]');
      data.instantMarketValue = imvEl?.textContent?.trim() || '';
      
      // Key specs
      const specsList = document.querySelectorAll('[data-cg-ft="vdp-specs"] li, .cg-listingDetail-specs li, [class*="spec-item"]');
      data.keySpecs = Array.from(specsList).map(s => s.textContent?.trim()).filter(Boolean);
      
      // Full specs table
      const specRows = document.querySelectorAll('[data-cg-ft="vdp-specs-table"] tr, .cg-listingDetail-specs-table tr');
      data.fullSpecs = {};
      specRows.forEach(row => {
        const cells = row.querySelectorAll('td, th');
        if (cells.length >= 2) {
          const key = cells[0]?.textContent?.trim();
          const value = cells[1]?.textContent?.trim();
          if (key && value) {
            data.fullSpecs[key] = value;
          }
        }
      });
      
      // Description
      const descEl = document.querySelector('[data-cg-ft="vdp-description"], .cg-listingDetail-description, [class*="description"]');
      data.description = descEl?.textContent?.trim().substring(0, 2000) || '';
      
      // Dealer info
      const dealerNameEl = document.querySelector('[data-cg-ft="vdp-dealer-name"], .cg-listingDetail-dealer, [class*="dealer-name"]');
      data.dealerName = dealerNameEl?.textContent?.trim() || '';
      
      const dealerLocationEl = document.querySelector('[data-cg-ft="vdp-dealer-location"], [class*="dealer-location"]');
      data.dealerLocation = dealerLocationEl?.textContent?.trim() || '';
      
      // Dealer rating
      const dealerRatingEl = document.querySelector('[data-cg-ft="vdp-dealer-rating"], [class*="dealer-rating"]');
      data.dealerRating = dealerRatingEl?.textContent?.trim() || '';
      
      // Images
      const images = Array.from(document.querySelectorAll('[data-cg-ft="vdp-gallery"] img, .cg-listingDetail-gallery img, [class*="gallery"] img'))
        .map(img => img.src)
        .filter(Boolean)
        .slice(0, 10);
      data.images = images;
      
      return data;
    });
    
    // Get page HTML
    const pageHtml = await page.content();
    
    await browser.close();
    
    return {
      success: true,
      source: 'CarGurus',
      url,
      screenshot: `/screenshots/${screenshotFilename}`,
      details,
      rawHtml: pageHtml.substring(0, 30000),
      timestamp: new Date().toISOString()
    };
    
  } catch (error) {
    console.error('CarGurus listing error:', error);
    
    if (browser) {
      await browser.close();
    }
    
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
  buildSearchUrl
};
