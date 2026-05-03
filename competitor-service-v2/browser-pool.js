/**
 * Shared Playwright launch helper (v2) — single place to configure stealth
 * and optional proxy support. Lifted from CS Assistant
 * (services/browser-pool.js) and converted from CommonJS to ESM.
 *
 * All v2 scrapers use this instead of importing playwright directly.
 */

import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

// Apply stealth plugin (fingerprint randomisation, WebGL, timezone, etc.)
chromium.use(StealthPlugin());

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
];

function randomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

/**
 * Launch a browser with stealth + optional proxy.
 */
async function launchBrowser(options = {}) {
  const launchOptions = {
    headless: options.headless !== false,
  };

  const proxyServer = options.proxy || process.env.PROXY_SERVER;
  if (proxyServer) {
    launchOptions.proxy = {
      server: proxyServer,
      username: process.env.PROXY_USERNAME || undefined,
      password: process.env.PROXY_PASSWORD || undefined,
    };
  }

  return chromium.launch(launchOptions);
}

/**
 * Create a browser context with randomised user agent.
 */
async function createContext(browser, options = {}) {
  return browser.newContext({
    userAgent: options.userAgent || randomUserAgent(),
    viewport: options.viewport || { width: 1440, height: 900 },
    locale: options.locale || 'en-GB',
    timezoneId: options.timezoneId || 'Europe/London',
  });
}

/**
 * Launch browser + create context in one call (convenience).
 */
async function launchWithContext(options = {}) {
  const browser = await launchBrowser(options);
  const context = await createContext(browser, options);
  return { browser, context };
}

export { launchBrowser, createContext, launchWithContext, randomUserAgent };
