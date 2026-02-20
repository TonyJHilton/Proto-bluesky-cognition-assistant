/**
 * Cognition API Client
 * 
 * Wraps the Bluesky Vehicle API for fetching dealership and vehicle data.
 * See: https://vehicles.uat.blueskyinteractive.co.uk/swagger/index.html
 */

/**
 * Custom JSON parser that preserves large integers as strings
 * JavaScript can only safely handle integers up to 2^53 - 1
 */
function parseJSONWithBigInt(text) {
  // Replace large numbers (more than 15 digits) with strings before parsing
  // This regex finds numbers that aren't already in quotes
  const processed = text.replace(
    /(?<=:)\s*(\d{10,})(?=\s*[,}\]])/g,
    '"$1"'
  );
  return JSON.parse(processed);
}

class CognitionAPI {
  constructor(baseUrl, apiKey) {
    this.baseUrl = baseUrl.replace(/\/$/, ''); // Remove trailing slash
    this.apiKey = apiKey;
  }

  /**
   * Make an authenticated request to the Cognition API
   */
  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    
    console.log(`🌐 API Request: ${options.method || 'GET'} ${url}`);
    
    const response = await fetch(url, {
      ...options,
      headers: {
        'Authorization': this.apiKey,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    if (!response.ok) {
      const error = new Error(`Cognition API error: ${response.status} ${response.statusText}`);
      error.status = response.status;
      try {
        error.details = await response.json();
        console.error(`❌ API Error Details:`, JSON.stringify(error.details, null, 2));
      } catch {
        // Response wasn't JSON
        const text = await response.text();
        console.error(`❌ API Error Text:`, text);
      }
      throw error;
    }

    // Get raw text and parse with our custom parser to preserve large integers
    const text = await response.text();
    return parseJSONWithBigInt(text);
  }

  // ============================================
  // DEALERSHIPS
  // ============================================

  /**
   * Get all dealerships associated with the API key
   */
  async getDealerships() {
    const result = await this.request('/api/v2/dealerships');
    return result.data || [];
  }

  /**
   * Get a single dealership by ID
   */
  async getDealership(dealershipId) {
    return this.request(`/api/v2/dealerships/${dealershipId}`);
  }

  // ============================================
  // VEHICLES
  // ============================================

  /**
   * Get all vehicles for a dealership
   */
  async getVehicles(dealershipId) {
    const result = await this.request(`/api/v2/vehicles/${dealershipId}`);
    return result.data || [];
  }

  /**
   * Get a single vehicle
   */
  async getVehicle(dealershipId, stockId) {
    return this.request(`/api/v2/vehicles/${dealershipId}/${stockId}`);
  }

  /**
   * Update a vehicle (PATCH - partial update)
   */
  async updateVehicle(dealershipId, stockId, updates) {
    return this.request(`/api/v2/vehicles/${dealershipId}/${stockId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  // ============================================
  // LIFECYCLE STATES
  // ============================================

  /**
   * Get lifecycle states for all vehicles in a dealership
   */
  async getLifecycleStates(dealershipId) {
    const result = await this.request(`/api/v2/vehicles/lifecycle-states/${dealershipId}`);
    return result.data || [];
  }

  /**
   * Update a vehicle's lifecycle state
   */
  async updateLifecycleState(dealershipId, stockId, lifecycleState) {
    return this.request(`/api/v2/vehicles/lifecycle-states/${dealershipId}/${stockId}`, {
      method: 'PUT',
      body: JSON.stringify({ lifecycleState }),
    });
  }

  // ============================================
  // FEATURES
  // ============================================

  /**
   * Get features for all vehicles in a dealership
   */
  async getFeatures(dealershipId) {
    const result = await this.request(`/api/v2/vehicles/features/${dealershipId}`);
    return result.data || [];
  }

  /**
   * Get features for a single vehicle
   */
  async getVehicleFeatures(dealershipId, stockId) {
    return this.request(`/api/v2/vehicles/features/${dealershipId}/${stockId}`);
  }
}

export default CognitionAPI;