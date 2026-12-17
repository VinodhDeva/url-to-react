// Prints one part of a capture as a compact outline, so the full JSON never has to be read.
import path from 'node:path';
import { parseArgs, fail, readJson } from './lib.mjs';
const a = parseArgs();
const dir = path.resolve(a.capture || 'capture');
const cap = readJson(path.join(dir, 'capture.json'));
const state = cap.states.find((s) => s.name === (a.state || 'default'));
if (!state) fail(`no state called ${a.state}. Available: ${cap.states.map((s) => s.name).join(', ')}`);
const w = Number(a.width || state.widths.at(-1));
if (!state.widths.includes(w)) fail(`no ${w}px capture. Available: ${state.widths.join(', ')}`);
const { tree } = readJson(path.join(dir, state.name, `${w}.json`));
const files = Object.fromEntries(readJson(path.join(dir, 'assets.json')).map((x) => [x.id, x.file || x.kind]));
const max = Number(a.depth || 6);
let start = tree;
const want = a.path === undefined || a.path === true ? tree.path : String(a.path);
(function find(n) { if (n.path === want) { start = n; return true; } return n.children?.some(find); })(tree) || fail(`no element with path ${want} at ${w}px`);
const [ox, oy] = start.box;
const css = (s) => {
  s = { ...s };
  const four = (n, f) => { const v = ['top', 'right', 'bottom', 'left'].map((d) => s[f(d)]); if (v.some(Boolean)) { ['top', 'right', 'bottom', 'left'].forEach((d) => delete s[f(d)]); const x = v.map((y) => y || (n === 'border' ? 'none' : '0')); s[n] = new Set(x).size === 1 ? x[0] : x.join(n === 'border' ? ' / ' : ' '); } };
  four('padding', (d) => `padding-${d}`); four('margin', (d) => `margin-${d}`); four('border', (d) => `border-${d}`);
  const r = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => `border-${c}-radius`);
  if (r.some((k) => s[k])) { const x = r.map((k) => s[k] || '0'); r.forEach((k) => delete s[k]); s['border-radius'] = new Set(x).size === 1 ? x[0] : x.join(' '); }
  return Object.entries(s).map(([k, v]) => `${k}:${v}`).join('; ');
};
console.log(`# ${state.name} ${w}px, boxes are x,y widthxheight from the top left of ${want || 'the page'}`);
(function print(n, d) {
  const pad = '  '.repeat(d);
  const b = `${Math.round((n.box[0] - ox) * 10) / 10},${Math.round((n.box[1] - oy) * 10) / 10} ${n.box[2]}x${n.box[3]}`;
  if (n.tag === '#text') return console.log(`${pad}text ${JSON.stringify(n.text)} [${b}]`);
  console.log(`${pad}${n.path || 'page'} <${n.tag}>${n.role ? ` role=${n.role}` : ''}${n.components ? ` source=${n.components.join('>')}` : ''}${n.name ? ` name=${JSON.stringify(n.name)}` : ''}${n.text ? ` text=${JSON.stringify(n.text)}` : ''}${n.asset ? ` asset=${files[n.asset]}` : ''}${n.screenReaderOnly ? ' screen-reader-only' : ''}${n.scroll ? ` scrolls(content ${n.scroll.join('x')})` : ''} [${b}]`);
  if (Object.keys(n.style).length) console.log(`${pad}    ${css(n.style)}`);
  if (n.authored) console.log(`${pad}    written as: ${css(n.authored)}`);
  if (n.attrs) console.log(`${pad}    attrs: ${Object.entries(n.attrs).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' ')}`);
  for (const k of ['before', 'after']) if (n[k]) console.log(`${pad}    ::${k} ${JSON.stringify({ ...n[k], asset: files[n[k].asset] })}`);
  if (n.children) { if (d >= max) console.log(`${pad}  ... ${n.children.length} children (use --path ${n.path} or a higher --depth)`); else n.children.forEach((c) => print(c, d + 1)); }
})(start, 0);
