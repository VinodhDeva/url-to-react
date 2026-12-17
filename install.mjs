#!/usr/bin/env node
// Installs this skill for one or more AI coding tools. The skill is the same everywhere; only the folder differs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = 'url-to-react';
const PLACES = { // [inside a project, for the current user]
  kiro: ['.kiro/skills', '.kiro/skills'],
  codex: ['.agents/skills', '.agents/skills'],
  cursor: ['.agents/skills', '.agents/skills'], // Cursor reads the shared folder too, so one copy serves both
  copilot: ['.github/skills', '.copilot/skills'],
  gemini: ['.gemini/skills', '.gemini/skills'],
  claude: ['.claude/skills', '.claude/skills'],
  agents: ['.agents/skills', '.agents/skills'], // the shared folder many tools read
};
const usage = `Usage:
  node install.mjs --agent <name>[,<name>] [--project <folder>]   install into a project (default: current folder)
  node install.mjs --agent <name>[,<name>] --global               install for you, in every project
  node install.mjs --dir <folder>                                 install into any other skills folder
Names: ${Object.keys(PLACES).join(', ')}, all`;
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i < 0 ? undefined : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true; };
const stop = (m) => { console.error(`${m}\n\n${usage}`); process.exit(1); };
const src = path.dirname(fileURLToPath(import.meta.url));
let targets;
if (typeof opt('dir') === 'string') targets = [path.resolve(opt('dir'))];
else {
  if (typeof opt('agent') !== 'string') stop('Choose at least one tool.');
  const names = opt('agent') === 'all' ? Object.keys(PLACES) : opt('agent').split(',').map((s) => s.trim().toLowerCase());
  const bad = names.filter((n) => !PLACES[n]); if (bad.length) stop(`Unknown tool: ${bad.join(', ')}. Use --dir for a tool that is not listed.`);
  const global = argv.includes('--global');
  const base = global ? os.homedir() : path.resolve(typeof opt('project') === 'string' ? opt('project') : '.');
  if (!fs.existsSync(base)) stop(`No such folder: ${base}`);
  targets = [...new Set(names.map((n) => path.join(base, PLACES[n][global ? 1 : 0])))];
}
for (const t of targets) {
  const dest = path.join(t, NAME);
  if (path.resolve(dest) === path.resolve(src)) { console.log(`Already here: ${dest}`); continue; }
  if (fs.existsSync(dest)) {
    if (!fs.existsSync(path.join(dest, 'SKILL.md'))) stop(`${dest} exists and is not this skill. Move it first.`);
    fs.rmSync(dest, { recursive: true, force: true }); // an older copy of this skill
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const f of ['SKILL.md', 'install.mjs', 'references', 'scripts']) fs.cpSync(path.join(src, f), path.join(dest, f), { recursive: true });
  console.log(`Installed: ${dest}`);
}
console.log('Start a new session in your AI tool so that it finds the skill.');
