/**
 * Pick the variable training set for a given cycle (10 random Sherwoods cars
 * not in the fixed or test sets). Writes ids to stdout, comma-separated.
 *
 * Usage:
 *   node overnight-pick-variable.js --cycle=1 [--seed=N]
 *
 * Updates overnight-sets/variable-history.json with the chosen ids.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SETS_DIR = path.join(__dirname, 'overnight-sets');

const args = parseArgs(process.argv.slice(2));
const CYCLE = Number(args.cycle || 0);
const COUNT = Number(args.count || 10);
const SEED = args.seed ? Number(args.seed) : (Date.now() & 0xffffffff);

if (!CYCLE) {
  console.error('Usage: --cycle=N [--count=10] [--seed=N]');
  process.exit(1);
}

async function main() {
  const fixed = JSON.parse(fs.readFileSync(path.join(SETS_DIR, 'fixed.json'), 'utf-8'));
  const test = JSON.parse(fs.readFileSync(path.join(SETS_DIR, 'test.json'), 'utf-8'));
  const history = JSON.parse(fs.readFileSync(path.join(SETS_DIR, 'variable-history.json'), 'utf-8'));

  const reservedIds = new Set([...fixed.stockIds, ...test.stockIds]);

  // Fetch all active Sherwoods vehicles
  const res = await fetch('http://localhost:3000/api/vehicles/search?lifecycleState=Active&apiKeySource=sherwoods&limit=500');
  const data = await res.json();
  const all = (data.data || []).filter((v) => !reservedIds.has(String(v.stock_id)));

  // Seeded shuffle (mulberry32)
  const rng = mulberry32(SEED);
  const shuffled = [...all].sort(() => rng() - 0.5);
  const picked = shuffled.slice(0, COUNT);

  // Update history
  history.cyclesUsed = history.cyclesUsed.filter((c) => c.cycle !== CYCLE);
  history.cyclesUsed.push({
    cycle: CYCLE,
    seed: SEED,
    pickedAt: new Date().toISOString(),
    stockIds: picked.map((v) => String(v.stock_id)),
    labels: Object.fromEntries(picked.map((v) => [String(v.stock_id), `${v.manufacturer} ${v.model} — ${v.body_type || '?'} ${v.fuel_type || '?'}`])),
  });
  fs.writeFileSync(path.join(SETS_DIR, 'variable-history.json'), JSON.stringify(history, null, 2));

  // Comma-separated ids to stdout (consumed by the orchestrator)
  process.stdout.write(picked.map((v) => v.stock_id).join(','));
}

function mulberry32(seed) {
  let a = seed;
  return function () {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

main().catch((e) => {
  console.error('FATAL:', e);
  process.exit(1);
});
