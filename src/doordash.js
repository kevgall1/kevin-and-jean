const { chromium } = require('playwright');

const SCRAPE_TIMEOUT_MS = 25000;
const USER_DATA_DIR = process.env.DOORDASH_BROWSER_PROFILE_PATH || undefined;

/**
 * Scrape one DoorDash group order URL for display names of people who have ordered.
 * Returns a list of strings (names). If the page structure is unknown or requires login,
 * returns []. Update the selectors below if DoorDash changes their DOM.
 * @param {string} url
 * @returns {Promise<string[]>}
 */
async function scrapeOrderedNamesFromUrl(url) {
  let browser;
  let context;
  try {
    if (USER_DATA_DIR) {
      context = await chromium.launchPersistentContext(USER_DATA_DIR, {
        headless: true,
        viewport: { width: 1280, height: 720 },
      });
    } else {
      browser = await chromium.launch({ headless: true });
      context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        viewport: { width: 1280, height: 720 },
      });
    }
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: SCRAPE_TIMEOUT_MS });
    await page.waitForTimeout(3000);

    const names = await page.evaluate(() => {
      const out = new Set();
      const text = document.body.innerText || '';

      // Strategy 1: look for elements that might be participant names (common patterns)
      const selectors = [
        '[data-testid*="member"]',
        '[data-testid*="participant"]',
        '[data-testid*="order"]',
        '[class*="MemberName"]',
        '[class*="ParticipantName"]',
        '[class*="orderer"]',
        'span[class*="name"]',
      ];
      for (const sel of selectors) {
        try {
          document.querySelectorAll(sel).forEach((el) => {
            const t = (el.textContent || '').trim();
            if (t && t.length > 1 && t.length < 80 && !/^\d+$/.test(t) && !t.includes('$')) {
              out.add(t);
            }
          });
        } catch (_) {}
      }

      // Strategy 2: lines that look like "Name" or "Name added" / "Name ordered"
      const lines = text.split(/\n/).map((s) => s.trim()).filter(Boolean);
      for (const line of lines) {
        const lower = line.toLowerCase();
        if (
          (lower.includes('added') || lower.includes('ordered') || lower.includes('placed')) &&
          line.length < 60
        ) {
          const name = line.replace(/\s*(added|ordered|placed).*$/i, '').trim();
          if (name.length > 0 && name.length < 50) out.add(name);
        }
      }

      return Array.from(out);
    });

    if (browser) await browser.close();
    else if (context) await context.close();
    return names.filter((n) => n.length > 0);
  } catch (err) {
    console.error('[doordash] scrape failed for', url, err.message);
    if (browser) await browser.close().catch(() => {});
    if (context && !browser) await context.close().catch(() => {});
    return [];
  }
}

/**
 * Scrape all URLs and return the union of names (person has ordered if on any link).
 * @param {string[]} urls
 * @returns {Promise<string[]>}
 */
async function scrapeAllAndUnion(urls) {
  if (!urls || urls.length === 0) return [];
  const allNames = new Set();
  for (const url of urls) {
    const names = await scrapeOrderedNamesFromUrl(url);
    names.forEach((n) => allNames.add(n));
  }
  return Array.from(allNames);
}

module.exports = {
  scrapeOrderedNamesFromUrl,
  scrapeAllAndUnion,
};
