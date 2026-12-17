// Captures a running page: element tree, screenshots, icons and images, hover and focus styles.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs, fail, readJson, writeJson, launch, newContext, settle, looksLikeLogin, elementAt } from './lib.mjs';
import { extractPage } from './extract.mjs';

const a = parseArgs();
if (!a.url) fail(`usage: node capture.mjs --url <url> --out <dir>
  [--selector <css>] [--widths 375,768,1440] [--auth ../auth.json] [--states states.json]
  [--wait-for <css>] [--wait <ms>] [--mask "<css>;<css>"] [--max-nodes 6000]
  [--dark] [--insecure] [--no-interactions] [--allow-login-page]`);
const out = path.resolve(a.out || 'capture');
const widths = String(a.widths || '375,768,1440').split(',').map(Number).filter((n) => n > 0).sort((x, y) => x - y);
if (!widths.length) fail('--widths needs numbers, for example 375,768,1440');
const mask = a.mask ? String(a.mask).split(';').map((s) => s.trim()).filter(Boolean) : [];
const states = [{ name: 'default', steps: [] }, ...(a.states ? readJson(a.states) : [])];
for (const s of states) if (!/^[\w-]+$/.test(s.name || '')) fail('every state needs a name made of letters, digits, - or _');

const browser = await launch();
const ctx = await newContext(browser, { auth: a.auth, insecure: a.insecure, width: widths.at(-1), dark: a.dark });
const page = await ctx.newPage();
const assets = new Map();
const warnings = new Set();
const summary = { url: null, selector: a.selector || null, widths, states: [], capturedAt: new Date().toISOString() };
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });

async function open() {
  let res;
  try { res = await page.goto(a.url, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
  catch (e) { fail(`could not open ${a.url}: ${e.message.split('\n')[0]}\nCheck that the app is running and reachable from this machine (VPN, port).`); }
  if (res && res.status() >= 400) fail(`${a.url} answered with HTTP ${res.status()}.`, 2);
  await settle(page, { wait: a.wait, waitFor: a['wait-for'] });
  if (!a['allow-login-page'] && await looksLikeLogin(page)) {
    await browser.close();
    fail('the page shows a password box, so this is probably the sign-in page and not the app.\nRun login.mjs and pass --auth, or add --allow-login-page if the sign-in page is what you want.', 3);
  }
}

async function runSteps(steps) {
  for (const s of steps || []) {
    if (s.click) await page.locator(s.click).first().click({ timeout: 10000 });
    else if (s.hover) await page.locator(s.hover).first().hover({ timeout: 10000 });
    else if (s.focus) await page.locator(s.focus).first().focus({ timeout: 10000 });
    else if (s.fill) await page.locator(s.fill).first().fill(String(s.value ?? ''), { timeout: 10000 });
    else if (s.press) await page.keyboard.press(s.press);
    else if (s.waitFor) await page.waitForSelector(s.waitFor, { timeout: 15000 });
    else if (s.wait) await page.waitForTimeout(Number(s.wait));
    else fail(`unknown step ${JSON.stringify(s)}. Use click, hover, focus, fill + value, press, waitFor or wait.`);
  }
  await page.waitForTimeout(400);
}

const slug = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const names = new Set();
const unique = (base, ext) => { let n = `${base}.${ext}`; for (let i = 2; names.has(n); i++) n = `${base}-${i}.${ext}`; names.add(n); return n; };
const EXT = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/x-icon': 'ico' };

async function shoot(p, file) {
  const h = await page.evaluateHandle(elementAt, p);
  const el = h.asElement();
  if (!el) return false;
  try { await el.screenshot({ path: file, timeout: 5000, animations: 'disabled' }); return true; } catch { return false; }
}

// The same icon appears at several widths and states: one file per distinct content.
async function saveAssets(list) {
  const ids = {};
  for (const x of list) {
    let buf, ext = 'svg';
    if (x.svg) buf = Buffer.from(x.svg);
    else if (x.url) {
      try {
        if (x.url.startsWith('data:')) {
          const [, type, b64, data] = x.url.match(/^data:([^;,]*)[^,]*?(;base64)?,(.*)$/s);
          buf = b64 ? Buffer.from(data, 'base64') : Buffer.from(decodeURIComponent(data)); ext = EXT[type] || 'bin';
        } else {
          const u = new URL(x.url, page.url()).href;
          if (u.startsWith('blob:')) throw new Error('a blob: URL');
          const r = await ctx.request.get(u, { timeout: 15000 });
          if (!r.ok()) throw new Error(`HTTP ${r.status()}`);
          buf = await r.body();
          ext = EXT[(r.headers()['content-type'] || '').split(';')[0]] || slug(path.extname(new URL(u).pathname)) || 'bin';
        }
      } catch (e) { warnings.add(`Could not download an image (${x.url.slice(0, 80).split('?')[0]}): ${e.message.split('\n')[0]}`); }
    }
    const key = buf ? crypto.createHash('sha1').update(buf).digest('hex') : x.shot !== undefined ? `${x.kind}:${x.font || ''}:${x.codepoint || x.hint?.name || x.shot}` : `missing:${x.url}`;
    if (!assets.has(key)) {
      const hinted = x.hint?.name || (x.url && !x.url.startsWith('data:') ? path.basename(new URL(x.url, page.url()).pathname).replace(/\.\w+$/, '') : '');
      const base = slug(hinted || `${x.kind}-${assets.size + 1}`) || `${x.kind}-${assets.size + 1}`;
      const rec = { id: `a${assets.size + 1}`, kind: x.kind, size: x.size, hint: x.hint, font: x.font, codepoint: x.codepoint, uses: 0 };
      if (buf) { rec.file = `assets/${unique(base, ext)}`; fs.writeFileSync(path.join(out, rec.file), buf); }
      else if (x.shot !== undefined) { const f = `assets/${unique(base, 'png')}`; if (await shoot(x.shot, path.join(out, f))) rec.file = f; }
      assets.set(key, rec);
    }
    const rec = assets.get(key);
    rec.uses = Math.max(rec.uses, x.uses);
    ids[x.id] = rec.id;
  }
  return ids;
}

function relink(n, ids) {
  if (n.asset) n.asset = ids[n.asset];
  for (const k of ['before', 'after']) if (n[k]?.asset) n[k].asset = ids[n[k].asset];
  n.children?.forEach((c) => relink(c, ids));
}

// Hover and focus styles for each distinct control. Nothing is clicked.
async function interactions(tree) {
  const seen = new Set();
  const picks = [];
  (function walk(n) {
    if (['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio', 'switch', 'textbox', 'searchbox', 'combobox', 'option'].includes(n.role) && !('disabled' in (n.attrs || {})) && !n.screenReaderOnly) {
      const s = n.style;
      const key = [n.tag, n.role, s['background-color'], s.color, s['font-size'], s['border-top'], s['padding-left'], s['border-top-left-radius'], n.class?.split(' ')[0]].join('|');
      if (!seen.has(key)) { seen.add(key); picks.push(n.path); }
    }
    n.children?.forEach(walk);
  })(tree);
  if (picks.length > 60) warnings.add(`Hover and focus were checked for the first 60 of ${picks.length} different controls.`);
  // An adopted stylesheet works even when the app's security policy blocks injected styles.
  await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('*,*::before,*::after{transition:none!important;animation:none!important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; });
  const read = (h) => h.evaluate((el) => {
    const cs = getComputedStyle(el), o = {};
    for (const k of ['color', 'background-color', 'background-image', 'border-top-color', 'border-bottom-color', 'box-shadow', 'outline', 'opacity', 'transform', 'text-decoration-line', 'filter']) o[k] = cs.getPropertyValue(k);
    if (cs.outlineStyle === 'none') o.outline = 'none';
    return o;
  }).catch(() => null);
  const diff = (x, y) => { const d = {}; if (x && y) for (const k in x) if (x[k] !== y[k] && !(k.startsWith('border') && x.color !== y.color && y[k] === y.color)) d[k] = [x[k], y[k]]; return Object.keys(d).length ? d : undefined; };
  const result = [];
  for (const p of picks.slice(0, 60)) {
    const el = (await page.evaluateHandle(elementAt, p)).asElement();
    if (!el) continue;
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.activeElement?.blur?.());
    const rest = await read(el);
    let hover, focus;
    try { await el.hover({ timeout: 1500 }); hover = diff(rest, await read(el)); } catch { /* covered or off screen */ }
    await page.mouse.move(0, 0);
    await page.keyboard.press('Shift'); // makes the browser treat the next focus as a keyboard focus
    try { await el.focus(); focus = diff(rest, await read(el)); } catch { /* not focusable */ }
    result.push({ path: p, hover, focus });
  }
  await page.evaluate(() => document.activeElement?.blur?.());
  return result;
}

for (const state of states) {
  await page.setViewportSize({ width: widths.at(-1), height: 900 });
  await open();
  if (!summary.url) { const u = new URL(page.url()); summary.url = u.origin + u.pathname; }
  const want = state.widths ? widths.filter((w) => state.widths.includes(w)) : state.name === 'default' ? widths : [widths.at(-1)];
  const rec = { name: state.name, widths: [] };
  const dir = path.join(out, state.name);
  let opened = true;
  for (const w of [...want].reverse()) {
    await page.setViewportSize({ width: w, height: w < 600 ? 812 : 900 });
    await page.waitForTimeout(350);
    if (state.steps?.length) {
      // A resize often closes menus and dialogs, so each width starts from a fresh page.
      if (!opened) await open();
      opened = false;
      try { await runSteps(state.steps); } catch (e) { warnings.add(`State "${state.name}" at ${w}px: ${e.message.split('\n')[0]}`); continue; }
    }
    const data = await page.evaluate(extractPage, { selector: a.selector, mask, maxNodes: Number(a['max-nodes'] || 6000) });
    if (data.error) { warnings.add(`${state.name} at ${w}px: ${data.error}`); continue; }
    const ids = await saveAssets(data.assets);
    relink(data.tree, ids);
    delete data.assets;
    data.warnings.forEach((x) => warnings.add(x));
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, `${w}.png`), fullPage: true, animations: 'disabled', mask: mask.map((m) => page.locator(m)), maskColor: '#c9c9c9' });
    if (state.name === 'default' && w === widths.at(-1) && !a['no-interactions']) {
      data.interactions = await interactions(data.tree);
      await open(); // start clean again for the remaining widths
    }
    writeJson(path.join(dir, `${w}.json`), data);
    rec.widths.unshift(w);
    console.log(`${state.name} ${w}px: ${data.count} elements`);
  }
  if (rec.widths.length) summary.states.push(rec);
}
await browser.close();
writeJson(path.join(out, 'assets.json'), [...assets.values()]);
summary.warnings = [...warnings];
writeJson(path.join(out, 'capture.json'), summary);
console.log(`Assets: ${assets.size}`);
for (const w of warnings) console.log(`Note: ${w}`);
if (!summary.states.length) fail('nothing was captured.');
console.log(`Saved to ${out}`);
