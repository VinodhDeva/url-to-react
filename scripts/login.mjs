// Opens a visible browser so the PERSON can sign in, and saves the session when they close the window.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, fail, launch, newContext } from './lib.mjs';

const a = parseArgs();
if (!a.url) fail('usage: node login.mjs --url <app url> [--out ../auth.json] [--insecure]');
const out = path.resolve(a.out || '../auth.json');
const browser = await launch({ headed: true });
const ctx = await newContext(browser, { insecure: a.insecure });
const page = await ctx.newPage();
await page.goto(a.url);
console.log('Sign in in the browser window. When you can see the app, close the window.');

const sessions = {};
let saved = false;
async function snapshot() {
  for (const p of ctx.pages()) {
    const s = await p.evaluate(() => [location.origin, { ...sessionStorage }]).catch(() => null);
    if (s && Object.keys(s[1]).length) sessions[s[0]] = s[1];
  }
  const storageState = await ctx.storageState({ indexedDB: true });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ storageState, sessionStorage: sessions }), { mode: 0o600 });
  fs.chmodSync(out, 0o600);
  saved = true;
}
const deadline = Date.now() + 15 * 60 * 1000;
while (ctx.pages().length && browser.isConnected() && Date.now() < deadline) {
  await snapshot().catch(() => {});
  await new Promise((r) => setTimeout(r, 1000));
}
await browser.close().catch(() => {});
if (!saved) fail('the window closed before a session could be saved');
console.log(`Session saved to ${out}. It works like a password: do not share or commit it, and delete it when finished.`);
