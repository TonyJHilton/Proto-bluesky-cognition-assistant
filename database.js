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
  ];

  for (const idx of indexes) {
    try {
      db.run(idx);
    } catch (e) {
      // Index might already exist
    }
  }

  saveDatabase();
  console.log('✅ Database schema initialized');
}

/**
 * Save or update a dealership with ALL fields
 */
function saveDealership(dealership) {
  // Extract city from address if present
  const addressLines = dealership.address?.split('\n') || [];
  const city = addressLines.length > 1 ? addressLines[addressLines.length - 1]?.trim() : null;
  
  db.run(`
    INSERT OR REPLACE INTO dealerships (
      id, name, friendly_dealer_name, friendly_location, address, postcode, city,
      phone_number, whatsapp_phone_number, email_addresses, latitude, longitude,
      dealer_grouping_name, dealer_grouping_description, region_name, region_description,
      dealership_description, dealership_video_url, departments, facilities, accessibility,
      enquiry_types, image1_url, image2_url, image3_url, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
};
