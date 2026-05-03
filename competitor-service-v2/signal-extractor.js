/**
 * Generic page-signal extractor (v2).
 *
 * Replaces v1's 100+ hardcoded regex feature patterns. Instead of trying to
 * extract specific features with brittle selectors, we grab a structured
 * snapshot of what's on the page and let Claude (Sonnet) read it semantically
 * later in the pipeline.
 *
 * Output is a small JSON object with:
 *   - title: canonical h1 / page title
 *   - jsonLd: any JSON-LD blocks of @type Vehicle/Product (most accurate spec)
 *   - bodyText: visible main-content text, capped at MAX_TEXT chars
 *   - keyValuePairs: dt/dd, table rows, and "Label: value" pairs found in spec sections
 *   - imageCount: number of distinct gallery images
 *   - meta: meta description, og:title, og:description
 */

const MAX_TEXT = 12000;

/**
 * Run inside the browser to harvest signals. Returns a plain JSON object.
 */
async function extractSignals(page) {
  return page.evaluate((MAX) => {
    const out = {
      title: null,
      jsonLd: [],
      bodyText: '',
      keyValuePairs: [],
      imageCount: 0,
      meta: {},
    };

    // Title
    const h1 = document.querySelector('h1');
    out.title = (h1 ? h1.innerText : document.title || '').trim().slice(0, 300);

    // Meta tags
    const get = (sel) => {
      const el = document.querySelector(sel);
      return el ? (el.getAttribute('content') || '').trim() : null;
    };
    out.meta.description = get('meta[name="description"]');
    out.meta.ogTitle = get('meta[property="og:title"]');
    out.meta.ogDescription = get('meta[property="og:description"]');

    // JSON-LD blocks (often contain structured Vehicle data)
    const ldNodes = document.querySelectorAll('script[type="application/ld+json"]');
    for (const node of ldNodes) {
      try {
        const data = JSON.parse(node.textContent);
        const items = Array.isArray(data) ? data : [data];
        for (const item of items) {
          const type = item['@type'];
          if (!type) continue;
          const types = Array.isArray(type) ? type : [type];
          if (types.some((t) => /Vehicle|Car|Product/i.test(t))) {
            // Strip noise — keep only own fields, no nested arrays of breadcrumbs etc.
            const slim = {};
            for (const k of Object.keys(item)) {
              const v = item[k];
              if (v === null || v === undefined) continue;
              if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
                slim[k] = v;
              } else if (typeof v === 'object' && !Array.isArray(v)) {
                // One level deep only
                slim[k] = v;
              }
            }
            out.jsonLd.push(slim);
          }
        }
      } catch {
        /* ignore */
      }
    }

    // Key/value pairs from <dt>/<dd>
    const dts = document.querySelectorAll('dl dt');
    for (const dt of dts) {
      const dd = dt.nextElementSibling;
      if (dd && dd.tagName === 'DD') {
        const k = (dt.innerText || '').trim();
        const v = (dd.innerText || '').trim();
        if (k && v && k.length < 80 && v.length < 200) {
          out.keyValuePairs.push({ k, v });
        }
      }
    }

    // Key/value pairs from spec tables
    const trs = document.querySelectorAll('table tr');
    for (const tr of trs) {
      const cells = tr.querySelectorAll('th, td');
      if (cells.length === 2) {
        const k = (cells[0].innerText || '').trim();
        const v = (cells[1].innerText || '').trim();
        if (k && v && k.length < 80 && v.length < 200) {
          out.keyValuePairs.push({ k, v });
        }
      }
    }

    // Image count: count <img> in galleries / image grids (avoid icons)
    const imgs = document.querySelectorAll('img');
    let count = 0;
    const seen = new Set();
    for (const img of imgs) {
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      const src = img.currentSrc || img.src || '';
      if (!src || seen.has(src)) continue;
      // Filter out tiny icons and non-photo content
      if (w < 200 || h < 150) continue;
      seen.add(src);
      count++;
    }
    out.imageCount = count;

    // Visible body text — strip nav/header/footer/script/style first
    const clone = document.body.cloneNode(true);
    const removeSel = 'script, style, noscript, nav, header, footer, aside, iframe, svg';
    for (const el of clone.querySelectorAll(removeSel)) el.remove();
    let text = clone.innerText || '';
    text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    out.bodyText = text.slice(0, MAX);

    return out;
  }, MAX_TEXT);
}

export { extractSignals, MAX_TEXT };
