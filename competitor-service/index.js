/**
 * Competitor Service
 * 
 * Provides tools for competitive analysis:
 * - AutoTrader search and scraping
 * - CarGurus search and scraping (includes deal ratings)
 * - Dealer website discovery (future)
 * - Dealer inventory scraping (future)
 */

import * as autotrader from './autotrader.js';
import * as cargurus from './cargurus.js';
import * as budget from '../budget-service.js';

// Add CarGurus cost to budget service if not already there
const CARGURUS_SEARCH_COST = 0.02;
const CARGURUS_LISTING_COST = 0.01;

/**
 * Search AutoTrader with budget tracking
 */
async function searchAutoTrader(params, onProgress = null) {
  const cost = budget.COSTS.AUTOTRADER_SEARCH;
  const budgetStatus = budget.checkBudget(cost);
  
  if (!budgetStatus.canAfford) {
    return {
      success: false,
      error: 'Insufficient demo budget for AutoTrader search',
      budget: budgetStatus
    };
  }
  
  // Deduct cost
  budget.deductBudget(cost, `AutoTrader search: ${params.make || 'any'} ${params.model || ''} near ${params.postcode}`, 'autotrader');
  
  // Perform search
  const result = await autotrader.searchAutoTrader(params, onProgress);
  result.budget = budget.checkBudget();
  result.operationCost = cost;
  
  return result;
}

/**
 * Get AutoTrader listing details with budget tracking
 */
async function getAutoTraderListing(url, onProgress = null) {
  const cost = budget.COSTS.AUTOTRADER_LISTING;
  const budgetStatus = budget.checkBudget(cost);
  
  if (!budgetStatus.canAfford) {
    return {
      success: false,
      error: 'Insufficient demo budget for listing details',
      budget: budgetStatus
    };
  }
  
  // Deduct cost
  budget.deductBudget(cost, 'AutoTrader listing details', 'autotrader');
  
  // Get details
  const result = await autotrader.getListingDetails(url, onProgress);
  result.budget = budget.checkBudget();
  result.operationCost = cost;
  
  return result;
}

/**
 * Search CarGurus with budget tracking
 */
async function searchCarGurus(params, onProgress = null) {
  const cost = CARGURUS_SEARCH_COST;
  const budgetStatus = budget.checkBudget(cost);
  
  if (!budgetStatus.canAfford) {
    return {
      success: false,
      error: 'Insufficient demo budget for CarGurus search',
      budget: budgetStatus
    };
  }
  
  // Deduct cost
  budget.deductBudget(cost, `CarGurus search: ${params.make || 'any'} ${params.model || ''} near ${params.postcode}`, 'cargurus');
  
  // Perform search
  const result = await cargurus.searchCarGurus(params, onProgress);
  result.budget = budget.checkBudget();
  result.operationCost = cost;
  
  return result;
}

/**
 * Get CarGurus listing details with budget tracking
 */
async function getCarGurusListing(url, onProgress = null) {
  const cost = CARGURUS_LISTING_COST;
  const budgetStatus = budget.checkBudget(cost);
  
  if (!budgetStatus.canAfford) {
    return {
      success: false,
      error: 'Insufficient demo budget for CarGurus listing details',
      budget: budgetStatus
    };
  }
  
  // Deduct cost
  budget.deductBudget(cost, 'CarGurus listing details', 'cargurus');
  
  // Get details
  const result = await cargurus.getListingDetails(url, onProgress);
  result.budget = budget.checkBudget();
  result.operationCost = cost;
  
  return result;
}

/**
 * Search BOTH AutoTrader and CarGurus in parallel
 * Useful for comprehensive market analysis
 */
async function searchAllPortals(params, onProgress = null) {
  const totalCost = budget.COSTS.AUTOTRADER_SEARCH + CARGURUS_SEARCH_COST;
  const budgetStatus = budget.checkBudget(totalCost);
  
  if (!budgetStatus.canAfford) {
    return {
      success: false,
      error: `Insufficient demo budget for searching all portals (need £${totalCost.toFixed(2)})`,
      budget: budgetStatus
    };
  }
  
  if (onProgress) onProgress('Searching AutoTrader and CarGurus...');
  
  // Run both searches in parallel
  const [autotraderResult, cargurusResult] = await Promise.all([
    searchAutoTrader(params, (msg) => onProgress && onProgress(`AutoTrader: ${msg}`)),
    searchCarGurus(params, (msg) => onProgress && onProgress(`CarGurus: ${msg}`))
  ]);
  
  // Combine results
  const allVehicles = [
    ...(autotraderResult.vehicles || []),
    ...(cargurusResult.vehicles || [])
  ];
  
  // Sort by price
  allVehicles.sort((a, b) => (a.price || 999999) - (b.price || 999999));
  
  return {
    success: true,
    sources: ['AutoTrader', 'CarGurus'],
    autotrader: {
      success: autotraderResult.success,
      searchUrl: autotraderResult.searchUrl,
      screenshot: autotraderResult.screenshot,
      totalFound: autotraderResult.totalFound,
      vehiclesReturned: autotraderResult.vehiclesReturned
    },
    cargurus: {
      success: cargurusResult.success,
      searchUrl: cargurusResult.searchUrl,
      screenshot: cargurusResult.screenshot,
      totalFound: cargurusResult.totalFound,
      vehiclesReturned: cargurusResult.vehiclesReturned
    },
    combinedResults: {
      totalVehicles: allVehicles.length,
      vehicles: allVehicles
    },
    searchParams: params,
    budget: budget.checkBudget(),
    totalCost: totalCost,
    timestamp: new Date().toISOString()
  };
}

export {
  // AutoTrader
  searchAutoTrader,
  getAutoTraderListing,
  
  // CarGurus
  searchCarGurus,
  getCarGurusListing,
  
  // Combined
  searchAllPortals
};