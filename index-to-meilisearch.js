/**
 * Index vehicles from SQLite into Meilisearch
 */

import { MeiliSearch } from 'meilisearch';
import * as db from './database.js';

const MEILISEARCH_HOST = 'http://localhost:7700';
const MEILISEARCH_KEY = null;  // No auth for local dev

// Feature detection patterns
const featurePatterns = {
  hasLeather: /leather/i,
  hasHeatedSeats: /heated seat/i,
  hasSatNav: /sat\s?nav|navigation|gps/i,
  hasAirCon: /air con|climate control/i,
  hasSunroof: /sunroof|panoramic/i,
  hasParkingSensors: /parking sensor/i,
  hasRearCamera: /rear camera|reversing camera|360 camera/i,
  hasCruiseControl: /cruise control/i,
  hasAppleCarPlay: /apple carplay|carplay/i,
  hasBluetooth: /bluetooth/i,
  hasAlloys: /alloy/i,
  hasKeylessEntry: /keyless/i,
  hasLaneAssist: /lane assist|lane keep/i,
};

function getPriceRange(price) {
  if (!price || price <= 0) return 'Not Set';
  if (price < 10000) return 'Under £10k';
  if (price < 15000) return '£10k-£15k';
  if (price < 20000) return '£15k-£20k';
  if (price < 25000) return '£20k-£25k';
  if (price < 30000) return '£25k-£30k';
  if (price < 40000) return '£30k-£40k';
  return 'Over £40k';
}

function getMileageRange(mileage) {
  if (!mileage || mileage <= 0) return 'Not Set';
  if (mileage < 10000) return 'Under 10k';
  if (mileage < 30000) return '10k-30k';
  if (mileage < 50000) return '30k-50k';
  if (mileage < 80000) return '50k-80k';
  return 'Over 80k';
}

function extractFeatures(vehicle) {
  const text = [
    vehicle.description || '',
    vehicle.attention_grabber || '',
    vehicle.derivative || ''
  ].join(' ');

  const features = {};
  for (const [key, pattern] of Object.entries(featurePatterns)) {
    features[key] = pattern.test(text);
  }
  return features;
}

function getImageUrl(vehicle) {
  if (!vehicle.images) return null;
  try {
    const images = typeof vehicle.images === 'string' ? JSON.parse(vehicle.images) : vehicle.images;
    if (Array.isArray(images) && images.length > 0) {
      let url = typeof images[0] === 'string' ? images[0] : images[0].url;
      if (url) {
        return url.replace(
          'https://blueskyuat.blob.core.windows.net/cogstock-images/',
          'https://bluesky.cdn.imgeng.in/cogstock-images/'
        );
      }
    }
  } catch (e) {}
  return null;
}

function transformVehicle(v) {
  return {
    id: v.stock_id,
    stockId: v.stock_id,
    manufacturer: v.manufacturer || '',
    model: v.model || '',
    variant: v.derivative || '',
    colour: v.colour || '',
    price: v.price || 0,
    priceRange: getPriceRange(v.price),
    mileage: v.mileage || 0,
    mileageRange: getMileageRange(v.mileage),
    year: v.year_of_manufacture || 0,
    fuelType: v.fuel_type || '',
    transmission: v.transmission || '',
    bodyType: v.body_type || '',
    lifecycleState: v.lifecycle_state || '',
    description: v.description || '',
    attentionGrabber: v.attention_grabber || '',
    imageUrl: getImageUrl(v),
    imageCount: v.image_count || 0,
    daysInStock: v.days_in_stock || 0,
    cognitionUrl: v.cognition_url || null,
    ...extractFeatures(v)
  };
}

async function main() {
  console.log('🔍 Meilisearch Vehicle Indexer\n');

  // Load database
  console.log('📂 Loading database...');
  await db.initDatabase();
  const vehicles = db.searchVehicles({ limit: 100000 });
  console.log(`   Found ${vehicles.length} vehicles\n`);

  // Connect to Meilisearch
  console.log('🔌 Connecting to Meilisearch...');
  const client = new MeiliSearch({
    host: MEILISEARCH_HOST,
    apiKey: MEILISEARCH_KEY
  });

  const health = await client.health();
  console.log(`   Status: ${health.status}\n`);

  // Delete old index
  try {
    await client.deleteIndex('vehicles');
    console.log('🗑️  Deleted old index');
  } catch (e) {}

  // Create index with primary key
  console.log('📦 Creating index...');
  await client.createIndex('vehicles', { primaryKey: 'id' });
  const index = client.index('vehicles');

  // Configure settings
  console.log('⚙️  Configuring settings...');
  await index.updateSettings({
    searchableAttributes: ['manufacturer', 'model', 'variant', 'colour', 'description', 'attentionGrabber'],
    filterableAttributes: [
      'manufacturer', 'model', 'colour', 'fuelType', 'transmission', 'bodyType',
      'priceRange', 'mileageRange', 'lifecycleState', 'year',
      'hasLeather', 'hasHeatedSeats', 'hasSatNav', 'hasParkingSensors',
      'hasRearCamera', 'hasSunroof', 'hasCruiseControl', 'hasAppleCarPlay',
      'hasBluetooth', 'hasAlloys', 'hasKeylessEntry', 'hasLaneAssist', 'hasAirCon'
    ],
    sortableAttributes: ['price', 'mileage', 'year', 'daysInStock'],
    typoTolerance: { enabled: true }
  });

  // Transform vehicles
  console.log('🔄 Transforming vehicles...');
  const documents = vehicles.map(transformVehicle);

  // Index in batches
  console.log('📤 Indexing...');
  const batchSize = 500;
  for (let i = 0; i < documents.length; i += batchSize) {
    const batch = documents.slice(i, i + batchSize);
    await index.addDocuments(batch);
    console.log(`   ${Math.min(i + batchSize, documents.length)} / ${documents.length}`);
  }

  // Wait for indexing
  console.log('⏳ Waiting for indexing...');
  await new Promise(r => setTimeout(r, 5000));

  // Verify
  const stats = await index.getStats();
  console.log(`\n✅ Done! ${stats.numberOfDocuments} documents indexed`);

  // Test search
  const test = await index.search('ford');
  console.log(`🧪 Test "ford": ${test.estimatedTotalHits} results`);

  process.exit(0);
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});