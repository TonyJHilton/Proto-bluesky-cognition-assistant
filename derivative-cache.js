/**
 * Derivative-similarity cache (v2).
 *
 * Mirrors the feature-service "classify once, cache forever" pattern. For
 * each (make, model, ourDerivative, theirDerivative) tuple we ask Haiku
 * once whether the trims are comparable and store the verdict so subsequent
 * runs are free.
 *
 * Verdicts:
 *   - "match"   : same trim/version, fully comparable
 *   - "similar" : different trim names but in the same tier (e.g. ST-Line X vs ST-Line Vignale)
 *   - "reject"  : meaningfully different (e.g. base Polo vs GTI)
 */

import Anthropic from '@anthropic-ai/sdk';
import * as db from './database.js';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Haiku 4.5 pricing per million tokens (GBP — same shape as v1)
const PRICING = { input: 0.64, output: 3.20 };

/**
 * Classify a single (their derivative) against our derivative.
 * Returns { verdict, reasoning, costGbp, fromCache }
 */
async function classifyDerivative(make, model, ourDerivative, theirDerivative) {
  const cached = db.getDerivativeVerdict(make, model, ourDerivative, theirDerivative);
  if (cached) {
    return { ...cached, costGbp: 0, fromCache: true };
  }

  const prompt = `You compare car trim/derivative names to decide if two listings are realistically comparable.

Make: ${make}
Model: ${model}

OUR vehicle derivative: "${ourDerivative}"
COMPETITOR derivative: "${theirDerivative}"

Reply with ONE word verdict followed by a colon and a short reason (max 15 words):
- "match"   : same or near-identical trim
- "similar" : different trim names but the same broad equipment tier (engine size, sport pack vs sport pack X, etc.)
- "reject"  : meaningfully different — different generation, very different equipment level, different body style, base vs hot hatch

Examples:
"ST-Line X" vs "ST-Line Vignale" → similar: ST-Line family, slight equipment difference
"GTI" vs "Match SE" → reject: hot hatch vs base trim
"M Sport" vs "M Sport Pro Edition" → similar: M Sport family
"Titanium" vs "Titanium" → match: identical trim

Format: verdict: reason`;

  const response = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 80,
    messages: [{ role: 'user', content: prompt }],
  });

  const costGbp =
    (response.usage.input_tokens / 1_000_000) * PRICING.input +
    (response.usage.output_tokens / 1_000_000) * PRICING.output;
  console.log(
    `💰 AI Cost: £${costGbp.toFixed(4)} | Haiku | Derivative match (${ourDerivative} vs ${theirDerivative}) | ${response.usage.input_tokens.toLocaleString()} in / ${response.usage.output_tokens.toLocaleString()} out tokens`
  );

  const text = (response.content[0]?.text || '').trim();
  const lower = text.toLowerCase();
  let verdict = 'reject';
  if (lower.startsWith('match')) verdict = 'match';
  else if (lower.startsWith('similar')) verdict = 'similar';
  else if (lower.startsWith('reject')) verdict = 'reject';

  // Reasoning is everything after the first colon, or the whole text.
  const colonIdx = text.indexOf(':');
  const reasoning = (colonIdx > -1 ? text.slice(colonIdx + 1) : text).trim().slice(0, 200);

  db.saveDerivativeVerdict(make, model, ourDerivative, theirDerivative, verdict, reasoning);

  return { verdict, reasoning, costGbp, fromCache: false };
}

export { classifyDerivative };
