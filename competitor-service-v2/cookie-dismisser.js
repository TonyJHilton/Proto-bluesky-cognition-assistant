/**
 * Cookie-banner dismisser (v2) — lifted from CS Assistant
 * (services/cookie-dismisser.js) and converted from CommonJS to ESM.
 *
 * Strategy in order:
 *   1. Click accept-all via provider-specific selectors
 *   2. Fall back to role-based search for common accept-button text
 *   3. Nuke containers with CSS for the stubborn cases
 *
 * Returns true if a click appeared to succeed, false if we fell through
 * to the CSS nuke.
 */

const PROVIDER_SELECTORS = [
  // Cookiebot
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
  '#CybotCookiebotDialogBodyButtonAccept',
  '#CybotCookiebotDialogBodyLevelButtonAccept',
  // OneTrust
  '#onetrust-accept-btn-handler',
  '#accept-recommended-btn-handler',
  // TrustArc
  '#truste-consent-button',
  // CookieYes
  '.cky-btn-accept',
  "[data-cky-tag='accept-button']",
  // Quantcast
  ".qc-cmp2-summary-buttons button[mode='primary']",
  // Didomi
  '#didomi-notice-agree-button',
  // Evidon
  '._evidon-accept-button',
  // Sourcepoint (used by AutoTrader, BBC, etc) — banner is in an iframe
  // we handle iframe traversal further down
  "button[title='Accept All']",
  "button[aria-label='Accept All']",
  // Generic
  "button[id*='cookie'][id*='accept' i]",
  "button[class*='cookie'][class*='accept' i]",
  "button[id*='consent'][id*='accept' i]",
  "button[class*='consent'][class*='accept' i]",
];

const ACCEPT_BUTTON_TEXTS = [
  'Accept all', 'Accept All', 'Accept all cookies',
  'Accept', 'Agree', 'I agree', 'I accept',
  'Allow all', 'Allow All', 'Allow',
  'Got it', 'OK', 'Okay', 'Continue',
  'Yes, I agree', 'Confirm my choices',
];

const CSS_NUKE = `
  #CybotCookiebotDialog, #CybotCookiebotDialogBody,
  #onetrust-banner-sdk, #onetrust-consent-sdk, .onetrust-pc-dark-filter,
  #truste-consent-track, #truste-consent-content,
  .cky-consent-container, .cky-modal, .cky-overlay,
  .qc-cmp2-container,
  #didomi-host, #didomi-notice,
  ._evidon-barrier, ._evidon-banner,
  /* Sourcepoint (AutoTrader, BBC, etc) — iframe wrapper + overlay */
  div[id^="sp_message_container_"],
  iframe[id^="sp_message_iframe_"],
  div[class*="sp_veil"],
  /* Generic */
  [id*="cookie-banner" i], [class*="cookie-banner" i],
  [id*="cookie-consent" i], [class*="cookie-consent" i],
  [id*="consent-popup" i], [class*="consent-popup" i],
  [id*="cookie-notice" i], [class*="cookie-notice" i] {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
  /* Restore body scroll if a cookie banner had locked it */
  html, body { overflow: auto !important; }
`;

/**
 * Try every dismiss strategy across the main frame AND every iframe (Sourcepoint
 * etc serve their banners in cross-origin iframes that don't respond to a
 * page-level click). Always finishes with a CSS nuke so any banner that
 * appeared late is hidden in time for screenshots.
 */
async function dismissCookieBanner(page) {
  let clicked = false;
  const targets = [page, ...page.frames().filter(f => f !== page.mainFrame())];

  for (const target of targets) {
    if (await tryClickInTarget(target)) {
      clicked = true;
      // Don't break — there may be multiple banners (e.g. consent + signup popup)
    }
  }

  // Always CSS-nuke main frame as a safety net (handles late-loaded banners
  // and providers we don't have explicit selectors for).
  await page.addStyleTag({ content: CSS_NUKE }).catch(() => {});
  return clicked;
}

async function tryClickInTarget(target) {
  // 1. Provider-specific button clicks
  for (const sel of PROVIDER_SELECTORS) {
    try {
      const btn = await target.$(sel);
      if (btn) {
        const visible = await btn.isVisible().catch(() => false);
        if (visible) {
          await btn.click({ timeout: 1000 }).catch(() => {});
          if (target.waitForTimeout) await target.waitForTimeout(250).catch(() => {});
          return true;
        }
      }
    } catch { /* carry on */ }
  }

  // 2. Role-based text match (Playwright Locator API works on Page and Frame)
  if (target.getByRole) {
    for (const text of ACCEPT_BUTTON_TEXTS) {
      try {
        const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const locator = target.getByRole('button', { name: new RegExp(`^\\s*${escaped}\\s*$`, 'i') }).first();
        const count = await locator.count().catch(() => 0);
        if (count > 0 && (await locator.isVisible().catch(() => false))) {
          await locator.click({ timeout: 1000 }).catch(() => {});
          if (target.waitForTimeout) await target.waitForTimeout(250).catch(() => {});
          return true;
        }
      } catch { /* carry on */ }
    }
  }

  return false;
}

export { dismissCookieBanner };
