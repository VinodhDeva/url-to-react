// Compares a rebuilt component with the captured original: pixels, and text by text styles and positions.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { parseArgs, fail, readJson, writeJson, launch, newContext, settle } from './lib.mjs';
import { extractPage } from './extract.mjs';

const a = parseArgs();
if (!a.capture || !a.url) fail(`usage: node compare.mjs --capture <dir> --url <page showing the new component>
  [--path <path in the capture>] [--selector <css of the new component>] [--widths 375,1440]
  [--state default] [--states states.json] [--out compare] [--auth file] [--insecure] [--dark] [--wait <ms>] [--max-diff 2]`);
const dir = path.resolve(a.capture);
const out = path.resolve(a.out || path.join(dir, 'compare'));
const cap = readJson(path.join(dir, 'capture.json'));
const state = cap.states.find((s) => s.name === (a.state || 'default')) || fail(`no captured state called ${a.state}`);
const widths = a.widths ? String(a.widths).split(',').map(Number) : state.widths;
fs.mkdirSync(out, { recursive: true });

const texts = (t) => { const m = []; (function w(n, inh) { if (n.tag === '#text') { m.push({ text: n.text, box: n.box, s: inh }); return; } const s = { ...inh }; for (const k of ['color', 'font-size', 'font-weight', 'line-height', 'font-family', 'text-transform', 'letter-spacing']) if (n.style[k]) s[k] = n.style[k]; if (n.text) m.push({ text: n.text, box: n.textBox || n.box, s }); n.children?.forEach((c) => w(c, s)); })(t, {}); return m; };
const find = (n, p) => (n.path === p ? n : n.children?.map((c) => find(c, p)).find(Boolean));
// Text styles inherited from above the chosen element are needed to compare like with like.
function inheritedFor(tree, p) { const s = {}; (function w(n, acc) { const me = { ...acc, ...n.style }; if (n.path === p) { Object.assign(s, me); return true; } return n.children?.some((c) => c.style && w(c, me)); })(tree, {}); return s; }

const browser = await launch();
const ctx = await newContext(browser, { auth: a.auth, insecure: a.insecure, width: widths.at(-1), dark: a.dark });
const page = await ctx.newPage();
const steps = a.states ? readJson(a.states).find((s) => s.name === state.name)?.steps || [] : [];
const results = [];
for (const w of widths) {
  if (!state.widths.includes(w)) fail(`the capture has no ${w}px. Available: ${state.widths.join(', ')}`);
  const orig = readJson(path.join(dir, state.name, `${w}.json`));
  const p = a.path === undefined ? orig.tree.path : String(a.path);
  const node = find(orig.tree, p);
  if (!node) { results.push({ width: w, skipped: `the original does not show ${p} at this width` }); continue; }
  node.style = inheritedFor(orig.tree, p);

  await page.setViewportSize({ width: w, height: w < 600 ? 812 : 900 });
  await page.goto(a.url, { waitUntil: 'domcontentloaded' }).catch((e) => fail(`could not open ${a.url}: ${e.message.split('\n')[0]}`));
  await settle(page, { wait: a.wait });
  for (const s of steps) { if (s.click) await page.locator(s.click).first().click(); else if (s.press) await page.keyboard.press(s.press); else if (s.waitFor) await page.waitForSelector(s.waitFor); else if (s.wait) await page.waitForTimeout(s.wait); }
  const mine = await page.evaluate(extractPage, { selector: a.selector });
  if (mine.error) fail(mine.error);
  const shot = PNG.sync.read(await page.screenshot({ fullPage: true, animations: 'disabled' }));
  const full = PNG.sync.read(fs.readFileSync(path.join(dir, state.name, `${w}.png`)));
  const crop = (src, [x, y, cw, ch], W, H) => { const o = new PNG({ width: W, height: H, fill: true }); o.data.fill(255); const X = Math.max(0, Math.round(x)), Y = Math.max(0, Math.round(y)); const ww = Math.min(Math.round(cw), src.width - X, W), hh = Math.min(Math.round(ch), src.height - Y, H); if (ww > 0 && hh > 0) PNG.bitblt(src, o, X, Y, ww, hh, 0, 0); return o; };
  const A = node.box, B = mine.tree.box;
  const W = Math.round(Math.max(A[2], B[2])), H = Math.round(Math.max(A[3], B[3]));
  const x = crop(full, A, W, H), y = crop(shot, B, W, H), d = new PNG({ width: W, height: H });
  const bad = pixelmatch(x.data, y.data, d.data, W, H, { threshold: 0.12 });
  const side = new PNG({ width: W * 3 + 40, height: H }); side.data.fill(230);
  [x, y, d].forEach((im, i) => PNG.bitblt(im, side, 0, 0, W, H, i * (W + 20), 0));
  fs.writeFileSync(path.join(out, `${state.name}-${w}.png`), PNG.sync.write(side));

  const other = texts(mine.tree); const diffs = [];
  const near = (u, v) => { const n = parseFloat(u), m = parseFloat(v); return Number.isNaN(n) || Number.isNaN(m) ? u === v : Math.abs(n - m) <= 0.5; };
  for (const t of texts(node)) {
    const i = other.findIndex((o) => o.text === t.text);
    if (i < 0) { diffs.push({ text: t.text.slice(0, 50), missing: true }); continue; }
    const [o] = other.splice(i, 1); const e = {};
    for (const k of ['color', 'font-size', 'font-weight', 'line-height', 'text-transform', 'letter-spacing']) if ((t.s[k] || '') !== (o.s[k] || '') && !(k !== 'color' && near(t.s[k], o.s[k]))) e[k] = [t.s[k], o.s[k]];
    const f = (v) => (v || '').split(',')[0].replace(/["']/g, ''); if (f(t.s['font-family']) !== f(o.s['font-family'])) e['font-family'] = [f(t.s['font-family']), f(o.s['font-family'])];
    const dx = Math.round(o.box[0] - B[0] - (t.box[0] - A[0])), dy = Math.round(o.box[1] - B[1] - (t.box[1] - A[1]));
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) e.moved = `${dx}px across, ${dy}px down`;
    if (Object.keys(e).length) diffs.push({ text: t.text.slice(0, 50), ...e });
  }
  results.push({ width: w, pixelDiffPercent: Math.round((bad / (W * H)) * 10000) / 100, originalSize: [A[2], A[3]], newSize: [B[2], B[3]], textDiffs: diffs, extraText: other.map((o) => o.text.slice(0, 50)) });
}
await browser.close();
writeJson(path.join(out, `${state.name}.json`), results);
let worst = 0;
for (const r of results) {
  if (r.skipped) { console.log(`${r.width}px: skipped, ${r.skipped}`); continue; }
  worst = Math.max(worst, r.pixelDiffPercent);
  console.log(`${r.width}px: ${r.pixelDiffPercent}% of pixels differ. Size ${r.originalSize.join('x')} -> ${r.newSize.join('x')}. Text differences: ${r.textDiffs.length}`);
  for (const d of r.textDiffs.slice(0, 15)) { const { text, ...x } = d; console.log(`  "${text}": ${JSON.stringify(x)}`); }
  if (r.extraText.length) console.log(`  Text only in the new version: ${r.extraText.slice(0, 8).join(' | ')}`);
}
console.log(`Images (original, new, difference): ${out}`);
const limit = Number(a['max-diff'] || 2);
const done = results.filter((r) => !r.skipped);
if (!done.length) fail('nothing could be compared.');
// Pixels alone can look fine on mostly empty areas, so size and text have to match too.
const open = [];
if (worst > limit) open.push(`pixel difference is over ${limit}%`);
if (done.some((r) => r.originalSize.some((v, i) => Math.abs(v - r.newSize[i]) > 2))) open.push('the size differs by more than 2px');
if (done.some((r) => r.textDiffs.length || r.extraText.length)) open.push('text content, style or position differs');
console.log(open.length ? `NOT YET MATCHING: ${open.join('; ')}.` : 'MATCH at every width compared.');
process.exitCode = open.length ? 4 : 0;
