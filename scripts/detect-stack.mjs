#!/usr/bin/env node
// Works out how THIS codebase builds its UI. Needs only Node: run it before setup.mjs.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const at = argv.indexOf('--project');
const root = path.resolve(at >= 0 ? argv[at + 1] : argv.find((x) => !x.startsWith('--')) || '.');
const outAt = argv.indexOf('--out');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const json = (f) => { const t = read(f); if (!t) return null; try { return JSON.parse(t); } catch { try { return JSON.parse(t.replace(/("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, s) => s || '').replace(/,(\s*[}\]])/g, '$1')); } catch { return null; } } };
const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'public', 'storybook-static', 'vendor']);
const files = [];
(function walk(d, depth) {
  if (depth > 9 || files.length > 8000) return;
  let list; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    if (e.name.startsWith('.') && e.name !== '.storybook') continue;
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(d, e.name), depth + 1); }
    else if (/\.(tsx?|jsx?|mjs|cjs|css|scss|sass|less|json|vue|svelte)$/.test(e.name)) files.push(path.relative(root, path.join(d, e.name)).split(path.sep).join('/'));
  }
})(root, 0);

const pkg = json(path.join(root, 'package.json'));
if (!pkg) { console.error(`Error: no package.json in ${root}. Pass the app's folder with --project.`); process.exit(1); }
const own = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies };
// In a monorepo, shared tools are often declared at the top.
const ups = []; for (let d = path.dirname(root), i = 0; i < 4 && d !== path.dirname(d); d = path.dirname(d), i++) { if (fs.existsSync(path.join(d, 'package.json'))) ups.push(d); if (fs.existsSync(path.join(d, '.git'))) break; }
const deps = {}; for (const d of [...ups].reverse()) { const p = json(path.join(d, 'package.json')); Object.assign(deps, p?.devDependencies, p?.dependencies); }
Object.assign(deps, own);
const has = (n) => n in deps;
const v = (n) => deps[n];
const pick = (map) => Object.entries(map).filter(([n]) => has(n)).map(([n, label]) => ({ name: label, package: n, version: v(n) }));
const exists = (...n) => n.find((f) => fs.existsSync(path.join(root, f)));
const anywhere = (f) => [root, ...ups].map((d) => path.join(d, f)).find((p) => fs.existsSync(p));

const code = files.filter((f) => /\.(tsx|jsx)$/.test(f) || (/\.(js|ts)$/.test(f) && /(^|\/)(components?|ui|features|pages|app)\//.test(f)));
const isTest = (f) => /\.(test|spec|stories|story)\.|__tests__|__mocks__/.test(f);
const comps = files.filter((f) => /\.(tsx|jsx)$/.test(f) && !isTest(f));
const sample = comps.slice(0, 400).map((f) => [f, read(path.join(root, f)) || '']);
const uses = (re) => sample.filter(([, t]) => re.test(t)).length;

// ---- Styling: installed is a hint, what the components really do decides. ----
const styling = [
  { id: 'tailwind', found: has('tailwindcss'), files: uses(/className=(?:"|{`|{(?:cn|clsx|cva|twMerge)\()[^>]*\b(?:flex|grid|p[xytblr]?-\d|m[xytblr]?-\d|text-(?:xs|sm|base|lg|xl)|bg-|rounded|gap-\d)/), version: v('tailwindcss') },
  { id: 'css-modules', found: files.some((f) => /\.module\.(css|scss|sass|less)$/.test(f)), files: uses(/from ['"][^'"]+\.module\.(css|scss|sass|less)['"]/) },
  { id: 'styled-components', found: has('styled-components'), files: uses(/from ['"]styled-components['"]/), version: v('styled-components') },
  { id: 'emotion', found: has('@emotion/styled') || has('@emotion/react'), files: uses(/from ['"]@emotion\/(styled|react|css)['"]/), version: v('@emotion/react') },
  { id: 'mui', found: has('@mui/material'), files: uses(/from ['"]@mui\//), version: v('@mui/material') },
  { id: 'chakra', found: has('@chakra-ui/react'), files: uses(/from ['"]@chakra-ui\//), version: v('@chakra-ui/react') },
  { id: 'antd', found: has('antd'), files: uses(/from ['"]antd/), version: v('antd') },
  { id: 'mantine', found: has('@mantine/core'), files: uses(/from ['"]@mantine\//), version: v('@mantine/core') },
  { id: 'fluent', found: has('@fluentui/react-components') || has('@fluentui/react'), files: uses(/from ['"]@fluentui\//) },
  { id: 'react-bootstrap', found: has('react-bootstrap'), files: uses(/from ['"]react-bootstrap/) },
  { id: 'vanilla-extract', found: has('@vanilla-extract/css'), files: uses(/from ['"][^'"]+\.css['"]/) * (has('@vanilla-extract/css') ? 1 : 0) },
  { id: 'panda', found: has('@pandacss/dev'), files: uses(/styled-system/) },
  { id: 'stylex', found: has('@stylexjs/stylex'), files: uses(/@stylexjs\/stylex/) },
  { id: 'global-css', found: files.some((f) => /\.(css|scss|sass|less)$/.test(f) && !/\.module\./.test(f)), files: uses(/import ['"][^'"]+\.(css|scss|sass|less)['"]/) },
].filter((s) => s.found).sort((x, y) => y.files - x.files || (x.id === 'global-css') - (y.id === 'global-css'));

// ---- Existing components, so the new screen reuses them. ----
const shadcn = json(path.join(root, 'components.json'));
const library = [];
for (const [f, t] of sample) {
  if (/(^|\/)(pages|routes)\//.test(f) || /(^|\/)(page|layout|loading|error|not-found)\.(tsx|jsx)$/.test(f)) continue;
  const names = new Set([...t.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Z]\w+)/g)].map((m) => m[1]));
  for (const m of t.matchAll(/export\s*\{([^}]+)\}/g)) m[1].split(',').forEach((x) => { const n = x.trim().split(/\s+as\s+/).pop(); if (/^[A-Z][a-z]\w*$/.test(n) && !x.trim().startsWith('type ')) names.add(n); });
  const d = t.match(/export\s+default\s+(?:React\.)?(?:memo\(|forwardRef\()?([A-Z]\w+)/); if (d) names.add(d[1]);
  if (names.size) library.push({ file: f, exports: [...names].slice(0, 12) });
}
const dirs = {}; for (const { file } of library) { const d = path.posix.dirname(file); const base = /\/(components?|ui)(\/|$)/.test(`/${d}`) ? d.replace(/^(.*?(?:^|\/)(?:components?|ui)).*$/, '$1') : d; dirs[base] = (dirs[base] || 0) + 1; }
const componentDirs = Object.entries(dirs).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([dir, count]) => ({ dir, count }));

const base = (f) => path.posix.basename(f).replace(/\.\w+$/, '');
const lib = library.map((l) => l.file);
const most = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).find(([, n]) => n > 0)?.[0];
const conventions = {
  fileNames: most({ PascalCase: lib.filter((f) => /^[A-Z]/.test(base(f))).length, 'kebab-case': lib.filter((f) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(base(f)) && base(f) !== 'index').length }),
  folderPerComponent: lib.length > 0 && lib.filter((f) => { const d = path.posix.basename(path.posix.dirname(f)); return base(f) === 'index' ? /^[A-Z]/.test(d) : d.toLowerCase() === base(f).toLowerCase(); }).length > lib.length / 2,
  exports: most({ named: uses(/export\s+(const|function)\s+[A-Z]|export\s*\{\s*[A-Z]/), default: uses(/export\s+default/) }),
  components: most({ 'arrow functions': uses(/const\s+[A-Z]\w*(?::[^=]+)?\s*=\s*(?:React\.)?(?:memo\(|forwardRef[^(]*\()?\s*\(/), 'function declarations': uses(/function\s+[A-Z]\w*\s*\(/) }),
  props: most({ interface: uses(/interface\s+\w*Props/), type: uses(/type\s+\w*Props\s*=/) }),
  quotes: most({ single: uses(/from '[^']+'/), double: uses(/from "[^"]+"/) }),
  semicolons: uses(/from ['"][^'"]+['"];/) >= uses(/from ['"][^'"]+['"]\s*$/m),
  barrelFiles: files.some((f) => /(components?|ui)\/(.+\/)?index\.(ts|js)$/.test(f)),
  testsBesideCode: files.some((f) => /\.(test|spec)\.(tsx|jsx)$/.test(f) && !/__tests__|^tests?\//.test(f)),
  stories: files.filter((f) => /\.(stories|story)\./.test(f)).length,
};
const tsconfig = ['tsconfig.app.json', 'tsconfig.json', 'jsconfig.json'].map((f) => json(path.join(root, f))).find((c) => c?.compilerOptions?.paths) || json(path.join(root, 'tsconfig.json'));
const cssFiles = files.filter((f) => /\.(css|scss|less)$/.test(f) && !/\.module\./.test(f));
const tokenFiles = [
  ...cssFiles.filter((f) => /@theme|:root\s*\{[^}]*--/.test(read(path.join(root, f)) || '')),
  ...files.filter((f) => /(^|\/)(theme|tokens|design-tokens|palette)(\/index)?\.(tsx?|jsx?|json)$/i.test(f)),
  ...['tailwind.config.ts', 'tailwind.config.js', 'tailwind.config.mjs', 'tailwind.config.cjs'].filter((f) => exists(f)),
];
const pm = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun'], ['bun.lock', 'bun'], ['package-lock.json', 'npm']].find(([f]) => anywhere(f))?.[1] || 'npm (no lockfile found)';

const stack = {
  project: root, packageName: pkg.name, packageManager: pm, monorepoRoot: ups.at(-1) && json(path.join(ups.at(-1), 'package.json'))?.workspaces ? ups.at(-1) : fs.existsSync(path.join(ups.at(-1) || root, 'pnpm-workspace.yaml')) ? ups.at(-1) || root : undefined,
  react: v('react') || null, otherUi: ['vue', 'svelte', '@angular/core', 'solid-js', 'preact', 'react-native'].filter(has),
  framework: pick({ next: 'Next.js', '@remix-run/react': 'Remix', '@react-router/dev': 'React Router', gatsby: 'Gatsby', astro: 'Astro', '@tanstack/react-start': 'TanStack Start', 'react-scripts': 'Create React App', vite: 'Vite', '@rspack/core': 'Rspack', webpack: 'webpack' })[0] || null,
  nextRouter: has('next') ? [exists('app', 'src/app') && 'app', exists('pages', 'src/pages') && 'pages'].filter(Boolean) : undefined,
  language: files.some((f) => f.endsWith('.tsx')) || (has('typescript') && !files.some((f) => f.endsWith('.jsx'))) ? 'TypeScript' : 'JavaScript', strict: tsconfig?.compilerOptions?.strict,
  pathAliases: tsconfig?.compilerOptions?.paths, styling, shadcn: shadcn ? { style: shadcn.style, aliases: shadcn.aliases, iconLibrary: shadcn.iconLibrary } : undefined,
  primitives: pick({ '@radix-ui/react-slot': 'Radix', 'radix-ui': 'Radix', '@headlessui/react': 'Headless UI', 'react-aria-components': 'React Aria', '@ark-ui/react': 'Ark UI', '@base-ui-components/react': 'Base UI', '@base-ui/react': 'Base UI' }),
  classHelpers: ['clsx', 'classnames', 'tailwind-merge', 'class-variance-authority', 'tailwind-variants'].filter(has),
  icons: pick({ 'lucide-react': 'lucide', '@mui/icons-material': 'MUI icons', 'react-icons': 'react-icons', '@heroicons/react': 'Heroicons', '@phosphor-icons/react': 'Phosphor', '@tabler/icons-react': 'Tabler', '@fortawesome/react-fontawesome': 'Font Awesome', '@ant-design/icons': 'Ant Design icons', '@radix-ui/react-icons': 'Radix icons', 'react-feather': 'Feather' }),
  svgAsComponent: ['vite-plugin-svgr', '@svgr/webpack', '@svgr/core'].filter(has),
  tests: pick({ vitest: 'Vitest', jest: 'Jest', '@testing-library/react': 'Testing Library', '@playwright/test': 'Playwright', cypress: 'Cypress', 'jest-axe': 'jest-axe', 'vitest-axe': 'vitest-axe', '@axe-core/playwright': 'axe Playwright' }),
  storybook: has('storybook') || fs.existsSync(path.join(root, '.storybook')),
  routing: pick({ 'react-router-dom': 'React Router', 'react-router': 'React Router', '@tanstack/react-router': 'TanStack Router' }), forms: pick({ 'react-hook-form': 'React Hook Form', formik: 'Formik' }), i18n: pick({ 'react-i18next': 'react-i18next', 'next-intl': 'next-intl', 'react-intl': 'react-intl' }),
  scripts: Object.fromEntries(Object.entries(pkg.scripts || {}).filter(([k]) => /^(dev|start|build|lint|type|check|test|format|storybook)/.test(k))),
  tokenFiles, componentDirs, conventions, components: library.slice(0, 150),
  rulesFiles: [...['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CONTRIBUTING.md', '.cursorrules', '.windsurfrules', '.github/copilot-instructions.md'].map(anywhere).filter(Boolean),
    ...['.kiro/steering', '.cursor/rules', '.github/instructions', '.windsurf/rules'].map(anywhere).filter(Boolean).flatMap((d) => fs.readdirSync(d).filter((f) => /\.(md|mdc)$/.test(f)).map((f) => path.join(d, f)))],
};
const main = styling[0];
const notes = [];
if (!stack.react) notes.push(stack.otherUi.length ? `This project uses ${stack.otherUi.join(', ')}, not React. Ask before generating React here.` : 'React is not installed here. Ask which app folder to use, or whether to set one up.');
if (!main) notes.push('No styling approach found. Ask which one to use.');
else if (main.files === 0 && comps.length) notes.push(`${main.id} is present but no component was seen using it. Open two or three components to confirm.`);
if (styling.filter((s) => s.files > 0 && s.id !== 'global-css').length > 1) notes.push(`Several styling approaches are in use: ${styling.filter((s) => s.files).map((s) => `${s.id} (${s.files} files)`).join(', ')}. Follow the one used next to the new component.`);
stack.notes = notes;
if (outAt >= 0) { fs.mkdirSync(path.dirname(path.resolve(argv[outAt + 1])), { recursive: true }); fs.writeFileSync(argv[outAt + 1], JSON.stringify(stack, null, 2)); }
const list = (l) => l.map((x) => `${x.name}${x.version ? ` ${x.version}` : ''}`).join(', ') || 'none';
console.log([
  `Project: ${pkg.name || root} (${pm})`, `React: ${stack.react || 'not found'} | Framework: ${stack.framework ? `${stack.framework.name} ${stack.framework.version}` : 'none'} | Language: ${stack.language}`,
  `Styling: ${styling.map((s) => `${s.id}${s.version ? ` ${s.version}` : ''} (${s.files} files)`).join(', ') || 'none found'}${shadcn ? ' | shadcn/ui set up' : ''}`,
  `Icons: ${list(stack.icons)} | Primitives: ${list(stack.primitives)} | Class helpers: ${stack.classHelpers.join(', ') || 'none'}`, `Tests: ${list(stack.tests)} | Storybook: ${stack.storybook ? 'yes' : 'no'}`,
  `Component folders: ${componentDirs.map((d) => `${d.dir} (${d.count})`).join(', ') || 'none'}`, `Conventions: ${Object.entries(conventions).map(([k, x]) => `${k}=${x}`).join(', ')}`,
  `Design token files: ${tokenFiles.join(', ') || 'none'}`, `Existing components: ${library.flatMap((l) => l.exports).slice(0, 60).join(', ') || 'none'}`, `Project rules to read: ${stack.rulesFiles.join(', ') || 'none'}`,
  ...notes.map((n) => `Note: ${n}`),
].join('\n'));
