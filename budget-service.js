/**
 * Budget Service
 * 
 * Central budget management for demo purposes.
 * Tracks all costs: Claude API calls, competitor searches, etc.
 * Resets on server restart.
 */

// Demo budget state (in memory - resets on restart)
let budget = {
  total: 5.00,        // £5 starting budget
  spent: 0,           // Amount spent
  transactions: []    // Log of all costs
};

// Cost estimates per operation
const COSTS = {
  // Claude API (estimated average)
  CLAUDE_API_CALL: 0.03,
  
  // Competitor analysis
  AUTOTRADER_SEARCH: 0.02,
  AUTOTRADER_LISTING: 0.01,
  GOOGLE_PLACES_SEARCH: 0.03,
  DEALER_SITEMAP: 0.00,
  DEALER_PAGE_SCRAPE: 0.01
};

/**
 * Check current budget status
 */
function checkBudget(operationCost = 0) {
  const remaining = budget.total - budget.spent;
  return {
    totalBudget: budget.total,
    spent: Math.round(budget.spent * 100) / 100,
    remaining: Math.round(remaining * 100) / 100,
    canAfford: remaining >= operationCost,
    operationCost: operationCost,
    transactionCount: budget.transactions.length,
    recentTransactions: budget.transactions.slice(-5) // Last 5
  };
}

/**
 * Deduct from budget
 * @param {number} amount - Amount to deduct
 * @param {string} description - What the cost was for
 * @param {string} category - Category: 'claude', 'autotrader', 'google', 'scrape'
 */
function deductBudget(amount, description, category = 'other') {
  budget.spent += amount;
  budget.transactions.push({
    amount,
    description,
    category,
    timestamp: new Date().toISOString(),
    remainingAfter: Math.round((budget.total - budget.spent) * 100) / 100
  });
  
  console.log(`💰 Budget: -£${amount.toFixed(3)} for ${description} (£${(budget.total - budget.spent).toFixed(2)} remaining)`);
  
  return checkBudget();
}

/**
 * Reset budget to starting amount
 */
function resetBudget() {
  budget = {
    total: 5.00,
    spent: 0,
    transactions: []
  };
  console.log('💰 Budget reset to £5.00');
  return checkBudget();
}

/**
 * Get transaction history
 */
function getTransactions(limit = 50) {
  return {
    transactions: budget.transactions.slice(-limit),
    totalTransactions: budget.transactions.length
  };
}

/**
 * Get spending breakdown by category
 */
function getSpendingBreakdown() {
  const breakdown = {};
  
  for (const tx of budget.transactions) {
    const cat = tx.category || 'other';
    if (!breakdown[cat]) {
      breakdown[cat] = { count: 0, total: 0 };
    }
    breakdown[cat].count++;
    breakdown[cat].total += tx.amount;
  }
  
  // Round totals
  for (const cat in breakdown) {
    breakdown[cat].total = Math.round(breakdown[cat].total * 100) / 100;
  }
  
  return breakdown;
}

export {
  COSTS,
  checkBudget,
  deductBudget,
  resetBudget,
  getTransactions,
  getSpendingBreakdown
};
