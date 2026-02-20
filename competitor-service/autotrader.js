/**
 * AutoTrader Scraping Module
 * 
 * Searches AutoTrader for vehicles and extracts listing data.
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

// Cleanup old screenshots (older than 1 hour)
function cleanupOldScreenshots() {
  try {
    const files = fs.readdirSync(SCREENSHOTS_DIR);
    const oneHourAgo = Date.now() - (60 * 60 * 1000);
    
    files.forEach(file => {
      const filePath = path.join(SCREENSHOTS_DIR, file);
      const stats = fs.statSync(filePath);
      if (stats.mtimeMs < oneHourAgo) {
        fs.unlinkSync(filePath);
        console.log(`🗑️ Deleted old screenshot: ${file}`);
      }
    });
  } catch (e) {
    console.error('Screenshot cleanup error:', e.message);
  }
}

// Run cleanup on module load and every 30 minutes
cleanupOldScreenshots();
setInterval(cleanupOldScreenshots, 30 * 60 * 1000);

/**
 * Build AutoTrader search URL from parameters
 */
function buildSearchUrl(params) {
  const baseUrl = 'https://www.autotrader.co.uk/car-search';
  const queryParams = new URLSearchParams();
  
  // Location
  if (params.postcode) {
    queryParams.set('postcode', params.postcode);
  }
  if (params.radius) {
    queryParams.set('radius', params.radius);
  }
  
  // Vehicle filters
  if (params.make) {
    queryParams.set('make', params.make.toUpperCase());
  }
  if (params.model) {
    queryParams.set('model', params.model.toUpperCase());
  }
  if (params.minPrice) {
    queryParams.set('price-from', params.minPrice);
  }
  if (params.maxPrice) {
    queryParams.set('price-to', params.maxPrice);
  }
  if (params.minYear) {
    queryParams.set('year-from', params.minYear);
  }
  if (params.maxYear) {
    queryParams.set('year-to', params.maxYear);
  }
  if (params.minMileage) {
    queryParams.set('minimum-mileage', params.minMileage);
  }
  if (params.maxMileage) {
    queryParams.set('maximum-mileage', params.maxMileage);
  }
  if (params.fuelType) {
    queryParams.set('fuel-type', params.fuelType.toUpperCase());
  }
  if (params.transmission) {
    queryParams.set('transmission', params.transmission.toUpperCase());
  }
  
  // Default to used cars
  queryParams.set('include-delivery-option', 'on');
  queryParams.set('advertising-location', 'at_cars');
  queryParams.set('page', '1');
  
  return `${baseUrl}?${queryParams.toString()}`;
}

/**
 * Search AutoTrader and return results
 */
async function searchAutoTrader(params, onProgress = null) {
  const searchUrl = buildSearchUrl(params);
  const timestamp = Date.now();
  const screenshotFilename = `autotrader-search-${timestamp}.png`;
  const screenshotPath = path.join(SCREENSHOTS_DIR, screenshotFilename);
  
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
    
    if (onProgress) onProgress('Loading AutoTrader search results...');
    
    // Navigate to search URL
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle0',
      timeout: 30000 
    });
    
    // Handle cookie consent - might be in an iframe
    if (onProgress) onProgress('Handling cookie consent...');
    try {
      // First try: look for iframe containing the consent popup
      const frames = page.frames();
      console.log(`Found ${frames.length} frames on page`);
      
      let clicked = false;
      
      // Check each frame for the Accept All button
      for (const frame of frames) {
        try {
          const button = await frame.$('button[title="Accept All"]');
          if (button) {
            console.log('✅ Found Accept All button in frame');
            await button.click();
            clicked = true;
            break;
          }
        } catch (e) {
          // Frame might be detached, continue
        }
      }
      
      // If not found in frames, try main page
      if (!clicked) {
        const mainButton = await page.$('button[title="Accept All"]');
        if (mainButton) {
          console.log('✅ Found Accept All button in main page');
          await mainButton.click();
          clicked = true;
        }
      }
      
      if (clicked) {
        console.log('✅ Clicked cookie Accept All button');
        // Wait a moment for popup to close
        await new Promise(r => setTimeout(r, 1000));
      } else {
        console.log('⚠️ Cookie popup not found');
      }
        
    } catch (e) {
      console.log('Cookie handling error:', e.message);
    }
    
    // NOW wait for React to hydrate and load actual vehicle data
    // The page initially shows skeleton loaders, we need to wait for real listings
    if (onProgress) onProgress('Waiting for vehicle listings to load...');
    
    try {
      // Wait for actual car links to appear (not skeletons)
      await page.waitForFunction(() => {
        const carLinks = document.querySelectorAll('a[href*="/car-details/"]');
        return carLinks.length > 0;
      }, { timeout: 20000 });
      
      // Wait a bit more for all content to fully render
      await new Promise(r => setTimeout(r, 3000));
      
      const linkCount = await page.evaluate(() => 
        document.querySelectorAll('a[href*="/car-details/"]').length
      );
      console.log(`✅ Found ${linkCount} vehicle links`);
    } catch (e) {
      console.log('⚠️ Timeout waiting for listings:', e.message);
    }
    
    if (onProgress) onProgress('Taking screenshot...');
    
    // Take screenshot
    await page.screenshot({ 
      path: screenshotPath,
      fullPage: true // Full page screenshot
    });
    
    if (onProgress) onProgress('Extracting vehicle data...');
    
    // Extract listing data - updated for React SPA
    const listings = await page.evaluate(() => {
      const results = [];
      
      // Find all car-details links first
      const carLinks = document.querySelectorAll('a[href*="/car-details/"]');
      console.log(`Found ${carLinks.length} car links`);
      
      // Get unique parent containers for each link
      const processedLinks = new Set();
      
      carLinks.forEach((linkEl, index) => {
        if (index >= 20) return; // Limit
        if (processedLinks.has(linkEl.href)) return; // Skip duplicates
        processedLinks.add(linkEl.href);
        
        try {
          // Find the parent card - go up until we find a substantial container
          let card = linkEl.closest('li') || linkEl.closest('article') || linkEl.closest('section');
          if (!card) {
            // Try going up manually
            let parent = linkEl.parentElement;
            while (parent && parent.tagName !== 'BODY') {
              if (parent.offsetHeight > 200) { // Substantial container
                card = parent;
                break;
              }
              parent = parent.parentElement;
            }
          }
          
          if (!card) card = linkEl; // Fallback to the link itself
          
          const link = linkEl.href;
          const allText = card.innerText || '';
          
          // Title - from the link or nearby heading
          let title = '';
          const headings = card.querySelectorAll('h2, h3, h4');
          for (const h of headings) {
            if (h.textContent.length > 5) {
              title = h.textContent.trim();
              break;
            }
          }
          if (!title) title = linkEl.textContent?.trim()?.split('\n')[0] || '';
          
          // Price - find £ amount
          const priceMatch = allText.match(/£([\d,]+)/);
          const priceText = priceMatch ? `£${priceMatch[1]}` : '';
          const price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, '')) : null;
          
          // Mileage
          const mileageMatch = allText.match(/([\d,]+)\s*miles/i);
          const mileage = mileageMatch ? parseInt(mileageMatch[1].replace(/,/g, '')) : null;
          
          // Year - look for 20XX pattern, often followed by (XX reg)
          const yearMatch = allText.match(/\b(20\d{2})\s*\(/);
          const year = yearMatch ? parseInt(yearMatch[1]) : null;
          
          // Reg plate
          const regMatch = allText.match(/\((\d{2})\s*reg\)/i);
          const regPlate = regMatch ? `${regMatch[1]} reg` : '';
          
          // Colour - check title and text
          let colour = '';
          const colourPatterns = [
            'Phantom Black', 'Pearl White', 'Midnight Black', 'Polar White', 'Glacier White',
            'Denim Blue', 'Atlas White', 'Abyss Black', 'Galactic Grey', 'Surfy Blue',
            'White', 'Black', 'Silver', 'Grey', 'Blue', 'Red', 'Green', 
            'Orange', 'Yellow', 'Brown', 'Gold', 'Bronze', 'Navy', 'Burgundy'
          ];
          const combinedText = (title + ' ' + allText).toLowerCase();
          for (const c of colourPatterns) {
            if (combinedText.includes(c.toLowerCase())) {
              colour = c;
              break;
            }
          }
          
          // Fuel type
          const fuelMatch = allText.match(/\b(Petrol|Diesel|Electric|Hybrid|Plug-in Hybrid|PHEV|Mild Hybrid)\b/i);
          const fuelType = fuelMatch ? fuelMatch[1] : '';

          // Transmission
          const transMatch = allText.match(/\b(Manual|Automatic|Auto|CVT|Semi-Auto)\b/i);
          const transmission = transMatch ? transMatch[1] : '';

          // Location/Distance - from search result cards
          // Note: dealer name is NOT available in search results, only in detail pages
          const locationMatch = allText.match(/([A-Za-z\s]+)\s*\((\d+)\s*miles?\)/i);
          const location = locationMatch ? locationMatch[1].trim() : '';
          const distance = locationMatch ? `${locationMatch[2]} miles` : '';

          // Image
          const imgEl = card.querySelector('img[src*="cdn"], img[src*="atcdn"]');
          const image = imgEl?.src || '';

          if (title || price) {
            results.push({
              title,
              price,
              priceText,
              mileage,
              year,
              regPlate,
              colour,
              fuelType,
              transmission,
              location,
              distance,
              link,
              image
            });
          }
        } catch (e) {
          console.log('Error extracting listing:', e);
        }
      });
      
      return results;
    });
    
    // Get total results count
    const totalCount = await page.evaluate(() => {
      // Look for the results count text
      const allText = document.body.innerText;
      const countMatch = allText.match(/(\d[\d,]*)\s*results?/i);
      return countMatch ? parseInt(countMatch[1].replace(/,/g, '')) : 0;
    });
    
    // Get page HTML for Claude to analyze if needed
    const pageHtml = await page.evaluate(() => {
      // Get just the main content area
      const main = document.querySelector('main') || document.body;
      return main?.innerHTML?.substring(0, 50000) || ''; // Limit size
    });
    
    await browser.close();
    
    return {
      success: true,
      source: 'AutoTrader',
      searchUrl,
      screenshot: `/screenshots/${screenshotFilename}`,
      totalFound: totalCount,
      vehiclesReturned: listings.length,
      vehicles: listings,
      searchParams: params,
      timestamp: new Date().toISOString(),
      // Include truncated HTML for Claude to analyze if extraction missed something
      rawHtml: pageHtml.substring(0, 20000)
    };
    
  } catch (error) {
    console.error('AutoTrader search error:', error);
    
    if (browser) {
      await browser.close();
    }
    
    return {
      success: false,
      source: 'AutoTrader',
      searchUrl,
      error: error.message,
      searchParams: params,
      timestamp: new Date().toISOString()
    };
  }
}

/**
 * Get details from a specific AutoTrader listing page
 * Extracts the key comparison data: spec, colour, warranty, owners, service history
 */
async function getListingDetails(url, onProgress = null) {
  const timestamp = Date.now();
  const screenshotFilename = `autotrader-listing-${timestamp}.png`;
  const screenshotPath = path.join(SCREENSHOTS_DIR, screenshotFilename);
  
  if (onProgress) onProgress('Loading listing page...');
  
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
      waitUntil: 'networkidle0',
      timeout: 30000 
    });
    
    // Handle cookie consent - check frames
    if (onProgress) onProgress('Handling cookies...');
    try {
      const frames = page.frames();
      for (const frame of frames) {
        try {
          const button = await frame.$('button[title="Accept All"]');
          if (button) {
            await button.click();
            await new Promise(r => setTimeout(r, 1000));
            break;
          }
        } catch (e) {}
      }
    } catch (e) {}
    
    // Wait for content to load
    if (onProgress) onProgress('Waiting for content...');
    try {
      await page.waitForFunction(() => {
        return document.querySelector('h1') && 
               document.body.innerText.includes('£');
      }, { timeout: 10000 });
      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      console.log('Content wait timeout, proceeding anyway');
    }
    
    if (onProgress) onProgress('Taking screenshot...');
    
    // Take screenshot (just viewport, not full page)
    await page.screenshot({ 
      path: screenshotPath,
      fullPage: true // Full page screenshot
    });
    
    if (onProgress) onProgress('Extracting vehicle details...');
    
    // Extract detailed information
    const details = await page.evaluate(() => {
      const data = {};
      const allText = document.body.innerText || '';
      
      // Title - h1 has make+model, derivative is in the next sibling element
      const titleEl = document.querySelector('h1');
      const makeModel = titleEl?.textContent?.trim() || '';
      // The derivative/variant text (e.g. "1.0 DIG-T N-Connecta Euro 6 (s/s) 5dr")
      // is typically in the next sibling or a nearby element after h1
      let derivative = '';
      if (titleEl) {
        let next = titleEl.nextElementSibling;
        // Walk siblings looking for a short text that looks like a derivative
        for (let attempts = 0; attempts < 3 && next; attempts++) {
          const txt = next.textContent?.trim() || '';
          // Derivative lines typically contain engine size, trim name, or "dr" for doors
          if (txt.length > 3 && txt.length < 120 && !txt.startsWith('£') && !txt.match(/^\d+\s*miles/)) {
            derivative = txt;
            break;
          }
          next = next.nextElementSibling;
        }
      }
      data.title = derivative ? `${makeModel} ${derivative}` : makeModel;
      
      // Extract trim/variant from title (e.g., "1.0 T-GDi Premium SE Connect")
      const titleLower = data.title.toLowerCase();
      const trimPatterns = [
        // Hyundai trims
        'n line', 'n-line', 'premium', 'premium se', 'se connect', 'se', 'ultimate', 
        // Kia trims
        'gt-line', 'gt line', 'edition',
        // Generic trims
        's line', 's-line', 'm sport', 'amg line', 'r line', 'r-line',
        'sport', 'luxury', 'elegance', 'tekna', 'acenta', 'visia',
        'active', 'style', 'titanium', 'zetec', 'st-line', 'st line',
        'fr', 'xcellence', 'se l', 'sel', 'se nav', 'match', 'life',
        'design', 'motion', 'r design', 'inscription', 'momentum'
      ];
      for (const trim of trimPatterns) {
        if (titleLower.includes(trim)) {
          data.trim = trim.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
          break;
        }
      }
      
      // Engine variant from title (e.g., "1.0 T-GDi", "1.6 CRDi", "64kWh")
      const engineMatch = data.title.match(/(\d+\.?\d*\s*(?:T-GDi|GDi|CRDi|TDI|TSI|TFSI|HDi|BlueHDi|dCi|CDTi|TDCi|kWh|MPI|MPi|Turbo|T))/i);
      data.engineVariant = engineMatch ? engineMatch[1] : null;
      
      // Price
      const priceMatch = allText.match(/£([\d,]+)/);
      data.price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, '')) : null;
      data.priceText = priceMatch ? `£${priceMatch[1]}` : '';
      
      // Price indicator (Great price, Fair price, etc.)
      const priceIndicators = ['Great price', 'Good price', 'Fair price', 'Price dropped', 'Low price', 'Higher price', 'Low mileage'];
      for (const indicator of priceIndicators) {
        if (allText.includes(indicator)) {
          data.priceIndicator = indicator;
          break;
        }
      }
      
      // Registration / Year - look for patterns like "2021 (71 reg)" or "71 reg"
      const regMatch = allText.match(/(\d{4})\s*\((\d{2})\s*reg\)/i) || 
                       allText.match(/\((\d{2})\s*reg\)/i);
      if (regMatch) {
        data.year = regMatch[1]?.length === 4 ? parseInt(regMatch[1]) : null;
        data.regPlate = regMatch[regMatch.length - 1] + ' reg';
      }
      
      // Mileage
      const mileageMatch = allText.match(/([\d,]+)\s*miles/i);
      data.mileage = mileageMatch ? parseInt(mileageMatch[1].replace(/,/g, '')) : null;
      
      // Colour - expanded list
      const colourPatterns = [
        'Phantom Black', 'Pearl White', 'Midnight Black', 'Polar White', 'Glacier White',
        'White', 'Black', 'Silver', 'Grey', 'Gray', 'Blue', 'Red', 'Green', 
        'Orange', 'Yellow', 'Brown', 'Beige', 'Gold', 'Purple', 'Bronze',
        'Navy', 'Burgundy', 'Maroon', 'Cream', 'Champagne', 'Graphite',
        'Metallic', 'Pearl', 'Pearlescent'
      ];
      for (const colour of colourPatterns) {
        const colourRegex = new RegExp(`\\b${colour}\\b`, 'i');
        if (colourRegex.test(allText)) {
          data.colour = colour;
          break;
        }
      }
      
      // Fuel type
      const fuelMatch = allText.match(/\b(Petrol|Diesel|Electric|Hybrid|Plug-in Hybrid|PHEV|Mild Hybrid|MHEV|BEV)\b/i);
      data.fuelType = fuelMatch ? fuelMatch[1] : null;
      
      // Transmission - more specific
      const transMatch = allText.match(/\b(Manual|Automatic|Auto|CVT|Semi-Auto|Semi-Automatic|DCT|DSG|PDK|Tiptronic|Steptronic|6-speed|7-speed|8-speed)\b/i);
      data.transmission = transMatch ? transMatch[1] : null;
      
      // Engine size and power
      const engineSizeMatch = allText.match(/(\d\.\d)\s*(?:L|litre)/i) || allText.match(/(\d{3,4})\s*cc/i);
      data.engineSize = engineSizeMatch ? engineSizeMatch[1] : null;
      
      const bhpMatch = allText.match(/(\d{2,3})\s*(?:BHP|bhp|PS|hp)/i);
      data.bhp = bhpMatch ? parseInt(bhpMatch[1]) : null;
      
      // Doors and body
      const doorsMatch = allText.match(/(\d)\s*door/i);
      data.doors = doorsMatch ? parseInt(doorsMatch[1]) : null;
      
      const bodyMatch = allText.match(/\b(Hatchback|Saloon|Estate|SUV|Coupe|Convertible|MPV|Van|Crossover|4x4)\b/i);
      data.bodyType = bodyMatch ? bodyMatch[1] : null;
      
      // Drivetrain
      const driveMatch = allText.match(/\b(4WD|AWD|4x4|Four Wheel Drive|All Wheel Drive|Front Wheel Drive|FWD|Rear Wheel Drive|RWD)\b/i);
      data.drivetrain = driveMatch ? driveMatch[1] : null;
      
      // Owners
      const ownersMatch = allText.match(/(\d+)\s*(?:owner|keeper)/i);
      data.owners = ownersMatch ? parseInt(ownersMatch[1]) : null;
      
      // Service history
      if (allText.match(/full\s*service\s*history/i) || allText.includes('FSH')) {
        data.serviceHistory = 'Full';
      } else if (allText.match(/part(?:ial)?\s*service\s*history/i)) {
        data.serviceHistory = 'Partial';
      } else if (allText.match(/no\s*service\s*history/i)) {
        data.serviceHistory = 'None';
      }
      
      // MOT
      const motMatch = allText.match(/MOT[^\n]*(?:until|to|expires?)[^\n]*(\w+\s+\d{4})/i);
      data.motExpiry = motMatch ? motMatch[1] : null;
      
      // Warranty - more patterns
      const warrantyMatch = allText.match(/warranty[^\n]*(?:until|to|expires?)[^\n]*(\w+\s+\d{4}|\d+\s*(?:months?|years?))/i) ||
                           allText.match(/(\d+)\s*(?:months?|years?)\s*warranty/i) ||
                           allText.match(/manufacturer['\u2019]?s?\s*warranty[^\n]*(\w+\s+\d{4})/i);
      if (warrantyMatch) {
        data.warranty = warrantyMatch[1] || warrantyMatch[0];
      }
      
      // Manufacturer warranty flag
      if (allText.match(/manufacturer['\u2019]?s?\s*warranty/i)) {
        data.hasManufacturerWarranty = true;
      }
      
      // Extended/dealer warranty
      if (allText.match(/(?:extended|dealer)\s*warranty/i)) {
        data.hasExtendedWarranty = true;
      }
      
      // ULEZ/emissions
      if (allText.match(/ULEZ/i)) {
        data.ulezCompliant = allText.match(/ULEZ\s*compliant/i) ? true : 
                            allText.match(/not\s*ULEZ/i) ? false : null;
      }
      
      const euroMatch = allText.match(/Euro\s*(\d)/i);
      data.euroEmissions = euroMatch ? `Euro ${euroMatch[1]}` : null;
      
      // VED / Road tax
      const vedMatch = allText.match(/(?:road\s*tax|VED)[^\n]*£(\d+)/i);
      data.roadTax = vedMatch ? `£${vedMatch[1]}` : null;
      
      // ============================================
      // FEATURES & EQUIPMENT - Comprehensive list
      // ============================================
      const features = [];
      
      // Option packs
      const packPatterns = [
        'Tech Pack', 'Technology Pack', 'Comfort Pack', 'Winter Pack', 'Convenience Pack',
        'Visibility Pack', 'Safety Pack', 'Driver Assist Pack', 'Premium Pack',
        'Style Pack', 'Plus Pack', 'Lux Pack', 'Black Pack', 'Chrome Pack'
      ];
      for (const pack of packPatterns) {
        if (allText.toLowerCase().includes(pack.toLowerCase())) {
          features.push(pack);
        }
      }
      
      // Wheels
      const wheelMatch = allText.match(/(\d{2})["\u201d\u2033]?\s*(?:inch\s*)?alloy/i) ||
                        allText.match(/(\d{2})["\u201d\u2033]\s*wheels/i);
      if (wheelMatch) {
        features.push(`${wheelMatch[1]}" Alloys`);
        data.wheelSize = parseInt(wheelMatch[1]);
      } else if (allText.match(/alloy\s*wheels/i)) {
        features.push('Alloy Wheels');
      }
      if (allText.match(/diamond\s*cut/i)) features.push('Diamond Cut Alloys');
      
      // Interior
      if (allText.match(/full\s*leather/i)) {
        features.push('Full Leather');
        data.interior = 'Full Leather';
      } else if (allText.match(/part\s*leather/i) || allText.match(/half\s*leather/i)) {
        features.push('Part Leather');
        data.interior = 'Part Leather';
      } else if (allText.match(/leather/i)) {
        features.push('Leather');
        data.interior = 'Leather';
      }
      if (allText.match(/alcantara/i)) features.push('Alcantara');
      
      // Seats
      if (allText.match(/heated\s*seats/i) || allText.match(/seat\s*heating/i)) features.push('Heated Seats');
      if (allText.match(/heated\s*front\s*seats/i)) features.push('Heated Front Seats');
      if (allText.match(/heated\s*rear\s*seats/i)) features.push('Heated Rear Seats');
      if (allText.match(/cooled\s*seats/i) || allText.match(/ventilated\s*seats/i)) features.push('Cooled/Ventilated Seats');
      if (allText.match(/electric\s*seats/i) || allText.match(/power\s*seats/i)) features.push('Electric Seats');
      if (allText.match(/memory\s*seats/i)) features.push('Memory Seats');
      if (allText.match(/massage\s*seats/i)) features.push('Massage Seats');
      if (allText.match(/sport\s*seats/i)) features.push('Sport Seats');
      
      // Steering
      if (allText.match(/heated\s*steering/i)) features.push('Heated Steering Wheel');
      if (allText.match(/leather\s*steering/i)) features.push('Leather Steering Wheel');
      if (allText.match(/flat[- ]bottom\s*steering/i)) features.push('Flat-Bottom Steering Wheel');
      
      // Navigation & Entertainment
      if (allText.match(/sat\s*nav/i) || allText.match(/satellite\s*nav/i) || allText.match(/navigation\s*system/i)) {
        features.push('Sat Nav');
      }
      if (allText.match(/apple\s*carplay/i)) features.push('Apple CarPlay');
      if (allText.match(/android\s*auto/i)) features.push('Android Auto');
      if (allText.match(/wireless\s*(?:apple\s*)?carplay/i)) features.push('Wireless CarPlay');
      if (allText.match(/wireless\s*charging/i)) features.push('Wireless Phone Charging');
      if (allText.match(/bluetooth/i)) features.push('Bluetooth');
      if (allText.match(/DAB/i)) features.push('DAB Radio');
      if (allText.match(/premium\s*(?:audio|sound)/i) || allText.match(/harman\s*kardon/i) || 
          allText.match(/bose/i) || allText.match(/meridian/i) || allText.match(/bang\s*&?\s*olufsen/i) ||
          allText.match(/b&o/i) || allText.match(/jbl/i)) {
        features.push('Premium Sound System');
      }
      const screenMatch = allText.match(/(\d+(?:\.\d+)?)["\u201d]?\s*(?:inch\s*)?(?:touchscreen|display|screen)/i);
      if (screenMatch) features.push(`${screenMatch[1]}" Touchscreen`);
      if (allText.match(/head[- ]?up\s*display/i) || allText.match(/HUD/i)) features.push('Head-Up Display');
      if (allText.match(/digital\s*(?:cockpit|cluster|dashboard)/i) || allText.match(/virtual\s*cockpit/i)) {
        features.push('Digital Cockpit');
      }
      
      // Safety & Driver Assist
      if (allText.match(/parking\s*sensors/i)) features.push('Parking Sensors');
      if (allText.match(/front\s*(?:and\s*)?rear\s*parking\s*sensors/i) || allText.match(/front\s*&?\s*rear\s*sensors/i)) {
        features.push('Front & Rear Parking Sensors');
      }
      if (allText.match(/reverse\s*camera/i) || allText.match(/rear\s*(?:view\s*)?camera/i) || 
          allText.match(/backup\s*camera/i)) features.push('Reverse Camera');
      if (allText.match(/360\s*camera/i) || allText.match(/surround\s*view/i)) features.push('360° Camera');
      if (allText.match(/blind\s*spot/i)) features.push('Blind Spot Monitoring');
      if (allText.match(/lane\s*(?:keep|departure|assist)/i)) features.push('Lane Assist');
      if (allText.match(/adaptive\s*cruise/i) || allText.match(/ACC/)) features.push('Adaptive Cruise Control');
      if (allText.match(/cruise\s*control/i) && !allText.match(/adaptive\s*cruise/i)) features.push('Cruise Control');
      if (allText.match(/auto(?:matic)?\s*(?:emergency\s*)?braking/i) || allText.match(/AEB/i)) {
        features.push('Automatic Emergency Braking');
      }
      if (allText.match(/traffic\s*sign\s*recognition/i)) features.push('Traffic Sign Recognition');
      if (allText.match(/driver\s*attention/i) || allText.match(/fatigue\s*detection/i)) {
        features.push('Driver Attention Warning');
      }
      if (allText.match(/park\s*assist/i) || allText.match(/self[- ]parking/i)) features.push('Park Assist');
      if (allText.match(/auto(?:matic)?\s*park/i)) features.push('Automatic Parking');
      
      // Lighting
      if (allText.match(/LED\s*headlights/i) || allText.match(/full\s*LED/i)) features.push('LED Headlights');
      if (allText.match(/xenon/i) || allText.match(/HID/i)) features.push('Xenon Headlights');
      if (allText.match(/matrix\s*LED/i) || allText.match(/adaptive\s*LED/i)) features.push('Matrix LED Headlights');
      if (allText.match(/auto(?:matic)?\s*(?:high\s*beam|lights)/i)) features.push('Automatic Lights');
      if (allText.match(/LED\s*(?:rear|tail)/i)) features.push('LED Rear Lights');
      if (allText.match(/ambient\s*light/i) || allText.match(/interior\s*light/i)) features.push('Ambient Lighting');
      
      // Roof
      if (allText.match(/panoramic\s*(?:sun)?roof/i) || allText.match(/glass\s*roof/i)) features.push('Panoramic Roof');
      if (allText.match(/sunroof/i) && !allText.match(/panoramic/i)) features.push('Sunroof');
      if (allText.match(/roof\s*rails/i)) features.push('Roof Rails');
      
      // Glass & visibility
      if (allText.match(/privacy\s*glass/i) || allText.match(/tinted\s*(?:rear\s*)?(?:windows|glass)/i)) {
        features.push('Privacy Glass');
      }
      if (allText.match(/heated\s*(?:front\s*)?windscreen/i)) features.push('Heated Windscreen');
      if (allText.match(/heated\s*rear\s*(?:window|screen)/i)) features.push('Heated Rear Window');
      if (allText.match(/rain\s*sens/i)) features.push('Rain Sensing Wipers');
      if (allText.match(/auto\s*(?:dim|dimming)\s*mirror/i)) features.push('Auto-Dimming Mirror');
      
      // Climate
      if (allText.match(/dual[- ]zone\s*(?:climate|air\s*con)/i)) features.push('Dual-Zone Climate Control');
      if (allText.match(/climate\s*control/i) && !allText.match(/dual[- ]zone/i)) features.push('Climate Control');
      if (allText.match(/air\s*con/i) && !allText.match(/climate/i)) features.push('Air Conditioning');
      
      // Access & convenience
      if (allText.match(/keyless\s*(?:entry|go|start)/i) || allText.match(/smart\s*key/i)) features.push('Keyless Entry/Start');
      if (allText.match(/push\s*button\s*start/i) && !allText.match(/keyless/i)) features.push('Push Button Start');
      if (allText.match(/power\s*tailgate/i) || allText.match(/electric\s*(?:boot|tailgate)/i)) features.push('Electric Tailgate');
      if (allText.match(/hands[- ]free\s*tailgate/i)) features.push('Hands-Free Tailgate');
      if (allText.match(/remote\s*(?:central\s*)?locking/i)) features.push('Remote Locking');
      if (allText.match(/electric\s*(?:fold(?:ing)?)?mirrors/i)) features.push('Electric Folding Mirrors');
      if (allText.match(/heated\s*mirrors/i)) features.push('Heated Mirrors');
      
      // Towing
      if (allText.match(/tow\s*bar/i) || allText.match(/towing/i)) features.push('Tow Bar');
      
      // EV specific
      if (allText.match(/(\d+)\s*kWh/i)) {
        const kwh = allText.match(/(\d+)\s*kWh/i);
        data.batterySize = kwh ? `${kwh[1]} kWh` : null;
      }
      if (allText.match(/rapid\s*charg/i) || allText.match(/fast\s*charg/i) || allText.match(/DC\s*charg/i)) {
        features.push('Rapid Charging');
      }
      if (allText.match(/home\s*charg/i)) features.push('Home Charger Included');
      const rangeMatch = allText.match(/(\d{2,3})\s*miles?\s*range/i) || allText.match(/range[^\n]*(\d{2,3})\s*miles/i);
      if (rangeMatch) data.evRange = `${rangeMatch[1]} miles`;
      if (allText.match(/heat\s*pump/i)) features.push('Heat Pump');
      
      // Performance
      if (allText.match(/sport\s*mode/i)) features.push('Sport Mode');
      if (allText.match(/drive\s*modes/i) || allText.match(/driving\s*modes/i)) features.push('Drive Modes');
      if (allText.match(/paddle\s*shift/i)) features.push('Paddle Shifters');
      if (allText.match(/launch\s*control/i)) features.push('Launch Control');
      if (allText.match(/limited\s*slip/i)) features.push('Limited Slip Differential');
      if (allText.match(/adaptive\s*suspension/i) || allText.match(/adjustable\s*suspension/i)) {
        features.push('Adaptive Suspension');
      }
      
      data.features = features;
      
      // Main image - just get one good one
      const mainImage = document.querySelector('img[src*="cdn"], img[src*="atcdn"], [data-testid*="gallery"] img, .gallery img');
      data.image = mainImage?.src || '';
      
      // Dealer info - extract from "From {Dealer Name}" text or seller rating link
      data.dealer = '';
      data.location = '';
      data.distance = '';

      // Method 1: "From Big Motoring World Cannock" pattern in page text
      const fromDealerMatch = allText.match(/From\s+(.+?)(?:\n|$)/);
      if (fromDealerMatch) {
        data.dealer = fromDealerMatch[1].trim();
      }

      // Method 2: seller-rating link contains dealer name in URL path
      if (!data.dealer) {
        const sellerLink = document.querySelector('[data-testid="seller-rating"]');
        if (sellerLink) {
          const href = sellerLink.getAttribute('href') || '';
          // URL like /dealers/staffordshire/cannock/big-motoring-world-cannock-10038999
          const dealerSlug = href.match(/\/dealers\/[^/]+\/[^/]+\/([^?#]+)/);
          if (dealerSlug) {
            // Convert "big-motoring-world-cannock-10038999" to "Big Motoring World Cannock"
            data.dealer = dealerSlug[1]
              .replace(/-\d+$/, '')  // strip trailing ID
              .replace(/-/g, ' ')
              .replace(/\b\w/g, c => c.toUpperCase());
          }
        }
      }

      // Method 3: "More seller information" button or seller section
      if (!data.dealer) {
        const sellerSection = document.querySelector('[data-testid="meet-the-seller"]');
        if (sellerSection) {
          const sectionText = sellerSection.textContent || '';
          const sellerNameMatch = sectionText.match(/(?:from|by)\s+(.+?)(?:\n|,|$)/i);
          if (sellerNameMatch) data.dealer = sellerNameMatch[1].trim();
        }
      }

      // Location: town name line + "XX miles away" pattern
      const distanceMatch = allText.match(/(\d+)\s*miles?\s*away/i);
      if (distanceMatch) {
        data.distance = distanceMatch[1] + ' miles';

        // The town name is typically on the line just before "XX miles away"
        const lines = allText.split('\n').map(l => l.trim()).filter(Boolean);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].match(/\d+\s*miles?\s*away/i) && i > 0) {
            // The line before "miles away" is usually the town
            const candidate = lines[i - 1].trim();
            // Sanity check: should be short (town name) and not a heading/price
            if (candidate.length > 1 && candidate.length < 40 && !candidate.startsWith('£') && !candidate.match(/^\d/)) {
              data.location = candidate;
            }
            break;
          }
        }
      }

      // Fallback location: from the seller rating link URL (contains town)
      if (!data.location) {
        const sellerLink = document.querySelector('[data-testid="seller-rating"]');
        if (sellerLink) {
          const href = sellerLink.getAttribute('href') || '';
          const locMatch = href.match(/\/dealers\/[^/]+\/([^/]+)\//);
          if (locMatch) {
            data.location = locMatch[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          }
        }
      }
      
      // Description (truncated)
      const descEl = document.querySelector('[data-testid*="description"], [class*="description"]');
      data.description = descEl?.textContent?.trim().substring(0, 500) || '';
      
      return data;
    });
    
    await browser.close();
    
    return {
      success: true,
      source: 'AutoTrader',
      url,
      screenshot: `/screenshots/${screenshotFilename}`,
      ...details,
      timestamp: new Date().toISOString()
    };
    
  } catch (error) {
    console.error('AutoTrader listing error:', error);
    
    if (browser) {
      await browser.close();
    }
    
    return {
      success: false,
      source: 'AutoTrader',
      url,
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

export {
  searchAutoTrader,
  getListingDetails,
  buildSearchUrl
};