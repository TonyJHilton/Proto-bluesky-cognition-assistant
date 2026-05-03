/**
 * Overnight extraction batcher.
 *
 * Runs `node extract-for-verification.js --stockId=X` sequentially for each
 * id in a list, with a brief pause between cars to be polite to AT.
 *
 * Usage:
 *   node overnight-extract-batch.js --ids=A,B,C --outDir=verification-pending/cycle-1/fixed
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const args = parseArgs(process.argv.slice(2));
const IDS = (args.ids || '').split(',').map(s => s.trim()).filter(Boolean);
const OUT_DIR = args.outDir;
const PAUSE_MS = Number(args.pauseMs || 8000);

if (!IDS.length || !OUT_DIR) {
  console.error('Usage: node overnight-extract-batch.js --ids=A,B,C --outDir=path');
  process.exit(1);
}

if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  log(`Batch extraction: ${IDS.length} cars → ${OUT_DIR}`);
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < IDS.length; i++) {
    const id = IDS[i];
    log(`[${i + 1}/${IDS.length}] Extracting #${id}`);
    const ok = await runExtract(id);
    if (ok) {
      // Move the JSON from verification-pending/<id>.json into outDir/<id>.json
      const src = path.join(__dirname, 'verification-pending', `${id}.json`);
      const dest = path.join(OUT_DIR, `${id}.json`);
      try {
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
          fs.unlinkSync(src);
          succeeded++;
        } else {
          log(`  WARN: no JSON output found for #${id} at ${src}`);
          failed++;
        }
      } catch (e) {
        log(`  ERROR moving JSON for #${id}: ${e.message}`);
        failed++;
      }
    } else {
      failed++;
    }

    if (i < IDS.length - 1) {
      log(`  pause ${PAUSE_MS / 1000}s`);
      await sleep(PAUSE_MS);
    }
  }

  log(`Done. ${succeeded} succeeded, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

function runExtract(id) {
  return new Promise((resolve) => {
    const proc = spawn('node', ['extract-for-verification.js', `--stockId=${id}`], {
      cwd: __dirname,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let lastLog = '';
    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      // Only emit final-line per car to keep noise down
      const lines = text.split('\n').filter(Boolean);
      if (lines.length) lastLog = lines[lines.length - 1];
    });
    proc.stderr.on('data', (chunk) => process.stderr.write(chunk));
    proc.on('exit', (code) => {
      if (code === 0) {
        log(`  ${lastLog.slice(0, 120)}`);
        resolve(true);
      } else {
        log(`  EXTRACT FAILED for #${id} (exit ${code})`);
        resolve(false);
      }
    });
    proc.on('error', (e) => {
      log(`  EXTRACT ERROR for #${id}: ${e.message}`);
      resolve(false);
    });
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function log(msg) { console.log(`[${new Date().toLocaleTimeString()}] ${msg}`); }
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
