#!/usr/bin/env node
// Copies the tools into <project>/.url-to-react/tools and installs their dependencies there,
// so the project's own package.json and lockfile are never touched. Works on macOS, Linux and Windows.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const at = argv.indexOf('--project');
const project = path.resolve(at >= 0 ? argv[at + 1] : argv[0] || '.');
const here = path.dirname(fileURLToPath(import.meta.url));
if (Number(process.versions.node.split('.')[0]) < 18) { console.error(`Error: Node.js 18 or newer is required (found ${process.version}).`); process.exit(1); }
if (!fs.existsSync(project)) { console.error(`Error: no such folder: ${project}`); process.exit(1); }
const work = path.join(project, '.url-to-react');
const tools = path.join(work, 'tools');
fs.mkdirSync(tools, { recursive: true });
// Captures and saved sign-ins live here: keep the whole folder out of git.
fs.writeFileSync(path.join(work, '.gitignore'), '*\n');
for (const f of fs.readdirSync(here)) if (f.endsWith('.mjs') || f === 'package.json') fs.copyFileSync(path.join(here, f), path.join(tools, f));
const win = process.platform === 'win32';
const run = (cmd) => spawnSync(cmd, { cwd: tools, stdio: 'inherit', shell: true }).status === 0;
const check = () => spawnSync(process.execPath, ['check-browser.mjs'], { cwd: tools, stdio: 'inherit' }).status === 0;
const blocked = (what) => { console.error(`Error: ${what}\nIf your AI tool runs commands in a sandbox, allow network access for this command, or run it yourself in a terminal:\n  node "${path.join(here, 'setup.mjs')}" --project "${project}"`); process.exit(1); };
if (!run('npm install --no-audit --no-fund --loglevel=error')) blocked('the dependencies could not be installed.');
if (!check()) { run('npx playwright install chromium'); if (!check()) blocked(`no browser could be started.${win ? '' : ' On Linux, missing system libraries can also cause this: npx playwright install-deps chromium'}`); }
console.log(`Ready: ${tools}`);
