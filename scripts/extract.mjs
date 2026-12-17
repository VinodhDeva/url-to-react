/**
 * Runs inside the page (it is serialised, so it must not use anything from outside).
 * Returns the visible element tree with measured boxes, the styles that matter, and every icon or image found.
 */
export async function extractPage({ selector, mask = [], maxNodes = 6000 }) {
  // Not inherited: kept when the value differs from the CSS initial value.
  const OWN = {
    display: 'inline', position: 'static', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto', 'z-index': 'auto',
    'flex-direction': 'row', 'flex-wrap': 'nowrap', 'justify-content': 'normal', 'align-items': 'normal', 'align-content': 'normal',
    'align-self': 'auto', 'justify-self': 'auto', 'justify-items': 'normal', 'flex-grow': '0', 'flex-shrink': '1', 'flex-basis': 'auto', order: '0',
    'grid-template-columns': 'none', 'grid-template-rows': 'none', 'grid-column-start': 'auto', 'grid-column-end': 'auto',
    'grid-row-start': 'auto', 'grid-row-end': 'auto', 'row-gap': 'normal', 'column-gap': 'normal',
    'padding-top': '0px', 'padding-right': '0px', 'padding-bottom': '0px', 'padding-left': '0px',
    'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px',
    'min-width': 'auto', 'max-width': 'none', 'min-height': 'auto', 'max-height': 'none', 'aspect-ratio': 'auto', 'box-sizing': 'border-box',
    'background-color': 'rgba(0, 0, 0, 0)', 'background-image': 'none', 'background-size': 'auto', 'background-position': '0% 0%', 'background-repeat': 'repeat',
    'border-top-left-radius': '0px', 'border-top-right-radius': '0px', 'border-bottom-right-radius': '0px', 'border-bottom-left-radius': '0px',
    'box-shadow': 'none', opacity: '1', filter: 'none', 'backdrop-filter': 'none', transform: 'none', 'mask-image': 'none',
    'overflow-x': 'visible', 'overflow-y': 'visible', 'object-fit': 'fill', 'text-overflow': 'clip', 'text-decoration-line': 'none',
    'transition-property': 'all', 'transition-duration': '0s', 'animation-name': 'none', '-webkit-line-clamp': 'none',
  };
  // Inherited: kept when the value differs from the parent's.
  const INHERITED = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-transform', 'text-align', 'white-space', 'cursor', 'list-style-type', 'visibility'];
  const SIZING = ['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'flex', 'flex-basis', 'grid-template-columns', 'grid-template-rows', 'grid-template-areas', 'grid-area', 'gap', 'margin', 'margin-left', 'margin-right', 'inset', 'aspect-ratio', 'font-size', 'padding'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE', 'BR', 'WBR']);
  const ROLES = { A: 'link', BUTTON: 'button', NAV: 'navigation', MAIN: 'main', HEADER: 'banner', FOOTER: 'contentinfo', ASIDE: 'complementary', FORM: 'form', TABLE: 'table', UL: 'list', OL: 'list', LI: 'listitem', IMG: 'img', SELECT: 'combobox', TEXTAREA: 'textbox', DIALOG: 'dialog', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading', ARTICLE: 'article', SECTION: 'region' };
  const INPUT_ROLES = { checkbox: 'checkbox', radio: 'radio', range: 'slider', button: 'button', submit: 'button', search: 'searchbox', number: 'spinbutton' };

  const warnings = new Set();
  const assets = [];
  const byKey = new Map();
  let count = 0;

  // ---- What the stylesheets say about sizes: computed values only ever give pixels. ----
  const rules = [];
  const breakpoints = new Set();
  (function walkRules(list, active) {
    for (const r of list) {
      if (r.media) {
        for (const m of r.media.mediaText.matchAll(/(\d*\.?\d+)(px|r?em)/g)) breakpoints.add(Math.round(parseFloat(m[1]) * (m[2] === 'px' ? 1 : 16)));
        walkRules(r.cssRules, active && matchMedia(r.media.mediaText).matches);
        continue;
      }
      if (r.selectorText && r.style && active) {
        const d = {};
        for (const p of SIZING) { const v = r.style.getPropertyValue(p); if (v) d[p] = v; }
        if (Object.keys(d).length) rules.push([r.selectorText, d]);
      }
      if (r.cssRules?.length && !r.selectorText) walkRules(r.cssRules, active);
    }
  })([...document.styleSheets, ...(document.adoptedStyleSheets || [])].flatMap((s) => {
    try { return [...s.cssRules]; } catch { warnings.add('Some stylesheets come from another origin, so their size rules and breakpoints could not be read.'); return []; }
  }), true);

  function authored(el) {
    const d = {};
    for (const [sel, decl] of rules) { try { if (el.matches(sel)) Object.assign(d, decl); } catch { /* selector this browser cannot match */ } }
    for (const p of SIZING) { const v = el.style?.getPropertyValue(p); if (v) d[p] = v; }
    // Pixel values are already in the measurements; keep only what they cannot show.
    for (const k of Object.keys(d)) if (/^-?[\d.]+px$|^0$|^auto$/.test(d[k])) delete d[k];
    return Object.keys(d).length ? d : undefined;
  }

  // Component names are available when the source app is a React development build.
  function reactNames(el) {
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    if (!key) return undefined;
    const names = [];
    for (let f = el[key].return; f && typeof f.type !== 'string' && f.tag !== 3; f = f.return) {
      const t = f.type?.render || f.type?.type || f.type;
      const n = f.type?.displayName || t?.displayName || t?.name;
      if (n && /^[A-Z]\w{2,}/.test(n)) names.unshift(n);
    }
    return names.length ? names : undefined;
  }

  const round = (n) => Math.round(n * 10) / 10;
  const box = (r) => [round(r.left + scrollX), round(r.top + scrollY), round(r.width), round(r.height)];
  const masked = (el) => mask.some((m) => { try { return el.closest(m); } catch { return false; } });

  function styleOf(cs, parent) {
    const s = {};
    for (const p in OWN) { const v = cs.getPropertyValue(p); if (v && v !== OWN[p]) s[p] = v; }
    for (const p of INHERITED) { const v = cs.getPropertyValue(p); if (v && (!parent || v !== parent.getPropertyValue(p))) s[p] = v; }
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const w = cs.getPropertyValue(`border-${side}-width`);
      if (w !== '0px' && cs.getPropertyValue(`border-${side}-style`) !== 'none') s[`border-${side}`] = `${w} ${cs.getPropertyValue(`border-${side}-style`)} ${cs.getPropertyValue(`border-${side}-color`)}`;
    }
    if (cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px') s.outline = `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`;
    // "auto" is reported as 0px except on flex and grid items.
    for (const k of ['min-width', 'min-height']) if (s[k] === '0px' && !/flex|grid/.test(parent?.display || '')) delete s[k];
    if (s['transition-duration'] === undefined) delete s['transition-property'];
    return s;
  }

  function addAsset(key, a) {
    if (byKey.has(key)) { const x = byKey.get(key); x.uses++; return x.id; }
    const x = { id: `asset-${assets.length + 1}`, uses: 1, ...a };
    assets.push(x); byKey.set(key, x);
    return x.id;
  }

  // Which icon library an icon came from, when its markup says so.
  function iconHint(el) {
    const cls = (el.getAttribute('class') || '').split(/\s+/);
    const test = el.getAttribute('data-testid') || '';
    const pick = (re) => cls.map((c) => c.match(re)).find(Boolean)?.[1];
    if (el.getAttribute('data-icon')) return { library: 'fontawesome', name: el.getAttribute('data-icon') };
    let n;
    if ((n = pick(/^lucide-(.+)$/))) return { library: 'lucide', name: n };
    if ((n = pick(/^tabler-icon-(.+)$/))) return { library: 'tabler', name: n };
    if ((n = pick(/^bi-(.+)$/))) return { library: 'bootstrap-icons', name: n };
    if ((n = pick(/^feather-(.+)$/))) return { library: 'feather', name: n };
    if (cls.some((c) => c.startsWith('MuiSvgIcon')) && /Icon$/.test(test)) return { library: '@mui/icons-material', name: test.replace(/Icon$/, '') };
    if (cls.some((c) => /^fa[srlbd]?$|^fa-(solid|regular|brands|light)$/.test(c))) { n = pick(/^fa-(?!solid|regular|brands|light)(.+)$/); if (n) return { library: 'fontawesome', name: n }; }
    const label = el.getAttribute('aria-label') || el.querySelector('title')?.textContent || el.closest('button,a')?.getAttribute('aria-label');
    return label ? { name: label.trim().slice(0, 40) } : undefined;
  }

  const external = new Map();
  async function symbolFor(href) {
    const [file, id] = href.split('#');
    if (!id) return null;
    if (!file) return document.getElementById(id);
    if (!external.has(file)) external.set(file, fetch(file).then((r) => r.text()).then((t) => new DOMParser().parseFromString(t, 'image/svg+xml')).catch(() => null));
    return (await external.get(file))?.getElementById(id) || null;
  }

  async function serialiseSvg(svg) {
    const clone = svg.cloneNode(true);
    const from = [svg, ...svg.querySelectorAll('*')];
    const to = [clone, ...clone.querySelectorAll('*')];
    const color = getComputedStyle(svg).color;
    const paint = (v) => (v === color ? 'currentColor' : v);
    from.forEach((el, i) => {
      const cs = getComputedStyle(el);
      const c = to[i];
      if (!el.matches('svg,g,path,circle,ellipse,rect,line,polyline,polygon,text,use')) return;
      // Colours set in CSS would be lost once the SVG leaves the page, so write them on the element.
      if (cs.fill && !cs.fill.startsWith('url')) c.setAttribute('fill', paint(cs.fill));
      if (cs.stroke && cs.stroke !== 'none' && !cs.stroke.startsWith('url')) {
        c.setAttribute('stroke', paint(cs.stroke));
        c.setAttribute('stroke-width', cs.strokeWidth.replace('px', ''));
        if (cs.strokeLinecap !== 'butt') c.setAttribute('stroke-linecap', cs.strokeLinecap);
        if (cs.strokeLinejoin !== 'miter') c.setAttribute('stroke-linejoin', cs.strokeLinejoin);
      }
    });
    for (const use of [...clone.querySelectorAll('use')]) {
      const target = await symbolFor(use.getAttribute('href') || use.getAttribute('xlink:href') || '');
      if (!target) { warnings.add('An icon points to a sprite that could not be read; use its screenshot instead.'); continue; }
      if (target.tagName.toLowerCase() === 'symbol') {
        if (!clone.getAttribute('viewBox') && target.getAttribute('viewBox')) clone.setAttribute('viewBox', target.getAttribute('viewBox'));
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        for (const at of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) { const v = target.getAttribute(at) || use.getAttribute(at); if (v) g.setAttribute(at, v); }
        for (const k of target.childNodes) g.append(document.importNode(k, true));
        use.replaceWith(g);
      } else use.replaceWith(document.importNode(target, true));
    }
    clone.querySelectorAll('script,foreignObject').forEach((n) => n.remove());
    for (const el of [clone, ...clone.querySelectorAll('*')]) {
      for (const at of [...el.attributes]) if (/^(on|data-|aria-|class$|style$|role$|focusable$)/.test(at.name) || /^\s*javascript:/i.test(at.value)) el.removeAttribute(at.name);
    }
    const r = svg.getBoundingClientRect();
    if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${round(r.width)} ${round(r.height)}`);
    clone.removeAttribute('width'); clone.removeAttribute('height');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return new XMLSerializer().serializeToString(clone);
  }

  const urls = (v) => [...(v || '').matchAll(/url\("?([^")]+)"?\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('#'));
  const isPua = (s) => [...s].some((c) => { const n = c.codePointAt(0); return (n >= 0xe000 && n <= 0xf8ff) || n >= 0xf0000; });

  function pseudo(el, which, path) {
    const cs = getComputedStyle(el, which);
    if (!cs.content || cs.content === 'none' || cs.content === 'normal') return undefined;
    const content = cs.content.replace(/^"|"$/g, '');
    const s = styleOf(cs, getComputedStyle(el));
    delete s.display;
    if (isPua(content)) {
      const asset = addAsset(`font:${cs.fontFamily}:${content}`, { kind: 'icon-font', shot: path, font: cs.fontFamily, codepoint: content.codePointAt(0).toString(16), size: [Math.round(parseFloat(cs.fontSize)), Math.round(parseFloat(cs.fontSize))], hint: iconHint(el) });
      return { asset, style: s };
    }
    if (!content && !urls(cs.backgroundImage).length && !s['background-color'] && !s['background-image'] && !Object.keys(s).some((k) => k.startsWith('border-'))) return undefined;
    const p = { content, size: [cs.width, cs.height], style: s };
    const u = urls(cs.backgroundImage)[0] || urls(cs.maskImage)[0];
    if (u) p.asset = addAsset(`url:${u}`, { kind: urls(cs.maskImage)[0] ? 'mask' : 'background', url: u, size: [parseFloat(cs.width) || 0, parseFloat(cs.height) || 0] });
    return p;
  }

  function nameOf(el) {
    const by = el.getAttribute('aria-labelledby');
    const t = el.getAttribute('aria-label') || (by && by.split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ')) || el.getAttribute('alt') || el.labels?.[0]?.textContent || el.getAttribute('title');
    return t ? t.trim().replace(/\s+/g, ' ').slice(0, 120) : undefined;
  }

  async function visit(el, path, parentCs) {
    if (SKIP.has(el.tagName) || count >= maxNodes) { if (count >= maxNodes) warnings.add(`Stopped at ${maxNodes} elements. Use --selector to capture one section, or raise --max-nodes.`); return null; }
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return null;
    const r = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const n = { path, tag, box: box(r) };
    count++;

    const role = el.getAttribute('role') || (tag === 'input' ? INPUT_ROLES[el.type] || 'textbox' : ROLES[el.tagName]);
    if (role) n.role = role;
    const hide = masked(el);
    const name = nameOf(el);
    if (name) n.name = hide ? '[masked]' : name;
    const comp = reactNames(el);
    if (comp) n.components = comp;
    const cls = el.getAttribute('class');
    if (cls) n.class = cls.slice(0, 200);
    const at = {};
    for (const a of el.attributes) if (/^(type|placeholder|target|disabled|required|checked|for|name|data-testid|data-test-id|aria-.+|colspan|rowspan|tabindex)$/.test(a.name)) at[a.name] = hide ? '[masked]' : a.value.slice(0, 120);
    // Query strings can hold tokens, and typed values can be private: neither is recorded.
    if (tag === 'a' && el.href) { try { const u = new URL(el.href); at.href = (u.origin === location.origin ? '' : u.origin) + u.pathname; } catch { /* not a URL */ } }
    if (Object.keys(at).length) n.attrs = at;
    n.style = styleOf(cs, parentCs);
    const au = authored(el);
    if (au) n.authored = au;
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) n.scroll = [el.scrollWidth, el.scrollHeight];

    const size = [round(r.width), round(r.height)];
    if (tag === 'svg') {
      if (!r.width && !r.height) return null; // a sprite sheet, not a drawing
      const svg = await serialiseSvg(el);
      const kind = Math.max(...size) <= 64 ? 'icon' : 'graphic';
      n.asset = svg.length < 200000 ? addAsset(`svg:${svg}`, { kind, svg, size, hint: iconHint(el) }) : addAsset(`shot:${path}`, { kind: 'graphic', shot: path, size });
      return n;
    }
    if (tag === 'img') { const u = el.currentSrc || el.src; if (u && !hide) n.asset = addAsset(`url:${u}`, { kind: 'image', url: u, size, hint: iconHint(el) }); return n; }
    if (['canvas', 'video', 'iframe', 'object', 'embed'].includes(tag)) { n.asset = addAsset(`shot:${path}`, { kind: tag, shot: path, size }); if (!hide) warnings.add(`<${tag}> content is saved as an image only.`); return n; }
    const bg = urls(cs.backgroundImage)[0];
    if (bg) n.asset = addAsset(`url:${bg}`, { kind: 'background', url: bg, size });
    const mk = urls(cs.maskImage)[0];
    if (mk) n.asset = addAsset(`url:${mk}`, { kind: 'mask', url: mk, size, hint: iconHint(el) });
    for (const [k, w] of [['before', '::before'], ['after', '::after']]) { const p = pseudo(el, w, path); if (p) n[k] = p; }

    const kids = [];
    const take = async (nodes, prefix) => {
      let i = -1;
      for (const c of nodes) {
        if (c.nodeType === 1) { i++; const k = await visit(c, prefix === '' ? `${i}` : `${prefix}.${i}`, cs); if (k) kids.push(k); }
        else if (c.nodeType === 3 && c.textContent.trim()) {
          const range = document.createRange(); range.selectNodeContents(c);
          const rr = range.getBoundingClientRect();
          if (!rr.width) continue;
          const text = c.textContent.replace(/\s+/g, ' ').trim();
          if (/Material (Icons|Symbols)/i.test(cs.fontFamily)) n.asset = addAsset(`mat:${text}`, { kind: 'icon-font', shot: path, font: cs.fontFamily, size, hint: { library: 'material-icons', name: text } });
          else kids.push({ tag: '#text', text: hide ? '[masked]' : text.slice(0, 500), box: box(rr) });
        }
      }
    };
    if (el.shadowRoot) { n.shadow = true; await take(el.shadowRoot.childNodes, path === '' ? 's' : `${path}.s`); }
    if (tag === 'slot') { // slotted content is drawn here but lives on the host
      for (const a of el.assignedNodes()) if (a.nodeType === 3 && a.textContent.trim()) {
        const range = document.createRange(); range.selectNodeContents(a);
        kids.push({ tag: '#text', text: hide ? '[masked]' : a.textContent.replace(/\s+/g, ' ').trim().slice(0, 500), box: box(range.getBoundingClientRect()) });
      }
    } else if (!['select', 'textarea'].includes(tag)) {
      await take(el.childNodes, path);
      // A host's plain text is drawn through its slot, which has already recorded it.
      if (el.shadowRoot) for (let i = kids.length - 1; i >= 0; i--) if (kids[i].tag === '#text' && el.shadowRoot.querySelector('slot')) kids.splice(i, 1);
    }

    if (kids.length === 1 && kids[0].tag === '#text') { n.text = kids[0].text; n.textBox = kids[0].box; }
    else if (kids.length) n.children = kids;
    if (cs.visibility === 'hidden' && !n.children) return null;
    if (!r.width && !r.height && !n.children && !n.text) return null;
    if (cs.display !== 'contents' && r.width <= 1 && r.height <= 1 && (n.text || n.children)) n.screenReaderOnly = true;
    return n;
  }

  function pathOf(el) {
    const parts = [];
    while (el && el !== document.body) {
      const p = el.parentNode;
      parts.unshift([...p.children].indexOf(el));
      if (p instanceof ShadowRoot) { parts.unshift('s'); el = p.host; } else el = p;
    }
    return parts.join('.');
  }

  const root = selector ? document.querySelector(selector) : document.body;
  if (!root) return { error: `nothing on the page matches the selector ${selector}` };
  const tree = await visit(root, root === document.body ? '' : pathOf(root), null);
  const vars = {};
  const rootCs = getComputedStyle(document.documentElement);
  for (const s of document.styleSheets) {
    let list; try { list = s.cssRules; } catch { continue; }
    (function vw(l) { for (const r of l) { if (r.style && /(^|,)\s*(:root|html|:host)/.test(r.selectorText || '')) for (const p of r.style) if (p.startsWith('--')) vars[p] = rootCs.getPropertyValue(p).trim(); if (r.cssRules?.length) vw(r.cssRules); } })(list);
  }
  return {
    tree, assets, count, warnings: [...warnings], cssVariables: vars,
    breakpoints: [...breakpoints].sort((a, b) => a - b),
    fonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replace(/"/g, '')} ${f.weight} ${f.style}`))],
    page: { title: document.title, lang: document.documentElement.lang, width: innerWidth, height: document.documentElement.scrollHeight, background: getComputedStyle(document.body).backgroundColor },
  };
}
