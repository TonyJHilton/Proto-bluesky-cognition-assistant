/**
 * Database Module
 * 
 * Handles SQLite database for local vehicle storage.
 * Uses sql.js (pure JavaScript, no native compilation needed)
 */

import initSqlJs from 'sql.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, 'vehicles.db');

let db = null;

/**
 * Initialize the database
 */
async function initDatabase() {
  const SQL = await initSqlJs();
  
  // Load existing database or create new one
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
    console.log('✅ Loaded existing database');
  } else {
    db = new SQL.Database();
    console.log('✅ Created new database');
  }

  initSchema();
  return db;
}

/**
 * Save database to file
 */
function saveDatabase() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  }
}

/**
 * Initialize the database schema
 */
function initSchema() {
  db.run(`
    -- Dealerships table with comprehensive fields
    CREATE TABLE IF NOT EXISTS dealerships (
      id INTEGER PRIMARY KEY,
      name TEXT,
      friendly_dealer_name TEXT,
      friendly_location TEXT,
      address TEXT,
      postcode TEXT,
      city TEXT,
      phone_number TEXT,
      whatsapp_phone_number TEXT,
      email_addresses TEXT,
      latitude REAL,
      longitude REAL,
      dealer_grouping_name TEXT,
      dealer_grouping_description TEXT,
      region_name TEXT,
      region_description TEXT,
      dealership_description TEXT,
      dealership_video_url TEXT,
      departments TEXT,
      facilities TEXT,
      accessibility TEXT,
      enquiry_types TEXT,
      image1_url TEXT,
      image2_url TEXT,
      image3_url TEXT,
      synced_at TEXT
    )
  `);

  db.run(`
    -- Vehicles table with ALL available fields from API
    CREATE TABLE IF NOT EXISTS vehicles (
      -- Core identifiers
      stock_id TEXT PRIMARY KEY,
      dealership_id INTEGER,
      cosmos_vehicle_id TEXT,
      unique_id TEXT,
      auto_trader_stock_id TEXT,
      vin TEXT,
      cap_code TEXT,
      cap_code_long TEXT,
      
      -- Basic vehicle info
      manufacturer TEXT,
      model TEXT,
      derivative TEXT,
      model_variant_description TEXT,
      generation TEXT,
      body_type TEXT,
      body_category TEXT,
      body_sub_category TEXT,
      vehicle_type TEXT,
      market_segment TEXT,
      sector TEXT,
      style TEXT,
      sub_style TEXT,
      
      -- Pricing
      price REAL,
      was_price REAL,
      alternative_price_1 REAL,
      alternative_price_2 REAL,
      alternative_price_3 REAL,
      alternative_price_4 REAL,
      admin_fee REAL,
      purchase_price REAL,
      trade_price REAL,
      stand_in_value REAL,
      manufacturer_rrp REAL,
      forecourt_price REAL,
      recommended_price REAL,
      price_of_extras REAL,
      poa INTEGER,
      
      -- Stock info
      lifecycle_state TEXT,
      ownership_condition TEXT,
      date_added TEXT,
      days_in_stock INTEGER,
      due_date TEXT,
      reserved_date TEXT,
      
      -- Mileage & usage
      mileage INTEGER,
      delivery_mileage INTEGER,
      previous_usage TEXT,
      previous_owners INTEGER,
      
      -- Registration
      registration TEXT,
      registration_date TEXT,
      reg_plate TEXT,
      year_of_manufacture INTEGER,
      vehicle_age INTEGER,
      
      -- Engine & performance
      engine_size INTEGER,
      engine_size_litres REAL,
      bhp INTEGER,
      engine_power_ps INTEGER,
      engine_torque_nm INTEGER,
      torque INTEGER,
      rpm INTEGER,
      cylinders INTEGER,
      cylinder_arrangement TEXT,
      bore INTEGER,
      stroke INTEGER,
      valves_per_cylinder INTEGER,
      valve_gear TEXT,
      aspiration TEXT,
      fuel_delivery TEXT,
      engine_location TEXT,
      engine_make TEXT,
      engine_number TEXT,
      max_speed_mph INTEGER,
      acceleration_0_to_60 REAL,
      zero_to_100_kmph_seconds REAL,
      
      -- Fuel & emissions
      fuel_type TEXT,
      fuel_capacity_litres REAL,
      mpg REAL,
      wltp_mpg_combined REAL,
      wltp_mpg_low REAL,
      wltp_mpg_medium REAL,
      wltp_mpg_high REAL,
      wltp_mpg_extra_high REAL,
      nedc_mpg_urban REAL,
      nedc_mpg_extra_urban REAL,
      co2 INTEGER,
      wltp_co2 INTEGER,
      emissions_class TEXT,
      rde2_compliant INTEGER,
      ulez_compliant INTEGER,
      start_stop INTEGER,
      
      -- EV / Battery
      battery_capacity REAL,
      battery_capacity_usable REAL,
      battery_range_miles INTEGER,
      battery_state_of_health INTEGER,
      battery_type TEXT,
      battery_chemistry TEXT,
      battery_architecture TEXT,
      battery_manufacturer TEXT,
      battery_ownership TEXT,
      battery_volts INTEGER,
      battery_weight_kg REAL,
      battery_warranty_years INTEGER,
      battery_warranty_mileage INTEGER,
      battery_modules_quantity INTEGER,
      battery_cells_configuration TEXT,
      battery_thermal_management_system TEXT,
      battery_charge_time_slow REAL,
      battery_charge_time_quick REAL,
      battery_charge_time_rapid REAL,
      battery_charge_time_super REAL,
      battery_charge_speed REAL,
      charger_types TEXT,
      wltp_ec_miles_kwh_combined REAL,
      real_electric_range_city_cold INTEGER,
      real_electric_range_city_mild INTEGER,
      real_electric_range_city_warm INTEGER,
      real_electric_range_combined_cold INTEGER,
      real_electric_range_combined_mild INTEGER,
      real_electric_range_combined_warm INTEGER,
      real_electric_range_highway_cold INTEGER,
      real_electric_range_highway_mild INTEGER,
      real_electric_range_highway_warm INTEGER,
      plug_in_vehicle_grant REAL,
      
      -- Transmission & drivetrain
      transmission TEXT,
      forward_gears INTEGER,
      drive_type TEXT,
      drive_axle TEXT,
      
      -- Dimensions & weight
      doors INTEGER,
      seats INTEGER,
      length_mm INTEGER,
      width_mm INTEGER,
      height_mm INTEGER,
      wheelbase_mm INTEGER,
      wheelbase_type TEXT,
      kerb_weight INTEGER,
      gross_weight INTEGER,
      gross_combined_weight_kg INTEGER,
      gross_train_weight_kg INTEGER,
      payload_weight INTEGER,
      payload_length_mm INTEGER,
      payload_width_mm INTEGER,
      payload_height_mm INTEGER,
      load_volume REAL,
      luggage_capacity_min INTEGER,
      luggage_capacity_max INTEGER,
      towing_capacity INTEGER,
      
      -- Appearance
      colour TEXT,
      colour_group TEXT,
      interior_colour TEXT,
      interior_trim TEXT,
      paint_type TEXT,
      
      -- Condition
      body_condition TEXT,
      interior_condition TEXT,
      tyre_condition TEXT,
      keys INTEGER,
      
      -- Tax & insurance
      tax_band TEXT,
      tax_cost INTEGER,
      vehicle_excise_duty_without_supplement INTEGER,
      insurance_group TEXT,
      insurance_security_code TEXT,
      
      -- Service & warranty
      service_history TEXT,
      service_history_total_services INTEGER,
      service_history_total_main_dealer_services INTEGER,
      service_history_mileage_at_last_service INTEGER,
      last_service_date TEXT,
      mot_expiry_date TEXT,
      warranty_months_on_purchase INTEGER,
      
      -- Commercial vehicle specific
      is_commercial_vehicle INTEGER,
      is_van INTEGER,
      cab_type TEXT,
      axles INTEGER,
      axle_configuration TEXT,
      roof_height_type TEXT,
      internal_length TEXT,
      mro TEXT,
      mtplm TEXT,
      
      -- Caravan/motorhome specific
      berth INTEGER,
      bedrooms INTEGER,
      bedroom_layout TEXT,
      end_layout TEXT,
      awning_size TEXT,
      chassis_make TEXT,
      chassis_model TEXT,
      
      -- Accessibility
      wheelchair_accessible INTEGER,
      driver_position TEXT,
      
      -- Safety
      ncap_rating INTEGER,
      
      -- Content
      description TEXT,
      attention_grabber TEXT,
      attention_grabber_full_list TEXT,
      notes TEXT,
      options TEXT,
      features TEXT,
      
      -- Media
      image_count INTEGER,
      images TEXT,
      video_url TEXT,
      video_title TEXT,
      video_share_link TEXT,
      external_url_1 TEXT,
      external_url_2 TEXT,
      external_url_3 TEXT,
      
      -- Analytics
      view_count INTEGER,
      
      -- Location
      city TEXT,
      country_of_origin TEXT,
      
      -- Certification
      franchised_approved INTEGER,
      imported INTEGER,
      is_ex_demo_car INTEGER,
      
      -- V5 document
      v5_certificate INTEGER,
      v5_taxation_class TEXT,
      v5_12_digit_reference_number TEXT,
      v5_validation_character TEXT,
      
      -- OEM fields
      oem_body_type TEXT,
      oem_colour TEXT,
      oem_derivative TEXT,
      oem_drive_train TEXT,
      oem_edition_description TEXT,
      oem_engine_marketing TEXT,
      oem_engine_technology TEXT,
      oem_engine_type TEXT,
      oem_make TEXT,
      oem_model TEXT,
      oem_roof_height_type TEXT,
      oem_transmission_type TEXT,
      oem_wheelbase_type TEXT,
      
      -- Finance/subscription
      subscription_cost REAL,
      km_per_month INTEGER,
      km_per_year INTEGER,
      delivery_time TEXT,
      
      -- VAT
      vat TEXT,
      
      -- Export fields
      export_checkbox_1 INTEGER,
      export_checkbox_2 INTEGER,
      export_checkbox_3 INTEGER,
      
      -- Metadata
      synced_at TEXT,
      created_at TEXT,
      
      FOREIGN KEY (dealership_id) REFERENCES dealerships(id)
    )
  `);

  // Insights table for market intelligence
  db.run(`
    CREATE TABLE IF NOT EXISTS insights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dealership_id INTEGER,
      stock_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      
      -- Insight content
      insight_type TEXT NOT NULL,
      headline TEXT NOT NULL,
      detail TEXT,
      priority INTEGER DEFAULT 2,
      
      -- Market data that drove the insight
      comparison_data TEXT,
      market_overview TEXT,
      competitors_analysed INTEGER,
      
      -- Costs
      scraping_cost_gbp REAL DEFAULT 0,
      ai_cost_gbp REAL DEFAULT 0,
      total_cost_gbp REAL DEFAULT 0,
      
      -- Status tracking
      status TEXT DEFAULT 'pending',
      seen_at TEXT,
      actioned_at TEXT,
      ignored_at TEXT,
      ignored_reason TEXT,
      
      FOREIGN KEY (dealership_id) REFERENCES dealerships(id),
      FOREIGN KEY (stock_id) REFERENCES vehicles(stock_id)
    )
  `);

  // Insight config table for per-dealership settings
  db.run(`
    CREATE TABLE IF NOT EXISTS insight_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dealership_id INTEGER,
      insights_per_week INTEGER DEFAULT 5,
      min_days_in_stock INTEGER DEFAULT 30,
      search_radius_miles INTEGER DEFAULT 50,
      search_postcode TEXT,
      enabled INTEGER DEFAULT 1,
      last_run_at TEXT,
      next_run_at TEXT,
      
      FOREIGN KEY (dealership_id) REFERENCES dealerships(id)
    )
  `);

  // Feature normalization tables
  db.run(`
    CREATE TABLE IF NOT EXISTS feature_terms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      canonical_name TEXT NOT NULL UNIQUE,
      category TEXT,
      significance TEXT DEFAULT 'standard',
      created_at TEXT NOT NULL
    )
  `);

  // Migration: add significance column if missing (existing databases)
  try {
    db.run(`ALTER TABLE feature_terms ADD COLUMN significance TEXT DEFAULT 'standard'`);
  } catch (e) {
    // Column already exists - ignore
  }

  // v2 migration: tag dealerships with which API key they came from
  try {
    db.run(`ALTER TABLE dealerships ADD COLUMN api_key_source TEXT DEFAULT 'cognition'`);
  } catch (e) {
    // Column already exists - ignore
  }

  // v2: insight runs (one row holds the entire dealer-driven session)
  db.run(`
    CREATE TABLE IF NOT EXISTS insight_runs_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stock_id TEXT NOT NULL,
      dealership_id INTEGER,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      chart_ready_at TEXT,
      shortlist_submitted_at TEXT,
      completed_at TEXT,
      search_params TEXT,
      accepted_competitors TEXT,
      rejected_competitors TEXT,
      shortlist_ids TEXT,
      deep_results TEXT,
      final_recommendation TEXT,
      scraping_cost_gbp REAL DEFAULT 0,
      ai_cost_gbp REAL DEFAULT 0,
      total_cost_gbp REAL DEFAULT 0,
      error_message TEXT,
      FOREIGN KEY (dealership_id) REFERENCES dealerships(id),
      FOREIGN KEY (stock_id) REFERENCES vehicles(stock_id)
    )
  `);

  // v2: derivative-similarity verdict cache (mirrors feature_synonyms pattern)
  db.run(`
    CREATE TABLE IF NOT EXISTS derivative_similarity_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      make TEXT NOT NULL,
      model TEXT NOT NULL,
      our_derivative TEXT NOT NULL,
      their_derivative TEXT NOT NULL,
      verdict TEXT NOT NULL,
      reasoning TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(make, model, our_derivative, their_derivative)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS feature_synonyms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lookup_key TEXT NOT NULL UNIQUE,
      raw_term TEXT NOT NULL,
      canonical_name TEXT NOT NULL,
      source TEXT DEFAULT 'manual',
      confidence REAL DEFAULT 1.0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (canonical_name) REFERENCES feature_terms(canonical_name)
    )
  `);

  // Create indexes for commonly queried fields
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_vehicles_dealership ON vehicles(dealership_id)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_cosmos ON vehicles(cosmos_vehicle_id)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_manufacturer ON vehicles(manufacturer)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_model ON vehicles(model)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_price ON vehicles(price)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_lifecycle ON vehicles(lifecycle_state)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_fuel ON vehicles(fuel_type)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_colour ON vehicles(colour_group)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_body ON vehicles(body_type)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_year ON vehicles(year_of_manufacture)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_mileage ON vehicles(mileage)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_image_count ON vehicles(image_count)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_days_in_stock ON vehicles(days_in_stock)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_view_count ON vehicles(view_count)',
    'CREATE INDEX IF NOT EXISTS idx_vehicles_date_added ON vehicles(date_added)',
    // Insight indexes
    'CREATE INDEX IF NOT EXISTS idx_insights_stock ON insights(stock_id)',
    'CREATE INDEX IF NOT EXISTS idx_insights_dealership ON insights(dealership_id)',
    'CREATE INDEX IF NOT EXISTS idx_insights_status ON insights(status)',
    'CREATE INDEX IF NOT EXISTS idx_insights_created ON insights(created_at)',
    // Feature normalization indexes
    'CREATE INDEX IF NOT EXISTS idx_feature_synonyms_lookup ON feature_synonyms(lookup_key)',
    'CREATE INDEX IF NOT EXISTS idx_feature_terms_canonical ON feature_terms(canonical_name)',
    // v2 indexes
    'CREATE INDEX IF NOT EXISTS idx_insight_runs_v2_stock ON insight_runs_v2(stock_id)',
    'CREATE INDEX IF NOT EXISTS idx_insight_runs_v2_status ON insight_runs_v2(status)',
    'CREATE INDEX IF NOT EXISTS idx_insight_runs_v2_started ON insight_runs_v2(started_at)',
    'CREATE INDEX IF NOT EXISTS idx_derivative_cache_lookup ON derivative_similarity_cache(make, model, our_derivative, their_derivative)',
  ];

  for (const idx of indexes) {
    try {
      db.run(idx);
    } catch (e) {
      // Index might already exist
    }
  }

  saveDatabase();
  seedFeatureTerms();
  console.log('✅ Database schema initialized');
}

/**
 * Save or update a dealership with ALL fields.
 * apiKeySource (v2) tags which Cognition API key the dealership was returned by.
 */
function saveDealership(dealership, apiKeySource = 'cognition') {
  // Extract city from address if present
  const addressLines = dealership.address?.split('\n') || [];
  const city = addressLines.length > 1 ? addressLines[addressLines.length - 1]?.trim() : null;

  db.run(`
    INSERT OR REPLACE INTO dealerships (
      id, name, friendly_dealer_name, friendly_location, address, postcode, city,
      phone_number, whatsapp_phone_number, email_addresses, latitude, longitude,
      dealer_grouping_name, dealer_grouping_description, region_name, region_description,
      dealership_description, dealership_video_url, departments, facilities, accessibility,
      enquiry_types, image1_url, image2_url, image3_url, synced_at, api_key_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    dealership.id,
    dealership.name,
    dealership.friendlyDealerName || null,
    dealership.friendlyLocation || null,
    dealership.address,
    dealership.postcode,
    city,
    dealership.phoneNumber,
    dealership.whatsAppPhoneNumber || null,
    dealership.emailAddresses,
    dealership.latitude,
    dealership.longitude,
    dealership.dealerGrouping?.name || null,
    dealership.dealerGrouping?.description || null,
    dealership.region?.name || null,
    dealership.region?.description || null,
    dealership.dealershipDescription || null,
    dealership.dealershipVideoUrl || null,
    dealership.departments ? JSON.stringify(dealership.departments) : null,
    dealership.facilities ? JSON.stringify(dealership.facilities) : null,
    dealership.accessibility ? JSON.stringify(dealership.accessibility) : null,
    dealership.enquiryTypes ? JSON.stringify(dealership.enquiryTypes) : null,
    dealership.image1?.url || null,
    dealership.image2?.url || null,
    dealership.image3?.url || null,
    new Date().toISOString(),
    apiKeySource || 'cognition',
  ]);
  saveDatabase();
}

/**
 * Save or update a vehicle with ALL fields
 */
function saveVehicle(vehicle) {
  // Map API field names to database column names
  const fieldMappings = {
    stockId: 'stock_id',
    dealershipId: 'dealership_id',
    cosmosVehicleId: 'cosmos_vehicle_id',
    uniqueId: 'unique_id',
    autoTraderStockId: 'auto_trader_stock_id',
    vin: 'vin',
    capCode: 'cap_code',
    capCodeLong: 'cap_code_long',
    manufacturer: 'manufacturer',
    model: 'model',
    derivative: 'derivative',
    modelVariantDescription: 'model_variant_description',
    generation: 'generation',
    bodyType: 'body_type',
    bodyCategory: 'body_category',
    bodySubCategory: 'body_sub_category',
    vehicleType: 'vehicle_type',
    marketSegment: 'market_segment',
    sector: 'sector',
    style: 'style',
    subStyle: 'sub_style',
    price: 'price',
    wasPrice: 'was_price',
    alternativePrice1: 'alternative_price_1',
    alternativePrice2: 'alternative_price_2',
    alternativePrice3: 'alternative_price_3',
    alternativePrice4: 'alternative_price_4',
    adminFee: 'admin_fee',
    purchasePrice: 'purchase_price',
    tradePrice: 'trade_price',
    standInValue: 'stand_in_value',
    manufacturerRRP: 'manufacturer_rrp',
    forecourtPrice: 'forecourt_price',
    recommendedPrice: 'recommended_price',
    priceOfExtras: 'price_of_extras',
    poa: 'poa',
    lifecycleState: 'lifecycle_state',
    ownershipCondition: 'ownership_condition',
    dateAdded: 'date_added',
    daysInStock: 'days_in_stock',
    dueDate: 'due_date',
    reservedDate: 'reserved_date',
    mileage: 'mileage',
    deliveryMileage: 'delivery_mileage',
    previousUsage: 'previous_usage',
    previousOwners: 'previous_owners',
    registration: 'registration',
    registrationDate: 'registration_date',
    regPlate: 'reg_plate',
    yearOfManufacture: 'year_of_manufacture',
    vehicleAge: 'vehicle_age',
    engineSize: 'engine_size',
    engineSizeLitres: 'engine_size_litres',
    bhp: 'bhp',
    enginePowerPS: 'engine_power_ps',
    engineTorqueNM: 'engine_torque_nm',
    torque: 'torque',
    rpm: 'rpm',
    cylinders: 'cylinders',
    cylinderArrangement: 'cylinder_arrangement',
    bore: 'bore',
    stroke: 'stroke',
    valvesPerCylinder: 'valves_per_cylinder',
    valveGear: 'valve_gear',
    aspiration: 'aspiration',
    fuelDelivery: 'fuel_delivery',
    engineLocation: 'engine_location',
    engineMake: 'engine_make',
    engineNumber: 'engine_number',
    maxSpeedMPH: 'max_speed_mph',
    acceleration0To60: 'acceleration_0_to_60',
    zeroToOneHundredKMPHSeconds: 'zero_to_100_kmph_seconds',
    fuelType: 'fuel_type',
    fuelCapacityLitres: 'fuel_capacity_litres',
    mpg: 'mpg',
    wltpmpgCombined: 'wltp_mpg_combined',
    wltpmpgLow: 'wltp_mpg_low',
    wltpmpgMedium: 'wltp_mpg_medium',
    wltpmpgHigh: 'wltp_mpg_high',
    wltpmpgExtraHigh: 'wltp_mpg_extra_high',
    nedcmpgUrban: 'nedc_mpg_urban',
    nedcmpgExtraUrban: 'nedc_mpg_extra_urban',
    cO2: 'co2',
    wltpCo2: 'wltp_co2',
    emissionsClass: 'emissions_class',
    rdE2Compliant: 'rde2_compliant',
    ulezCompliant: 'ulez_compliant',
    startStop: 'start_stop',
    batteryCapacity: 'battery_capacity',
    batteryCapacityUsable: 'battery_capacity_usable',
    batteryRangeMiles: 'battery_range_miles',
    batteryStateOfHealth: 'battery_state_of_health',
    batteryType: 'battery_type',
    batteryChemistry: 'battery_chemistry',
    batteryArchitecture: 'battery_architecture',
    batteryManufacturer: 'battery_manufacturer',
    batteryOwnership: 'battery_ownership',
    batteryVolts: 'battery_volts',
    batteryWeightKG: 'battery_weight_kg',
    batteryWarrantyYears: 'battery_warranty_years',
    batteryWarrantyMileage: 'battery_warranty_mileage',
    batteryModulesQuantity: 'battery_modules_quantity',
    batteryCellsConfiguration: 'battery_cells_configuration',
    batteryThermalManagementSystem: 'battery_thermal_management_system',
    batteryChargeTimeSlow: 'battery_charge_time_slow',
    batteryChargeTimeQuick: 'battery_charge_time_quick',
    batteryChargeTimeRapid: 'battery_charge_time_rapid',
    batteryChargeTimeSuper: 'battery_charge_time_super',
    batteryChargeSpeed: 'battery_charge_speed',
    chargerTypes: 'charger_types',
    wltpecMilesKwhCombined: 'wltp_ec_miles_kwh_combined',
    realElectricRangeCityCold: 'real_electric_range_city_cold',
    realElectricRangeCityMild: 'real_electric_range_city_mild',
    realElectricRangeCityWarm: 'real_electric_range_city_warm',
    realElectricRangeCombinedCold: 'real_electric_range_combined_cold',
    realElectricRangeCombinedMild: 'real_electric_range_combined_mild',
    realElectricRangeCombinedWarm: 'real_electric_range_combined_warm',
    realElectricRangeHighwayCold: 'real_electric_range_highway_cold',
    realElectricRangeHighwayMild: 'real_electric_range_highway_mild',
    realElectricRangeHighwayWarm: 'real_electric_range_highway_warm',
    plugInVehicleGrant: 'plug_in_vehicle_grant',
    transmission: 'transmission',
    forwardGears: 'forward_gears',
    driveType: 'drive_type',
    driveAxle: 'drive_axle',
    doors: 'doors',
    seats: 'seats',
    lengthMM: 'length_mm',
    widthMM: 'width_mm',
    heightMM: 'height_mm',
    wheelbaseMM: 'wheelbase_mm',
    wheelbaseType: 'wheelbase_type',
    kerbWeight: 'kerb_weight',
    grossWeight: 'gross_weight',
    grossCombinedWeightKG: 'gross_combined_weight_kg',
    grossTrainWeightKG: 'gross_train_weight_kg',
    payloadWeight: 'payload_weight',
    payloadLengthMM: 'payload_length_mm',
    payloadWidthMM: 'payload_width_mm',
    payloadHeightMM: 'payload_height_mm',
    loadVolume: 'load_volume',
    luggageCapacityMin: 'luggage_capacity_min',
    luggageCapacityMax: 'luggage_capacity_max',
    towingCapacity: 'towing_capacity',
    colour: 'colour',
    colourGroup: 'colour_group',
    interiorColour: 'interior_colour',
    interiorTrim: 'interior_trim',
    paintType: 'paint_type',
    bodyCondition: 'body_condition',
    interiorCondition: 'interior_condition',
    tyreCondition: 'tyre_condition',
    keys: 'keys',
    taxBand: 'tax_band',
    taxCost: 'tax_cost',
    vehicleExciseDutyWithoutSupplement: 'vehicle_excise_duty_without_supplement',
    insuranceGroup: 'insurance_group',
    insuranceSecurityCode: 'insurance_security_code',
    serviceHistory: 'service_history',
    serviceHistoryTotalServices: 'service_history_total_services',
    serviceHistoryTotalMainDealerServices: 'service_history_total_main_dealer_services',
    serviceHistoryMileageAtLastService: 'service_history_mileage_at_last_service',
    lastServiceDate: 'last_service_date',
    motExpiryDate: 'mot_expiry_date',
    warrantyMonthsOnPurchase: 'warranty_months_on_purchase',
    isCommercialVehicle: 'is_commercial_vehicle',
    isVan: 'is_van',
    cabType: 'cab_type',
    axles: 'axles',
    axleConfiguration: 'axle_configuration',
    roofHeightType: 'roof_height_type',
    internalLength: 'internal_length',
    mro: 'mro',
    mtplm: 'mtplm',
    berth: 'berth',
    bedrooms: 'bedrooms',
    bedroomLayout: 'bedroom_layout',
    endLayout: 'end_layout',
    awningSize: 'awning_size',
    chassisMake: 'chassis_make',
    chassisModel: 'chassis_model',
    wheelchairAccessible: 'wheelchair_accessible',
    driverPosition: 'driver_position',
    ncapRating: 'ncap_rating',
    description: 'description',
    attentionGrabber: 'attention_grabber',
    attentionGrabberFullList: 'attention_grabber_full_list',
    notes: 'notes',
    options: 'options',
    features: 'features',
    images: 'images',
    videoURL: 'video_url',
    videoTitle: 'video_title',
    videoShareLink: 'video_share_link',
    externalUrl1: 'external_url_1',
    externalUrl2: 'external_url_2',
    externalUrl3: 'external_url_3',
    viewCount: 'view_count',
    city: 'city',
    countryOfOrigin: 'country_of_origin',
    franchiseApproved: 'franchised_approved',
    imported: 'imported',
    isExDemoCar: 'is_ex_demo_car',
    v5Certificate: 'v5_certificate',
    v5TaxationClass: 'v5_taxation_class',
    v512DigitReferenceNumber: 'v5_12_digit_reference_number',
    v5ValidationCharacter: 'v5_validation_character',
  };
  
  // Build columns and values dynamically
  const columns = ['stock_id', 'synced_at', 'created_at', 'image_count'];
  const values = [
    String(vehicle.stockId),
    new Date().toISOString(),
    vehicle.dateAdded || new Date().toISOString(),
    vehicle.images?.length || 0
  ];
  
  // Add mapped fields
  for (const [apiField, dbColumn] of Object.entries(fieldMappings)) {
    if (apiField === 'stockId') continue; // Already added
    
    let value = vehicle[apiField];
    
    // Handle special conversions
    if (value === undefined) {
      value = null;
    } else if (apiField === 'images' || apiField === 'features' || apiField === 'chargerTypes') {
      value = Array.isArray(value) ? JSON.stringify(value) : value;
    } else if (typeof value === 'boolean') {
      value = value ? 1 : 0;
    } else if (apiField === 'capCode' || apiField === 'uniqueId') {
      value = value ? String(value) : null;
    }
    
    columns.push(dbColumn);
    values.push(value);
  }
  
  const placeholders = columns.map(() => '?').join(', ');
  const query = `INSERT OR REPLACE INTO vehicles (${columns.join(', ')}) VALUES (${placeholders})`;
  
  db.run(query, values);
}

/**
 * Bulk save vehicles
 */
function saveVehicles(vehicles) {
  for (const vehicle of vehicles) {
    saveVehicle(vehicle);
  }
  saveDatabase();
  console.log(`✅ Saved ${vehicles.length} vehicles to database`);
}

/**
 * Search vehicles with flexible filters
 */
function searchVehicles(filters = {}) {
  let query = 'SELECT * FROM vehicles WHERE 1=1';
  const params = [];

  if (filters.dealershipId) {
    query += ' AND dealership_id = ?';
    params.push(filters.dealershipId);
  }

  if (filters.apiKeySource) {
    // v2: filter to dealerships from a particular Cognition API key
    query += ' AND dealership_id IN (SELECT id FROM dealerships WHERE api_key_source = ?)';
    params.push(filters.apiKeySource);
  }

  if (filters.manufacturer) {
    query += ' AND manufacturer LIKE ?';
    params.push(`%${filters.manufacturer}%`);
  }

  if (filters.model) {
    // Fuzzy model matching: handle variations like "F-Pace", "F Pace", "FPace", "F-PACE"
    // Remove hyphens and spaces, then search with wildcards between characters
    const normalizedModel = filters.model.replace(/[-\s]/g, '');
    // Create pattern that matches with or without hyphens/spaces
    // e.g., "FPace" becomes "%F%P%a%c%e%" to catch "F-Pace", "F Pace", "F-PACE", etc.
    // But we also try the original for exact-ish matches
    const fuzzyPattern = normalizedModel.split('').join('%');
    query += ' AND (model LIKE ? OR model LIKE ? OR REPLACE(REPLACE(model, "-", ""), " ", "") LIKE ?)';
    params.push(`%${filters.model}%`);  // Original search term
    params.push(`%${fuzzyPattern}%`);   // Fuzzy pattern
    params.push(`%${normalizedModel}%`); // Normalized (no hyphens/spaces)
  }

  if (filters.minPrice !== undefined) {
    query += ' AND price >= ?';
    params.push(filters.minPrice);
  }

  if (filters.maxPrice !== undefined) {
    query += ' AND price <= ?';
    params.push(filters.maxPrice);
  }

  if (filters.minMileage !== undefined) {
    query += ' AND mileage >= ?';
    params.push(filters.minMileage);
  }

  if (filters.maxMileage !== undefined) {
    query += ' AND mileage <= ?';
    params.push(filters.maxMileage);
  }

  if (filters.minYear !== undefined) {
    query += ' AND year_of_manufacture >= ?';
    params.push(filters.minYear);
  }

  if (filters.maxYear !== undefined) {
    query += ' AND year_of_manufacture <= ?';
    params.push(filters.maxYear);
  }

  if (filters.fuelType) {
    query += ' AND fuel_type LIKE ?';
    params.push(`%${filters.fuelType}%`);
  }

  if (filters.transmission) {
    query += ' AND transmission = ?';
    params.push(filters.transmission);
  }

  if (filters.bodyType) {
    query += ' AND body_type = ?';
    params.push(filters.bodyType);
  }

  if (filters.colour) {
    query += ' AND (colour_group = ? OR colour LIKE ?)';
    params.push(filters.colour);
    params.push(`%${filters.colour}%`);
  }

  if (filters.lifecycleState) {
    query += ' AND lifecycle_state = ?';
    params.push(filters.lifecycleState);
  }

  if (filters.minImages !== undefined) {
    query += ' AND image_count >= ?';
    params.push(filters.minImages);
  }

  if (filters.maxImages !== undefined) {
    query += ' AND image_count <= ?';
    params.push(filters.maxImages);
  }

  if (filters.missingDescription) {
    query += " AND (description IS NULL OR description = '')";
  }

  if (filters.missingAttentionGrabber) {
    query += " AND (attention_grabber IS NULL OR attention_grabber = '')";
  }

  if (filters.ownershipCondition) {
    query += ' AND ownership_condition = ?';
    params.push(filters.ownershipCondition);
  }

  if (filters.minDaysInStock !== undefined) {
    query += ' AND days_in_stock >= ?';
    params.push(filters.minDaysInStock);
  }

  if (filters.maxDaysInStock !== undefined) {
    query += ' AND days_in_stock <= ?';
    params.push(filters.maxDaysInStock);
  }

  if (filters.city) {
    query += ' AND city LIKE ?';
    params.push(`%${filters.city}%`);
  }

  // Sorting
  const sortField = filters.sortBy || 'stock_id';
  const sortDir = filters.sortDir === 'desc' ? 'DESC' : 'ASC';
  const allowedSortFields = [
    'stock_id', 'price', 'mileage', 'year_of_manufacture', 'created_at', 
    'image_count', 'days_in_stock', 'view_count', 'date_added'
  ];
  
  if (allowedSortFields.includes(sortField)) {
    query += ` ORDER BY ${sortField} ${sortDir}`;
  }

  // Limit
  const limit = Math.min(filters.limit || 100, 1000);
  query += ' LIMIT ?';
  params.push(limit);

  const results = db.exec(query, params);
  
  if (!results.length) return [];
  
  const columns = results[0].columns;
  return results[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    // Add computed cognition_url
    if (obj.cosmos_vehicle_id) {
      obj.cognition_url = `https://dealercognition.co.uk/Cog/Inventory/VehicleDetails/${obj.cosmos_vehicle_id}`;
    }
    return obj;
  });
}

/**
 * Get a single vehicle by stock ID
 */
function getVehicle(stockId) {
  const results = db.exec('SELECT * FROM vehicles WHERE stock_id = ?', [String(stockId)]);
  
  if (!results.length || !results[0].values.length) return null;
  
  const columns = results[0].columns;
  const row = results[0].values[0];
  const obj = {};
  columns.forEach((col, i) => {
    obj[col] = row[i];
  });
  
  // Add computed cognition_url
  if (obj.cosmos_vehicle_id) {
    obj.cognition_url = `https://dealercognition.co.uk/Cog/Inventory/VehicleDetails/${obj.cosmos_vehicle_id}`;
  }
  
  return obj;
}

/**
 * Get inventory statistics
 */
function getInventoryStats(dealershipId = null) {
  let whereClause = '';
  const params = [];
  
  if (dealershipId) {
    whereClause = 'WHERE dealership_id = ?';
    params.push(dealershipId);
  }

  const stats = {};

  // Total count
  const totalResult = db.exec(`SELECT COUNT(*) as count FROM vehicles ${whereClause}`, params);
  stats.totalVehicles = totalResult[0]?.values[0]?.[0] || 0;

  // By lifecycle state
  const lifecycleResult = db.exec(`
    SELECT lifecycle_state, COUNT(*) as count 
    FROM vehicles ${whereClause}
    GROUP BY lifecycle_state
    ORDER BY count DESC
  `, params);
  stats.byLifecycleState = lifecycleResult[0]?.values.map(row => ({
    lifecycle_state: row[0],
    count: row[1]
  })) || [];

  // By manufacturer (all manufacturers, alphabetical)
  const manufacturerResult = db.exec(`
    SELECT manufacturer, COUNT(*) as count 
    FROM vehicles ${whereClause}
    GROUP BY manufacturer
    ORDER BY manufacturer ASC
  `, params);
  stats.byManufacturer = manufacturerResult[0]?.values.map(row => ({
    manufacturer: row[0],
    count: row[1]
  })) || [];

  // By fuel type
  const fuelResult = db.exec(`
    SELECT fuel_type, COUNT(*) as count 
    FROM vehicles ${whereClause}
    GROUP BY fuel_type
    ORDER BY count DESC
  `, params);
  stats.byFuelType = fuelResult[0]?.values.map(row => ({
    fuel_type: row[0],
    count: row[1]
  })) || [];

  // Low image count (less than 5)
  const lowImageResult = db.exec(`
    SELECT COUNT(*) as count 
    FROM vehicles 
    ${whereClause ? whereClause + ' AND' : 'WHERE'} image_count < 5
  `, params);
  stats.lowImageCount = lowImageResult[0]?.values[0]?.[0] || 0;

  // Missing description
  const missingDescResult = db.exec(`
    SELECT COUNT(*) as count 
    FROM vehicles 
    ${whereClause ? whereClause + ' AND' : 'WHERE'} (description IS NULL OR description = '')
  `, params);
  stats.missingDescription = missingDescResult[0]?.values[0]?.[0] || 0;

  // Price range
  const priceResult = db.exec(`
    SELECT MIN(price) as minPrice, MAX(price) as maxPrice, AVG(price) as avgPrice
    FROM vehicles 
    ${whereClause ? whereClause + ' AND' : 'WHERE'} price > 0
  `, params);
  if (priceResult[0]?.values[0]) {
    stats.priceRange = {
      minPrice: priceResult[0].values[0][0],
      maxPrice: priceResult[0].values[0][1],
      avgPrice: priceResult[0].values[0][2]
    };
  }

  // Days in stock stats
  const daysResult = db.exec(`
    SELECT AVG(days_in_stock) as avgDays, MAX(days_in_stock) as maxDays
    FROM vehicles 
    ${whereClause ? whereClause + ' AND' : 'WHERE'} days_in_stock IS NOT NULL
  `, params);
  if (daysResult[0]?.values[0]) {
    stats.daysInStock = {
      avgDays: Math.round(daysResult[0].values[0][0] || 0),
      maxDays: daysResult[0].values[0][1]
    };
  }

  return stats;
}

/**
 * Delete all vehicles for a dealership (for re-sync)
 */
function deleteVehiclesForDealership(dealershipId) {
  db.run('DELETE FROM vehicles WHERE dealership_id = ?', [dealershipId]);
  saveDatabase();
}

/**
 * Get last sync time
 */
function getLastSync(dealershipId = null) {
  let query, params;
  
  if (dealershipId) {
    query = 'SELECT MAX(synced_at) as last_sync FROM vehicles WHERE dealership_id = ?';
    params = [dealershipId];
  } else {
    query = 'SELECT MAX(synced_at) as last_sync FROM vehicles';
    params = [];
  }
  
  const result = db.exec(query, params);
  return result[0]?.values[0]?.[0] || null;
}

/**
 * Get all dealerships from local database
 */
function getDealerships() {
  const results = db.exec('SELECT * FROM dealerships ORDER BY name');
  
  if (!results.length) return [];
  
  const columns = results[0].columns;
  return results[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

// ============================================
// INSIGHT FUNCTIONS
// ============================================

/**
 * Save a new insight
 */
function saveInsight(insight) {
  const now = new Date().toISOString();
  
  db.run(`
    INSERT INTO insights (
      dealership_id, stock_id, created_at,
      insight_type, headline, detail, priority,
      comparison_data, market_overview, competitors_analysed,
      scraping_cost_gbp, ai_cost_gbp, total_cost_gbp,
      status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    insight.dealership_id,
    insight.stock_id,
    now,
    insight.insight_type,
    insight.headline,
    insight.detail,
    insight.priority || 2,
    insight.comparison_data ? JSON.stringify(insight.comparison_data) : null,
    insight.market_overview ? JSON.stringify(insight.market_overview) : null,
    insight.competitors_analysed || 0,
    insight.scraping_cost_gbp || 0,
    insight.ai_cost_gbp || 0,
    insight.total_cost_gbp || 0,
    'pending'
  ]);
  
  saveDatabase();
  
  // Get the last inserted ID
  const result = db.exec('SELECT last_insert_rowid()');
  return result[0]?.values[0]?.[0];
}

/**
 * Save multiple insights for a vehicle
 */
function saveInsights(stockId, dealershipId, insights, costs, marketOverview, comparisonData) {
  const ids = [];
  
  for (const insight of insights) {
    const id = saveInsight({
      dealership_id: dealershipId,
      stock_id: stockId,
      insight_type: insight.type,
      headline: insight.headline,
      detail: insight.detail,
      priority: insight.priority,
      comparison_data: comparisonData,
      market_overview: marketOverview,
      competitors_analysed: comparisonData?.competitors?.length || 0,
      scraping_cost_gbp: costs.scraping_cost / insights.length, // Split cost across insights
      ai_cost_gbp: costs.ai_cost / insights.length,
      total_cost_gbp: costs.total_cost / insights.length
    });
    ids.push(id);
  }
  
  return ids;
}

/**
 * Get pending insights (optionally filtered by dealership)
 */
function getPendingInsights(dealershipId = null) {
  let query = `
    SELECT i.*, v.manufacturer, v.model, v.derivative, v.price, v.mileage, 
           v.year_of_manufacture, v.image_count, v.days_in_stock
    FROM insights i
    JOIN vehicles v ON i.stock_id = v.stock_id
    WHERE i.status = 'pending'
  `;
  const params = [];
  
  if (dealershipId) {
    query += ' AND i.dealership_id = ?';
    params.push(dealershipId);
  }
  
  query += ' ORDER BY i.priority ASC, i.created_at DESC';
  
  const results = db.exec(query, params);
  
  if (!results.length) return [];
  
  const columns = results[0].columns;
  return results[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      // Parse JSON fields
      if ((col === 'comparison_data' || col === 'market_overview') && row[i]) {
        try {
          obj[col] = JSON.parse(row[i]);
        } catch (e) {
          obj[col] = row[i];
        }
      } else {
        obj[col] = row[i];
      }
    });
    return obj;
  });
}

/**
 * Get all insights for a vehicle
 */
function getInsightsForVehicle(stockId) {
  const results = db.exec(`
    SELECT * FROM insights 
    WHERE stock_id = ? 
    ORDER BY created_at DESC
  `, [stockId]);
  
  if (!results.length) return [];
  
  const columns = results[0].columns;
  return results[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => {
      if ((col === 'comparison_data' || col === 'market_overview') && row[i]) {
        try {
          obj[col] = JSON.parse(row[i]);
        } catch (e) {
          obj[col] = row[i];
        }
      } else {
        obj[col] = row[i];
      }
    });
    return obj;
  });
}

/**
 * Mark insight as seen
 */
function markInsightSeen(insightId) {
  const now = new Date().toISOString();
  db.run('UPDATE insights SET seen_at = ? WHERE id = ? AND seen_at IS NULL', [now, insightId]);
  saveDatabase();
}

/**
 * Mark insight as actioned
 */
function markInsightActioned(insightId) {
  const now = new Date().toISOString();
  db.run('UPDATE insights SET status = ?, actioned_at = ? WHERE id = ?', ['actioned', now, insightId]);
  saveDatabase();
}

/**
 * Mark insight as ignored with optional reason
 */
function markInsightIgnored(insightId, reason = null) {
  const now = new Date().toISOString();
  db.run('UPDATE insights SET status = ?, ignored_at = ?, ignored_reason = ? WHERE id = ?', 
    ['ignored', now, reason, insightId]);
  saveDatabase();
}

/**
 * Get insight by ID
 */
function getInsight(insightId) {
  const results = db.exec('SELECT * FROM insights WHERE id = ?', [insightId]);
  
  if (!results.length || !results[0].values.length) return null;
  
  const columns = results[0].columns;
  const row = results[0].values[0];
  const obj = {};
  columns.forEach((col, i) => {
    if ((col === 'comparison_data' || col === 'market_overview') && row[i]) {
      try {
        obj[col] = JSON.parse(row[i]);
      } catch (e) {
        obj[col] = row[i];
      }
    } else {
      obj[col] = row[i];
    }
  });
  return obj;
}

/**
 * Check if vehicle has pending insight
 */
function hasPendingInsight(stockId) {
  const results = db.exec(`
    SELECT COUNT(*) as count FROM insights 
    WHERE stock_id = ? AND status = 'pending'
  `, [stockId]);
  return (results[0]?.values[0]?.[0] || 0) > 0;
}

/**
 * Get insight generation stats (for admin)
 */
function getInsightStats() {
  const stats = {};
  
  // Total insights
  const totalResult = db.exec('SELECT COUNT(*) FROM insights');
  stats.total = totalResult[0]?.values[0]?.[0] || 0;
  
  // By status
  const statusResult = db.exec(`
    SELECT status, COUNT(*) as count 
    FROM insights 
    GROUP BY status
  `);
  stats.byStatus = {};
  if (statusResult.length && statusResult[0].values) {
    statusResult[0].values.forEach(row => {
      stats.byStatus[row[0]] = row[1];
    });
  }
  
  // Total costs
  const costResult = db.exec(`
    SELECT 
      SUM(scraping_cost_gbp) as total_scraping,
      SUM(ai_cost_gbp) as total_ai,
      SUM(total_cost_gbp) as total_all
    FROM insights
  `);
  if (costResult[0]?.values[0]) {
    stats.costs = {
      scraping: costResult[0].values[0][0] || 0,
      ai: costResult[0].values[0][1] || 0,
      total: costResult[0].values[0][2] || 0
    };
  }
  
  // Recent insights
  const recentResult = db.exec(`
    SELECT i.*, v.manufacturer, v.model
    FROM insights i
    JOIN vehicles v ON i.stock_id = v.stock_id
    ORDER BY i.created_at DESC
    LIMIT 10
  `);
  stats.recent = [];
  if (recentResult.length && recentResult[0].values) {
    const columns = recentResult[0].columns;
    stats.recent = recentResult[0].values.map(row => {
      const obj = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  }
  
  return stats;
}

// ============================================
// FEATURE NORMALIZATION FUNCTIONS
// ============================================

/**
 * Seed feature_terms and feature_synonyms with common automotive terms.
 * Idempotent - only inserts terms that don't already exist.
 */
function seedFeatureTerms() {
  const now = new Date().toISOString();

  // Significance tiers for selling impact
  // high = strong selling point / significant gap if missing
  // standard = expected at this level, worth mentioning
  // minor = common/baseline, rarely influences buyer decisions

  // { canonical_name, category, significance, synonyms[] }
  const seeds = [
    // Technology
    { name: 'Satellite Navigation', cat: 'Technology', sig: 'high', syns: ['Sat Nav', 'SatNav', 'Navigation', 'Navigation System', 'Nav', 'Built-In Nav', 'Integrated Navigation'] },
    { name: 'Apple CarPlay', cat: 'Technology', sig: 'standard', syns: ['CarPlay', 'Wireless CarPlay', 'Wireless Apple CarPlay'] },
    { name: 'Android Auto', cat: 'Technology', sig: 'standard', syns: ['Wireless Android Auto'] },
    { name: 'Bluetooth', cat: 'Technology', sig: 'minor', syns: ['Bluetooth Connectivity', 'Bluetooth Handsfree', 'Bluetooth Audio', 'Bluetooth Phone'] },
    { name: 'DAB Radio', cat: 'Technology', sig: 'minor', syns: ['DAB', 'Digital Radio', 'DAB Digital Radio'] },
    { name: 'Touchscreen', cat: 'Technology', sig: 'standard', syns: ['Touchscreen Display', 'Infotainment Screen', 'Media Display'] },
    { name: 'Digital Cockpit', cat: 'Technology', sig: 'high', syns: ['Virtual Cockpit', 'Digital Instrument Cluster', 'Digital Dashboard', 'Digital Instruments'] },
    { name: 'Head-Up Display', cat: 'Technology', sig: 'high', syns: ['HUD', 'Head Up Display'] },
    { name: 'Wireless Charging', cat: 'Technology', sig: 'standard', syns: ['Wireless Phone Charging', 'Qi Charging', 'Inductive Charging'] },
    { name: 'USB Ports', cat: 'Technology', sig: 'minor', syns: ['USB', 'USB-C', 'USB Connectivity'] },
    { name: 'Premium Sound System', cat: 'Technology', sig: 'high', syns: ['Bose Sound System', 'Harman Kardon', 'Bang & Olufsen', 'B&O Sound System', 'Meridian Sound System', 'JBL Sound System', 'Bowers & Wilkins', 'Mark Levinson'] },

    // Comfort
    { name: 'Air Conditioning', cat: 'Comfort', sig: 'minor', syns: ['A/C', 'AC', 'Aircon', 'Air Con', 'Manual Air Conditioning'] },
    { name: 'Climate Control', cat: 'Comfort', sig: 'standard', syns: ['Climate', 'Auto Climate', 'Dual Zone Climate Control', 'Dual Zone Climate', 'Tri-Zone Climate Control'] },
    { name: 'Heated Seats', cat: 'Comfort', sig: 'high', syns: ['Heated Front Seats', 'Seat Heating', 'Heated Front & Rear Seats'] },
    { name: 'Cooled Seats', cat: 'Comfort', sig: 'high', syns: ['Ventilated Seats', 'Air Conditioned Seats'] },
    { name: 'Electric Seats', cat: 'Comfort', sig: 'standard', syns: ['Power Seats', 'Electrically Adjustable Seats', 'Electric Front Seats', 'Power Adjustable Seats'] },
    { name: 'Leather Seats', cat: 'Comfort', sig: 'high', syns: ['Leather Upholstery', 'Leather Interior', 'Full Leather', 'Leather Trim', 'Part Leather'] },
    { name: 'Heated Steering Wheel', cat: 'Comfort', sig: 'standard', syns: ['Heated Wheel'] },
    { name: 'Lumbar Support', cat: 'Comfort', sig: 'standard', syns: ['Adjustable Lumbar', 'Electric Lumbar Support'] },
    { name: 'Memory Seats', cat: 'Comfort', sig: 'standard', syns: ['Seat Memory', 'Driver Memory Seat'] },
    { name: 'Panoramic Roof', cat: 'Comfort', sig: 'high', syns: ['Panoramic Sunroof', 'Glass Roof', 'Sunroof', 'Opening Panoramic Roof'] },

    // Safety
    { name: 'Parking Sensors', cat: 'Safety', sig: 'standard', syns: ['Park Sensors', 'PDC', 'Front Parking Sensors', 'Rear Parking Sensors', 'Front & Rear Parking Sensors'] },
    { name: 'Rear Camera', cat: 'Safety', sig: 'standard', syns: ['Reverse Camera', 'Rearview Camera', 'Backup Camera', 'Reversing Camera', 'Rear View Camera'] },
    { name: '360 Camera', cat: 'Safety', sig: 'high', syns: ['Surround View Camera', 'Around View Monitor', 'Bird Eye View Camera', 'Surround Camera'] },
    { name: 'Blind Spot Monitoring', cat: 'Safety', sig: 'high', syns: ['Blind Spot Detection', 'BSM', 'Blind Spot Assist', 'Blind Spot Warning'] },
    { name: 'Lane Assist', cat: 'Safety', sig: 'standard', syns: ['Lane Keep Assist', 'Lane Departure Warning', 'Lane Keeping Aid', 'Lane Support'] },
    { name: 'Autonomous Emergency Braking', cat: 'Safety', sig: 'standard', syns: ['AEB', 'Emergency Braking', 'Auto Emergency Braking', 'City Emergency Braking', 'Forward Collision Warning'] },
    { name: 'ISOFIX', cat: 'Safety', sig: 'minor', syns: ['Isofix Points', 'Isofix Child Seat Mounting'] },
    { name: 'Tyre Pressure Monitoring', cat: 'Safety', sig: 'minor', syns: ['TPMS', 'Tyre Pressure Monitor', 'Tyre Pressure Sensors'] },

    // Exterior
    { name: 'Alloy Wheels', cat: 'Exterior', sig: 'standard', syns: ['Alloys', '16 Inch Alloys', '17 Inch Alloys', '18 Inch Alloys', '19 Inch Alloys', '20 Inch Alloys', '21 Inch Alloys', 'Diamond Cut Alloys'] },
    { name: 'LED Headlights', cat: 'Exterior', sig: 'standard', syns: ['LED Lights', 'Full LED', 'LED DRL', 'LED Daytime Running Lights', 'Matrix LED Headlights', 'Adaptive LED Headlights'] },
    { name: 'Front Fog Lights', cat: 'Exterior', sig: 'minor', syns: ['Fog Lights', 'Fog Lamps', 'LED Fog Lights'] },
    { name: 'Roof Rails', cat: 'Exterior', sig: 'minor', syns: ['Roof Bars', 'Roof Rack'] },
    { name: 'Privacy Glass', cat: 'Exterior', sig: 'standard', syns: ['Tinted Windows', 'Tinted Rear Windows', 'Dark Tinted Glass'] },
    { name: 'Metallic Paint', cat: 'Exterior', sig: 'standard', syns: ['Metallic', 'Pearlescent Paint'] },
    { name: 'Electric Folding Mirrors', cat: 'Exterior', sig: 'minor', syns: ['Power Folding Mirrors', 'Heated Mirrors', 'Electric Mirrors', 'Auto Folding Mirrors'] },

    // Performance
    { name: 'Cruise Control', cat: 'Performance', sig: 'standard', syns: ['Speed Limiter'] },
    { name: 'Adaptive Cruise Control', cat: 'Performance', sig: 'high', syns: ['ACC', 'Radar Cruise', 'Radar Cruise Control', 'Active Cruise Control'] },
    { name: 'Sport Mode', cat: 'Performance', sig: 'standard', syns: ['Drive Mode Select', 'Driving Modes', 'Dynamic Mode', 'Drive Modes'] },
    { name: 'Paddle Shifters', cat: 'Performance', sig: 'standard', syns: ['Paddle Shift', 'Gear Paddles', 'Steering Wheel Paddles'] },
    { name: 'Start/Stop', cat: 'Performance', sig: 'minor', syns: ['Stop Start', 'Auto Start Stop', 'Start Stop System'] },

    // Convenience
    { name: 'Keyless Entry', cat: 'Convenience', sig: 'high', syns: ['Keyless Go', 'Keyless Start', 'Keyless Entry & Start', 'Smart Entry', 'Hands Free Tailgate'] },
    { name: 'Electric Tailgate', cat: 'Convenience', sig: 'high', syns: ['Power Tailgate', 'Powered Tailgate', 'Automatic Tailgate'] },
    { name: 'Rain Sensing Wipers', cat: 'Convenience', sig: 'minor', syns: ['Auto Wipers', 'Automatic Wipers', 'Rain Sensor'] },
    { name: 'Auto Lights', cat: 'Convenience', sig: 'minor', syns: ['Automatic Headlights', 'Automatic Lights', 'Auto Headlights'] },
    { name: 'Auto Dimming Mirror', cat: 'Convenience', sig: 'minor', syns: ['Dimming Rear View Mirror', 'Electrochromatic Mirror'] },
    { name: 'Multi-Function Steering Wheel', cat: 'Convenience', sig: 'minor', syns: ['Multifunction Steering Wheel', 'Steering Wheel Controls'] },

    // Interior
    { name: 'Ambient Lighting', cat: 'Interior', sig: 'standard', syns: ['Interior Ambient Lighting', 'Mood Lighting', 'Interior Lighting'] },
    { name: 'Heated Windscreen', cat: 'Interior', sig: 'standard', syns: ['Heated Front Windscreen', 'Quickclear Windscreen'] },
    { name: 'Dual Zone Air Con', cat: 'Interior', sig: 'standard', syns: [] },

    // EV/Charging
    { name: 'Rapid Charging', cat: 'EV/Charging', sig: 'standard', syns: ['CCS Charging', 'DC Fast Charging', 'Fast Charging'] },
    { name: 'Regenerative Braking', cat: 'EV/Charging', sig: 'standard', syns: ['Regen Braking', 'Energy Recovery'] },
    { name: 'Heat Pump', cat: 'EV/Charging', sig: 'standard', syns: ['Heat Pump System'] },
  ];

  for (const seed of seeds) {
    // Insert canonical term (skip if exists)
    try {
      db.run(
        'INSERT OR IGNORE INTO feature_terms (canonical_name, category, significance, created_at) VALUES (?, ?, ?, ?)',
        [seed.name, seed.cat, seed.sig, now]
      );
    } catch (e) { /* already exists */ }

    // Update significance for existing terms (seed data is authoritative)
    try {
      db.run(
        'UPDATE feature_terms SET significance = ? WHERE canonical_name = ?',
        [seed.sig, seed.name]
      );
    } catch (e) { /* ignore */ }

    // Insert self-synonym (canonical → canonical)
    const selfKey = seed.name.toLowerCase();
    try {
      db.run(
        'INSERT OR IGNORE INTO feature_synonyms (lookup_key, raw_term, canonical_name, source, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [selfKey, seed.name, seed.name, 'manual', 1.0, now]
      );
    } catch (e) { /* already exists */ }

    // Insert each synonym
    for (const syn of seed.syns) {
      const lookupKey = syn.toLowerCase();
      try {
        db.run(
          'INSERT OR IGNORE INTO feature_synonyms (lookup_key, raw_term, canonical_name, source, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [lookupKey, syn, seed.name, 'manual', 1.0, now]
        );
      } catch (e) { /* already exists */ }
    }
  }

  saveDatabase();
  console.log('✅ Feature seed data loaded');
}

/**
 * Look up a single synonym by lowercase key
 */
function lookupFeatureSynonym(lookupKey) {
  const results = db.exec(
    'SELECT canonical_name FROM feature_synonyms WHERE lookup_key = ?',
    [lookupKey]
  );
  if (!results.length || !results[0].values.length) return null;
  return results[0].values[0][0];
}

/**
 * Batch lookup synonyms. Returns Map<lookupKey, canonicalName>
 */
function lookupFeatureSynonyms(lookupKeys) {
  const found = new Map();
  if (!lookupKeys.length) return found;

  // sql.js doesn't support array binding, so batch in chunks
  const CHUNK = 50;
  for (let i = 0; i < lookupKeys.length; i += CHUNK) {
    const chunk = lookupKeys.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '?').join(',');
    const results = db.exec(
      `SELECT lookup_key, canonical_name FROM feature_synonyms WHERE lookup_key IN (${placeholders})`,
      chunk
    );
    if (results.length && results[0].values) {
      for (const row of results[0].values) {
        found.set(row[0], row[1]);
      }
    }
  }
  return found;
}

/**
 * Insert a canonical feature term (idempotent)
 */
function saveFeatureTerm(canonicalName, category, significance = 'standard') {
  const now = new Date().toISOString();
  db.run(
    'INSERT OR IGNORE INTO feature_terms (canonical_name, category, significance, created_at) VALUES (?, ?, ?, ?)',
    [canonicalName, category || null, significance, now]
  );
  saveDatabase();
}

/**
 * Insert a feature synonym mapping
 */
function saveFeatureSynonym(rawTerm, canonicalName, source = 'ai', confidence = 1.0) {
  const now = new Date().toISOString();
  const lookupKey = rawTerm.toLowerCase().trim();
  try {
    db.run(
      'INSERT OR IGNORE INTO feature_synonyms (lookup_key, raw_term, canonical_name, source, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [lookupKey, rawTerm, canonicalName, source, confidence, now]
    );
    saveDatabase();
  } catch (e) {
    // Duplicate key - ignore
  }
}

/**
 * Get all canonical feature terms grouped by category (for AI prompt context)
 */
function getAllFeatureTerms() {
  const results = db.exec('SELECT canonical_name, category, significance FROM feature_terms ORDER BY category, canonical_name');
  if (!results.length) return [];
  return results[0].values.map(row => ({ canonical_name: row[0], category: row[1], significance: row[2] || 'standard' }));
}

// ============================================
// v2: insight runs CRUD
// ============================================

const RUN_JSON_FIELDS = ['search_params', 'accepted_competitors', 'rejected_competitors', 'shortlist_ids', 'deep_results'];

function rowToInsightRunV2(row) {
  if (!row) return null;
  const out = { ...row };
  for (const f of RUN_JSON_FIELDS) {
    if (out[f]) {
      try { out[f] = JSON.parse(out[f]); } catch { /* leave as string */ }
    }
  }
  return out;
}

/**
 * Create a new v2 insight run. Returns the new id.
 */
function createInsightRunV2({ stockId, dealershipId, status = 'searching', searchParams = null }) {
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO insight_runs_v2 (stock_id, dealership_id, status, started_at, search_params)
     VALUES (?, ?, ?, ?, ?)`,
    [stockId, dealershipId, status, now, searchParams ? JSON.stringify(searchParams) : null]
  );
  const idResult = db.exec('SELECT last_insert_rowid() AS id');
  saveDatabase();
  return idResult[0].values[0][0];
}

/**
 * Update arbitrary fields on an insight run. JSON fields are auto-stringified.
 */
function updateInsightRunV2(id, fields = {}) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = [];
  const values = [];
  for (const k of keys) {
    sets.push(`${k} = ?`);
    const v = fields[k];
    if (RUN_JSON_FIELDS.includes(k) && v !== null && typeof v !== 'string') {
      values.push(JSON.stringify(v));
    } else {
      values.push(v);
    }
  }
  values.push(id);
  db.run(`UPDATE insight_runs_v2 SET ${sets.join(', ')} WHERE id = ?`, values);
  saveDatabase();
}

function getInsightRunV2(id) {
  const results = db.exec('SELECT * FROM insight_runs_v2 WHERE id = ?', [id]);
  if (!results.length || !results[0].values.length) return null;
  const cols = results[0].columns;
  const row = {};
  results[0].values[0].forEach((v, i) => { row[cols[i]] = v; });
  return rowToInsightRunV2(row);
}

function listInsightRunsV2({ limit = 50 } = {}) {
  const results = db.exec(
    `SELECT id, stock_id, dealership_id, status, started_at, completed_at, total_cost_gbp
     FROM insight_runs_v2 ORDER BY started_at DESC LIMIT ?`,
    [limit]
  );
  if (!results.length) return [];
  const cols = results[0].columns;
  return results[0].values.map(vals => {
    const row = {};
    vals.forEach((v, i) => { row[cols[i]] = v; });
    return row;
  });
}

// ============================================
// v2: derivative similarity cache
// ============================================

function _normaliseDerivKey(s) {
  return (s || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Return our own stock for a given make/model, joined with dealership info.
 * v2 uses this to identify AT listings that are actually one of our own
 * vehicles re-listed there: matched by price+mileage+year tolerance, not
 * just by town overlap. Only Active vehicles are returned.
 */
function getOwnStockForModel(make, model) {
  const results = db.exec(
    `SELECT v.stock_id, v.manufacturer, v.model, v.derivative, v.year_of_manufacture, v.price, v.mileage,
            v.dealership_id, d.city, d.friendly_location, d.name AS dealer_name, d.api_key_source
     FROM vehicles v
     LEFT JOIN dealerships d ON v.dealership_id = d.id
     WHERE v.lifecycle_state = 'Active'
       AND LOWER(v.manufacturer) = LOWER(?)
       AND (LOWER(v.model) = LOWER(?) OR REPLACE(REPLACE(LOWER(v.model),'-',''),' ','') = REPLACE(REPLACE(LOWER(?),'-',''),' ',''))`,
    [make || '', model || '', model || '']
  );
  if (!results.length) return [];
  const cols = results[0].columns;
  return results[0].values.map(vals => {
    const row = {};
    vals.forEach((v, i) => { row[cols[i]] = v; });
    return row;
  });
}

function getDerivativeVerdict(make, model, ourDerivative, theirDerivative) {
  const results = db.exec(
    `SELECT verdict, reasoning FROM derivative_similarity_cache
     WHERE make = ? AND model = ? AND our_derivative = ? AND their_derivative = ?`,
    [
      _normaliseDerivKey(make),
      _normaliseDerivKey(model),
      _normaliseDerivKey(ourDerivative),
      _normaliseDerivKey(theirDerivative),
    ]
  );
  if (!results.length || !results[0].values.length) return null;
  const [verdict, reasoning] = results[0].values[0];
  return { verdict, reasoning };
}

function saveDerivativeVerdict(make, model, ourDerivative, theirDerivative, verdict, reasoning = null) {
  const now = new Date().toISOString();
  try {
    db.run(
      `INSERT OR IGNORE INTO derivative_similarity_cache
       (make, model, our_derivative, their_derivative, verdict, reasoning, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        _normaliseDerivKey(make),
        _normaliseDerivKey(model),
        _normaliseDerivKey(ourDerivative),
        _normaliseDerivKey(theirDerivative),
        verdict,
        reasoning,
        now,
      ]
    );
    saveDatabase();
  } catch (e) {
    // Duplicate key - ignore
  }
}

export {
  initDatabase,
  saveDatabase,
  saveDealership,
  saveVehicle,
  saveVehicles,
  searchVehicles,
  getVehicle,
  getInventoryStats,
  deleteVehiclesForDealership,
  getLastSync,
  getDealerships,
  // Insight functions
  saveInsight,
  saveInsights,
  getPendingInsights,
  getInsightsForVehicle,
  markInsightSeen,
  markInsightActioned,
  markInsightIgnored,
  getInsight,
  hasPendingInsight,
  getInsightStats,
  // Feature normalization functions
  seedFeatureTerms,
  lookupFeatureSynonym,
  lookupFeatureSynonyms,
  saveFeatureTerm,
  saveFeatureSynonym,
  getAllFeatureTerms,
  // v2 functions
  createInsightRunV2,
  updateInsightRunV2,
  getInsightRunV2,
  listInsightRunsV2,
  getDerivativeVerdict,
  saveDerivativeVerdict,
  getOwnStockForModel,
};
