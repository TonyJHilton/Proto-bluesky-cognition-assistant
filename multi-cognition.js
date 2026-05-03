/**
 * Multi-key Cognition factory (v2).
 *
 * v1 used a single COGNITION_API_KEY. v2 supports multiple dealer orgs by
 * adding extra env vars like COGNITION_API_KEY_SHERWOODS. Each present key
 * is paired with the shared COGNITION_API_URL into its own CognitionAPI
 * client. Absent keys are silently omitted, so v1's single-key behaviour
 * still works if no extras are configured.
 *
 * To add a new dealer: add a new entry to KEY_SOURCES and set the matching
 * env var. No other code changes required.
 */

import CognitionAPI from './cognition-api.js';

// Each entry: { source: short tag stored on dealerships.api_key_source, env: env var name }
const KEY_SOURCES = [
  { source: 'cognition', env: 'COGNITION_API_KEY' },
  { source: 'sherwoods', env: 'COGNITION_API_KEY_SHERWOODS' },
];

/**
 * Returns an array of { source, client } for every configured API key.
 * Throws if no keys are configured at all.
 */
function getApiClients() {
  const baseUrl = process.env.COGNITION_API_URL;
  if (!baseUrl) {
    throw new Error('COGNITION_API_URL is not set');
  }

  const clients = [];
  for (const { source, env } of KEY_SOURCES) {
    const key = process.env[env];
    if (key && key.trim()) {
      clients.push({ source, client: new CognitionAPI(baseUrl, key.trim()) });
    }
  }

  if (!clients.length) {
    throw new Error('No Cognition API keys configured (set COGNITION_API_KEY at minimum)');
  }
  return clients;
}

export { getApiClients, KEY_SOURCES };
