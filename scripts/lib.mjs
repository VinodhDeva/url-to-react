import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) out[a.slice(2, eq)] = a.slice(eq + 1);
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) out[a.slice(2)] = argv[++i];
    else out[a.slice(2)] = true;
  }
  return out;
}

export function fail(msg, code = 1) { console.error(`Error: ${msg}`); process.exit(code); }

export function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { fail(`could not read ${f}: ${e.message}`); }
}

export function writeJson(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(data, null, 1));
}

/** Playwright's own Chromium, falling back to an installed Google Chrome. */
export async function launch({ headed = false } = {}) {
  try { return await chromium.launch({ headless: !headed }); }
  catch (e) {
    try { return await chromium.launch({ headless: !headed, channel: 'chrome' }); } catch { throw e; }
  }
}

/** Context with the sign-in saved by login.mjs, including sessionStorage, which Playwright leaves out. */
export async function newContext(browser, { auth, insecure, width = 1440, height = 900, dark } = {}) {
  const saved = auth ? readJson(auth) : null;
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    ignoreHTTPSErrors: !!insecure,
    colorScheme: dark ? 'dark' : 'light',
    storageState: saved?.storageState,
  });
  if (saved?.sessionStorage) {
    await ctx.addInitScript((all) => {
      const mine = all[location.origin];
      if (!mine) return;
      for (const [k, v] of Object.entries(mine)) if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, v);
    }, saved.sessionStorage);
  }
  return ctx;
}

/** Wait until the page has stopped loading, then scroll through it so lazy content appears. */
export async function settle(page, { wait = 0, waitFor } = {}) {
  await page.waitForLoadState('load').catch(() => {});
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 30000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    const step = Math.max(300, innerHeight * 0.8);
    for (let y = 0, n = 0; y < document.documentElement.scrollHeight && n < 40; y += step, n++) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    scrollTo(0, 0);
  });
  await page.waitForTimeout(200 + Number(wait || 0));
}

export async function looksLikeLogin(page) {
  return page.evaluate(() => [...document.querySelectorAll('input[type=password]')].some((i) => i.getClientRects().length > 0));
}

/** Runs inside the page: resolves a capture path such as "0.2.s.1" to its element. */
export function elementAt(p) {
  let el = document.body;
  if (p === '') return el;
  for (const part of p.split('.')) {
    el = part === 's' ? el?.shadowRoot : el?.children[Number(part)];
    if (!el) return null;
  }
  return el;
}
