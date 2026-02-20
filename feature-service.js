/**
 * Feature Normalization Service
 *
 * Normalizes vehicle feature terms to canonical names using:
 * 1. Database lookup (instant, free)
 * 2. AI classification via Haiku (only for unknown terms, cached permanently)
 *
 * Over time, AI usage drops to near zero as the database learns more terms.
 */

import Anthropic from '@anthropic-ai/sdk';
import * as db from './database.js';
import * as budget from './budget-service.js';

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Haiku pricing per million tokens (GBP)
const HAIKU_PRICING = {
  input: 0.80,
  output: 4.00
};

/**
 * Clean a raw feature term for lookup
 * - Strip Cognition category prefixes like "[Audio and Communications]"
 * - Trim whitespace
 * - Strip parenthetical sizes like "(15in)" or "(17\")"
 */
function cleanTerm(raw) {
  let term = raw.trim();
  // Strip Cognition bracket category prefixes like "[Exterior]", "[Safety and Security]"
  term = term.replace(/^\[.*?\]\s*/, '').trim();
  // Strip parenthetical info like "(15in)", "(auto)", etc.
  term = term.replace(/\s*\(.*?\)\s*/g, '').trim();
  // Strip trailing quotes/inches markers
  term = term.replace(/["']\s*$/, '').trim();
  return term;
}

/**
 * Normalize an array of raw feature terms to canonical names.
 *
 * Flow:
 * 1. Clean each term
 * 2. Batch lookup in DB
 * 3. Unknown terms → classify with AI (if budget allows)
 * 4. Return deduplicated canonical names
 *
 * @param {string[]} rawTerms - Array of raw feature strings
 * @returns {Promise<Array<{name: string, category: string|null}>>}
 */
async function normalizeFeatures(rawTerms) {
  if (!rawTerms || rawTerms.length === 0) return [];

  // Step 1: Clean terms and build lookup keys
  const cleaned = rawTerms
    .map(t => cleanTerm(t))
    .filter(t => t.length > 1); // Skip single chars

  const lookupKeys = cleaned.map(t => t.toLowerCase());

  // Step 2: Batch lookup in DB
  const found = db.lookupFeatureSynonyms(lookupKeys);

  // Step 3: Split into known and unknown
  const knownCanonicals = new Set();
  const unknownTerms = [];

  for (let i = 0; i < cleaned.length; i++) {
    const key = lookupKeys[i];
    const canonical = found.get(key);
    if (canonical) {
      knownCanonicals.add(canonical);
    } else {
      unknownTerms.push(cleaned[i]);
    }
  }

  console.log(`   Features: ${found.size} found in DB, ${unknownTerms.length} unknown`);

  // Step 4: Classify unknowns with AI if any
  if (unknownTerms.length > 0) {
    const aiResults = await classifyWithAI(unknownTerms);
    for (const result of aiResults) {
      knownCanonicals.add(result.canonical);
    }
  }

  // Step 5: Build result with categories from DB
  const allTerms = db.getAllFeatureTerms();
  const categoryMap = new Map(allTerms.map(t => [t.canonical_name, t.category]));

  const results = [];
  for (const name of knownCanonicals) {
    results.push({ name, category: categoryMap.get(name) || null });
  }

  return results;
}

/**
 * Classify unknown terms using Haiku AI.
 * Chunks large batches (max 20 per call) to avoid truncated responses.
 * Saves results to DB immediately for future lookups.
 *
 * @param {string[]} unknownTerms
 * @returns {Promise<Array<{raw: string, canonical: string, category: string}>>}
 */
async function classifyWithAI(unknownTerms) {
  // Check budget first
  const budgetCheck = budget.checkBudget(0.002);
  if (!budgetCheck.canAfford) {
    console.log('   Feature AI: Budget exhausted, returning raw terms');
    return unknownTerms.map(t => ({ raw: t, canonical: t, category: null }));
  }

  // Chunk into batches of max 20 to avoid response truncation
  const BATCH_SIZE = 20;
  const allResults = [];
  for (let i = 0; i < unknownTerms.length; i += BATCH_SIZE) {
    const batch = unknownTerms.slice(i, i + BATCH_SIZE);
    const batchResults = await classifyBatchWithAI(batch);
    allResults.push(...batchResults);
  }
  return allResults;
}

/**
 * Classify a single batch of terms (max ~20) with one Haiku call.
 */
async function classifyBatchWithAI(terms) {
  // Get existing canonical terms for context
  const existingTerms = db.getAllFeatureTerms();
  const termsByCategory = {};
  for (const t of existingTerms) {
    const cat = t.category || 'Uncategorized';
    if (!termsByCategory[cat]) termsByCategory[cat] = [];
    termsByCategory[cat].push(t.canonical_name);
  }

  const existingList = Object.entries(termsByCategory)
    .map(([cat, terms]) => `${cat}: ${terms.join(', ')}`)
    .join('\n');

  const prompt = `You are classifying vehicle feature terms for a UK car dealership system.

EXISTING CANONICAL TERMS (grouped by category):
${existingList}

UNKNOWN TERMS TO CLASSIFY:
${terms.map((t, i) => `${i + 1}. "${t}"`).join('\n')}

For each unknown term:
1. If it matches an existing canonical term above (same feature, different wording), map it to that canonical term
2. If it's a genuinely new feature not in the list above, propose a new canonical name with proper capitalisation and a category
3. If the term is a compound feature describing multiple things (e.g. "B&O Premium Audio System and Ford SYNC 3 Navigation"), map to the MOST IMPORTANT feature it describes

Categories: Technology, Comfort, Safety, Exterior, Interior, Performance, Convenience, EV/Charging

Return ONLY a JSON array:
[
  {"raw": "original term", "canonical": "Canonical Name", "category": "Category", "isNew": true/false}
]

Rules:
- "canonical" must use proper title case (e.g. "Apple CarPlay" not "apple carplay")
- Prefer mapping to existing terms over creating new ones
- Be generous with matching - "Sat Nav" and "Navigation" are the same feature
- Alloy wheel sizes (16", 17", 18" etc.) should all map to "Alloy Wheels"
- Vague marketing terms, badges, or cosmetic trims that don't describe a specific feature should use canonical "Cosmetic/Trim" with category "Interior" or "Exterior"

Return ONLY the JSON array, nothing else.`;

  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }]
    });

    // Calculate cost
    const cost = (
      (response.usage.input_tokens / 1000000) * HAIKU_PRICING.input +
      (response.usage.output_tokens / 1000000) * HAIKU_PRICING.output
    );

    budget.deductBudget(cost, `Feature classification (${terms.length} terms)`, 'ai-features');

    // Parse response
    const text = response.content[0]?.text || '[]';
    let results;
    try {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      results = JSON.parse(jsonMatch ? jsonMatch[0] : text);
    } catch (e) {
      console.log('   Feature AI: Failed to parse response, using raw terms');
      console.log('   Response was:', text.substring(0, 200));
      return terms.map(t => ({ raw: t, canonical: t, category: null }));
    }

    // Save ALL results to DB
    for (const r of results) {
      // If it's a new canonical term, create it
      if (r.isNew) {
        db.saveFeatureTerm(r.canonical, r.category);
      }
      // Save the synonym mapping
      db.saveFeatureSynonym(r.raw, r.canonical, 'ai', 0.9);
    }

    console.log(`   Feature AI: Classified ${results.length} terms (£${cost.toFixed(4)})`);
    return results;

  } catch (e) {
    console.error('   Feature AI error:', e.message);
    // Graceful degradation - return raw terms
    return terms.map(t => ({ raw: t, canonical: t, category: null }));
  }
}

/**
 * Compare two sets of normalized features.
 *
 * @param {Array<{name: string, category: string}>} ours
 * @param {Array<{name: string, category: string}>} theirs
 * @returns {{ weHaveTheyDont: Array, theyHaveWeDont: Array, shared: Array }}
 */
function compareFeatures(ours, theirs) {
  const ourNames = new Set(ours.map(f => f.name));
  const theirNames = new Set(theirs.map(f => f.name));

  const ourMap = new Map(ours.map(f => [f.name, f]));
  const theirMap = new Map(theirs.map(f => [f.name, f]));

  const weHaveTheyDont = [];
  const theyHaveWeDont = [];
  const shared = [];

  for (const name of ourNames) {
    if (theirNames.has(name)) {
      shared.push(ourMap.get(name));
    } else {
      weHaveTheyDont.push(ourMap.get(name));
    }
  }

  for (const name of theirNames) {
    if (!ourNames.has(name)) {
      theyHaveWeDont.push(theirMap.get(name));
    }
  }

  return { weHaveTheyDont, theyHaveWeDont, shared };
}

export {
  normalizeFeatures,
  compareFeatures,
  classifyWithAI,
  cleanTerm
};
